/*
# Create withdrawal_requests table + freeze/approve/reject RPC functions

1. New Table
- `withdrawal_requests` — stores user withdrawal requests via Airtel Money / Moov Money
  that need admin approval before finalizing the deduction.
- `id` (uuid, primary key)
- `user_id` (uuid, not null, defaults to auth.uid())
- `amount` (integer, not null) — amount in FCFA
- `payment_method` (text, not null) — 'airtel' or 'moov'
- `phone_number` (text, not null) — recipient phone number
- `status` (text, not null, default 'pending') — 'pending', 'approved', 'rejected'
- `reject_reason` (text, nullable) — reason shown to user when rejected
- `created_at` (timestamptz, default now())
- `reviewed_at` (timestamptz, nullable)

2. New RPC functions
- `request_withdrawal(p_user_id uuid, p_amount int, p_method text, p_phone text)`
  — Checks the user has enough balance, deducts (freezes) the amount immediately
    via withdraw_wallet_funds, then inserts a withdrawal_request row.
    Returns jsonb with success/error.
- `approve_withdrawal(p_request_id uuid)`
  — Marks request 'approved'. The balance was already deducted at request time,
    so this just updates status. Returns jsonb.
- `reject_withdrawal(p_request_id uuid, p_reason text)`
  — Marks request 'rejected' AND refunds the frozen amount back to the user's
    wallet via add_wallet_funds. Records a wallet_transaction. Returns jsonb.

3. Security
- RLS enabled on withdrawal_requests.
- Owner-scoped CRUD: users can read/insert their own requests.
- Update/delete restricted to owner.
- All three RPC functions are SECURITY DEFINER (service role) so they can
  modify any user's request and call wallet functions regardless of RLS.
- EXECUTE granted to authenticated only.

4. Notes
- The freeze happens at request time to prevent double-spending.
- If rejected, the frozen amount is refunded automatically.
- Minimum withdrawal amount is enforced in the app UI (1000 FCFA).
*/

CREATE TABLE IF NOT EXISTS withdrawal_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  amount integer NOT NULL CHECK (amount > 0),
  payment_method text NOT NULL CHECK (payment_method IN ('airtel', 'moov')),
  phone_number text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reject_reason text,
  created_at timestamptz DEFAULT now(),
  reviewed_at timestamptz
);

ALTER TABLE withdrawal_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_withdrawals" ON withdrawal_requests;
CREATE POLICY "select_own_withdrawals"
  ON withdrawal_requests FOR SELECT
  TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "insert_own_withdrawals" ON withdrawal_requests;
CREATE POLICY "insert_own_withdrawals"
  ON withdrawal_requests FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "update_own_withdrawals" ON withdrawal_requests;
CREATE POLICY "update_own_withdrawals"
  ON withdrawal_requests FOR UPDATE
  TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "delete_own_withdrawals" ON withdrawal_requests;
CREATE POLICY "delete_own_withdrawals"
  ON withdrawal_requests FOR DELETE
  TO authenticated USING (auth.uid() = user_id);

-- Request withdrawal: freeze funds immediately, then create the request row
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
  withdraw_result jsonb;
  new_req_id uuid;
BEGIN
  -- Validate method
  IF p_method NOT IN ('airtel', 'moov') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Invalid payment method');
  END IF;

  -- Check balance
  SELECT balance INTO current_balance FROM wallets WHERE user_id = p_user_id;
  IF current_balance IS NULL OR current_balance < p_amount THEN
    RETURN jsonb_build_object('success', false, 'error', 'Insufficient balance');
  END IF;

  -- Freeze: deduct immediately
  SELECT withdraw_wallet_funds(p_user_id, p_amount) INTO withdraw_result;

  -- Insert withdrawal request
  INSERT INTO withdrawal_requests (user_id, amount, payment_method, phone_number, status)
  VALUES (p_user_id, p_amount, p_method, p_phone, 'pending')
  RETURNING id INTO new_req_id;

  -- Record wallet transaction
  INSERT INTO wallet_transactions (user_id, type, amount, description)
  VALUES (p_user_id, 'withdraw', -p_amount,
    'سحب ' || CASE WHEN p_method = 'airtel' THEN 'Airtel Money' ELSE 'Moov Money' END);

  RETURN jsonb_build_object('success', true, 'request_id', new_req_id);
END;
$$;

-- Approve withdrawal: just mark approved (funds already deducted)
CREATE OR REPLACE FUNCTION approve_withdrawal(p_request_id uuid)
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

  UPDATE withdrawal_requests
  SET status = 'approved', reviewed_at = now()
  WHERE id = p_request_id;

  RETURN jsonb_build_object('success', true);
END;
$$;

-- Reject withdrawal: refund the frozen amount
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

  -- Refund the frozen amount
  PERFORM add_wallet_funds(req.user_id, req.amount);

  -- Record refund transaction
  INSERT INTO wallet_transactions (user_id, type, amount, description)
  VALUES (req.user_id, 'topup', req.amount, 'استرجاع مبلغ سحب مرفوض');

  -- Mark rejected
  UPDATE withdrawal_requests
  SET status = 'rejected', reject_reason = p_reason, reviewed_at = now()
  WHERE id = p_request_id;

  RETURN jsonb_build_object('success', true);
END;
$$;

GRANT EXECUTE ON FUNCTION request_withdrawal(uuid, integer, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION approve_withdrawal(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION reject_withdrawal(uuid, text) TO authenticated;
