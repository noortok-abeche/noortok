/*
# Add fee columns to withdrawal_requests + update request_withdrawal RPC

1. Changes to existing table
- `withdrawal_requests.fee_amount` (integer, default 0) — company service fee (10%)
- `withdrawal_requests.net_amount` (integer, default 0) — net amount user receives

2. Updated RPC: request_withdrawal
- Now deducts (amount + 10% fee) from the wallet, not just the amount.
- The user receives `amount` (the net they requested). The company keeps the fee.
- Records two wallet_transactions: one for the withdrawal, one for the fee.

3. Updated RPC: reject_withdrawal
- Refunds (amount + fee_amount) back to the wallet on rejection.

4. Notes
- MIN_WITHDRAW and 10% fee are enforced in the app UI.
- The fee is calculated as round(amount * 0.10).
*/

ALTER TABLE withdrawal_requests
  ADD COLUMN IF NOT EXISTS fee_amount integer DEFAULT 0,
  ADD COLUMN IF NOT EXISTS net_amount integer DEFAULT 0;

CREATE OR REPLACE FUNCTION request_withdrawal(
  p_user_id uuid,
  p_amount integer,
  p_method text,
  p_phone text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  current_balance integer;
  fee integer;
  total_deduction integer;
  withdraw_result jsonb;
  new_req_id uuid;
BEGIN
  IF p_method NOT IN ('airtel', 'moov') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Invalid payment method');
  END IF;

  -- Calculate 10% fee
  fee := round(p_amount * 0.10)::integer;
  total_deduction := p_amount + fee;

  -- Check balance covers amount + fee
  SELECT balance INTO current_balance FROM wallets WHERE user_id = p_user_id;
  IF current_balance IS NULL OR current_balance < total_deduction THEN
    RETURN jsonb_build_object('success', false, 'error', 'Insufficient balance for amount + fee');
  END IF;

  -- Freeze: deduct amount + fee
  SELECT withdraw_wallet_funds(p_user_id, total_deduction) INTO withdraw_result;

  -- Insert withdrawal request with fee breakdown
  INSERT INTO withdrawal_requests (user_id, amount, fee_amount, net_amount, payment_method, phone_number, status)
  VALUES (p_user_id, total_deduction, fee, p_amount, p_method, p_phone, 'pending')
  RETURNING id INTO new_req_id;

  -- Record wallet transactions
  INSERT INTO wallet_transactions (user_id, type, amount, description)
  VALUES (p_user_id, 'withdraw', -p_amount,
    'سحب ' || CASE WHEN p_method = 'airtel' THEN 'Airtel Money' ELSE 'Moov Money' END);

  INSERT INTO wallet_transactions (user_id, type, amount, description)
  VALUES (p_user_id, 'withdraw', -fee, 'رسوم خدمة السحب (10%)');

  RETURN jsonb_build_object('success', true, 'request_id', new_req_id, 'fee', fee, 'total', total_deduction);
END;
$$;

CREATE OR REPLACE FUNCTION reject_withdrawal(p_request_id uuid, p_reason text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  req RECORD;
BEGIN
  SELECT * INTO req FROM withdrawal_requests WHERE id = p_request_id AND status = 'pending';
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Request not found or already processed');
  END IF;

  -- Refund total deduction (amount + fee)
  PERFORM add_wallet_funds(req.user_id, req.amount);

  -- Record refund transaction
  INSERT INTO wallet_transactions (user_id, type, amount, description)
  VALUES (req.user_id, 'topup', req.amount, 'استرجاع مبلغ سحب مرفوض (شامل الرسوم)');

  UPDATE withdrawal_requests
  SET status = 'rejected', reject_reason = p_reason, reviewed_at = now()
  WHERE id = p_request_id;

  RETURN jsonb_build_object('success', true);
END;
$$;
