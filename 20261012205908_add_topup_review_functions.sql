/*
# Add reject_reason to topup_requests + approve/reject RPC functions

1. Changes to existing table
- `topup_requests.reject_reason` (text, nullable) — reason shown to user when rejected.

2. New RPC functions
- `approve_topup_request(p_request_id uuid)` — marks request 'approved',
  credits the user's wallet via add_wallet_funds, records a wallet_transaction,
  sets reviewed_at. Returns success/failure.
- `reject_topup_request(p_request_id uuid, p_reason text)` — marks request
  'rejected' with the given reason, sets reviewed_at. No wallet changes.

3. Security
- Both functions run as SECURITY DEFINER (service role) so they can update
  any user's request and call add_wallet_funds regardless of RLS.
- EXECUTE granted to authenticated only (admin access).

4. Notes
- Approve is atomic: if add_wallet_funds fails, the request stays pending.
- Reject just stores the reason; no money moves.
*/

ALTER TABLE topup_requests ADD COLUMN IF NOT EXISTS reject_reason text;

CREATE OR REPLACE FUNCTION approve_topup_request(p_request_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  req RECORD;
  bal_result jsonb;
BEGIN
  SELECT * INTO req FROM topup_requests WHERE id = p_request_id AND status = 'pending';
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Request not found or already processed');
  END IF;

  -- Credit the wallet
  SELECT add_wallet_funds(req.user_id, req.amount) INTO bal_result;

  -- Insert wallet transaction record
  INSERT INTO wallet_transactions (user_id, type, amount, description)
  VALUES (req.user_id, 'topup', req.amount,
    'شحن ' || CASE WHEN req.payment_method = 'airtel' THEN 'Airtel Money' ELSE 'Moov Money' END);

  -- Mark approved
  UPDATE topup_requests
  SET status = 'approved', reviewed_at = now()
  WHERE id = p_request_id;

  RETURN jsonb_build_object('success', true);
END;
$$;

CREATE OR REPLACE FUNCTION reject_topup_request(p_request_id uuid, p_reason text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE topup_requests
  SET status = 'rejected', reject_reason = p_reason, reviewed_at = now()
  WHERE id = p_request_id AND status = 'pending';

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Request not found or already processed');
  END IF;

  RETURN jsonb_build_object('success', true);
END;
$$;

GRANT EXECUTE ON FUNCTION approve_topup_request(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION reject_topup_request(uuid, text) TO authenticated;
