/*
# Secure the wallet: all money movements are server-side and tied to the signed-in user

## Summary
Before this change anyone (even without signing in) could call functions that add money to or
remove money from ANY wallet by passing an arbitrary user id. Users could also insert or edit
withdrawal requests directly, edit top-up requests after submitting them, and write their own
wallet/transaction rows. This migration closes all of those paths.

## 1. Functions removed from public access
- `add_wallet_funds(uuid, integer)` and `withdraw_wallet_funds(uuid, integer)`: EXECUTE revoked from
  PUBLIC / anon / authenticated. They can no longer be called from the app at all.

## 2. Functions replaced (identity now comes from the session, never from a parameter)
- `request_withdrawal(p_amount, p_method, p_phone)` replaces the old 4-argument version that accepted
  `p_user_id`. Requires sign-in, rejects banned users, validates amount (1..1,000,000), method and
  phone, and deducts amount + 10% fee atomically (no race between check and deduction).
- `process_ad_revenue(p_ad_id)` replaces the old version that accepted `p_viewer_id`. Requires sign-in,
  only pays for approved ads, once per user per ad (serialized with an advisory lock).

## 3. Admin review functions hardened
- `approve_topup_request`, `reject_topup_request`, `approve_withdrawal`, `reject_withdrawal`:
  the "pending -> processed" transition is now a single atomic UPDATE, so a request can never be
  approved/refunded twice. They no longer record duplicate transaction rows. EXECUTE revoked from anon.

## 4. Table privileges
- `wallets`, `wallet_transactions`: read-only for the owner; no client writes.
- `card_transactions`: no client writes (the simulated card payment is removed from the app).
- `withdrawal_requests`: no client insert/update/delete; created only by `request_withdrawal`.
- `topup_requests`: client may only insert amount, method, transaction id and receipt; status always
  starts as pending; no client updates.
- anon loses all access to these five tables.
- New admin SELECT policies so the admin panel can list every user's top-up/withdrawal/card records.

## 5. Constraints
- `topup_requests`: amount must be 1..1,000,000 and method airtel/moov (added NOT VALID; existing rows
  already comply).
*/

-- 1. lock internal money primitives
REVOKE EXECUTE ON FUNCTION public.add_wallet_funds(uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.withdraw_wallet_funds(uuid, integer) FROM PUBLIC, anon, authenticated;

-- 2a. withdrawal request bound to the session
DROP FUNCTION IF EXISTS public.request_withdrawal(uuid, integer, text, text);

CREATE OR REPLACE FUNCTION public.request_withdrawal(p_amount integer, p_method text, p_phone text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_fee integer;
  v_total integer;
  v_phone text := regexp_replace(coalesce(p_phone, ''), '\s', '', 'g');
  v_req_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'auth_required');
  END IF;
  IF is_banned_user() THEN
    RETURN jsonb_build_object('success', false, 'error', 'banned');
  END IF;
  IF p_amount IS NULL OR p_amount < 1 OR p_amount > 1000000 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_amount');
  END IF;
  IF p_method NOT IN ('airtel', 'moov') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_method');
  END IF;
  IF v_phone !~ '^\+?[0-9]{6,15}$' THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_phone');
  END IF;

  v_fee := round(p_amount * 0.10)::integer;
  v_total := p_amount + v_fee;

  UPDATE wallets SET balance = balance - v_total, updated_at = now()
  WHERE user_id = v_uid AND balance >= v_total;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'insufficient_balance');
  END IF;

  INSERT INTO withdrawal_requests (user_id, amount, fee_amount, net_amount, payment_method, phone_number, status)
  VALUES (v_uid, v_total, v_fee, p_amount, p_method, v_phone, 'pending')
  RETURNING id INTO v_req_id;

  INSERT INTO wallet_transactions (user_id, type, amount, description)
  VALUES (v_uid, 'withdraw', -p_amount,
          'سحب ' || CASE WHEN p_method = 'airtel' THEN 'Airtel Money' ELSE 'Moov Money' END);
  INSERT INTO wallet_transactions (user_id, type, amount, description)
  VALUES (v_uid, 'withdraw', -v_fee, 'رسوم خدمة السحب (10%)');

  RETURN jsonb_build_object('success', true, 'request_id', v_req_id, 'fee', v_fee, 'total', v_total);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.request_withdrawal(integer, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_withdrawal(integer, text, text) TO authenticated;

-- 2b. ad revenue bound to the session
DROP FUNCTION IF EXISTS public.process_ad_revenue(uuid, uuid);

CREATE OR REPLACE FUNCTION public.process_ad_revenue(p_ad_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_cost integer;
  v_share integer;
BEGIN
  IF v_uid IS NULL OR p_ad_id IS NULL THEN
    RETURN 0;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(v_uid::text || ':' || p_ad_id::text));

  SELECT cost_per_view INTO v_cost FROM ads WHERE id = p_ad_id AND status = 'approved';
  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  IF EXISTS (
    SELECT 1 FROM wallet_transactions
    WHERE user_id = v_uid AND type = 'earnings' AND description = 'Ad earnings ' || p_ad_id::text
  ) THEN
    RETURN 0;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM videos WHERE user_id = v_uid AND status = 'approved') THEN
    RETURN 0;
  END IF;

  v_share := floor(v_cost / 2.0);
  IF v_share <= 0 THEN
    RETURN 0;
  END IF;

  UPDATE wallets SET balance = balance + v_share, updated_at = now() WHERE user_id = v_uid;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  INSERT INTO wallet_transactions (user_id, type, amount, description)
  VALUES (v_uid, 'earnings', v_share, 'Ad earnings ' || p_ad_id::text);

  RETURN v_share;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.process_ad_revenue(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.process_ad_revenue(uuid) TO authenticated;

-- 3. admin review functions: atomic state transitions
CREATE OR REPLACE FUNCTION public.approve_topup_request(p_request_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  req topup_requests;
BEGIN
  IF NOT is_admin() THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not authorized');
  END IF;

  UPDATE topup_requests SET status = 'approved', reviewed_at = now()
  WHERE id = p_request_id AND status = 'pending'
  RETURNING * INTO req;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Request not found or already processed');
  END IF;

  UPDATE wallets SET balance = balance + req.amount, updated_at = now() WHERE user_id = req.user_id;
  IF NOT FOUND THEN
    INSERT INTO wallets (user_id, balance) VALUES (req.user_id, req.amount);
  END IF;

  INSERT INTO wallet_transactions (user_id, type, amount, description)
  VALUES (req.user_id, 'topup', req.amount,
          'شحن ' || CASE WHEN req.payment_method = 'airtel' THEN 'Airtel Money' ELSE 'Moov Money' END);

  RETURN jsonb_build_object('success', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_topup_request(p_request_id uuid, p_reason text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT is_admin() THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not authorized');
  END IF;
  UPDATE topup_requests
  SET status = 'rejected', reject_reason = left(p_reason, 500), reviewed_at = now()
  WHERE id = p_request_id AND status = 'pending';
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Request not found or already processed');
  END IF;
  RETURN jsonb_build_object('success', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.approve_withdrawal(p_request_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT is_admin() THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not authorized');
  END IF;
  UPDATE withdrawal_requests SET status = 'approved', reviewed_at = now()
  WHERE id = p_request_id AND status = 'pending';
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Request not found or already processed');
  END IF;
  RETURN jsonb_build_object('success', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_withdrawal(p_request_id uuid, p_reason text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  req withdrawal_requests;
BEGIN
  IF NOT is_admin() THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not authorized');
  END IF;

  UPDATE withdrawal_requests
  SET status = 'rejected', reject_reason = left(p_reason, 500), reviewed_at = now()
  WHERE id = p_request_id AND status = 'pending'
  RETURNING * INTO req;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Request not found or already processed');
  END IF;

  UPDATE wallets SET balance = balance + req.amount, updated_at = now() WHERE user_id = req.user_id;
  INSERT INTO wallet_transactions (user_id, type, amount, description)
  VALUES (req.user_id, 'topup', req.amount, 'استرجاع مبلغ سحب مرفوض');

  RETURN jsonb_build_object('success', true);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.approve_topup_request(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.reject_topup_request(uuid, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.approve_withdrawal(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.reject_withdrawal(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_topup_request(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reject_topup_request(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.approve_withdrawal(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reject_withdrawal(uuid, text) TO authenticated;

-- 4. table privileges
REVOKE ALL ON public.wallets, public.wallet_transactions, public.card_transactions,
              public.topup_requests, public.withdrawal_requests FROM anon;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON public.wallets, public.wallet_transactions, public.card_transactions,
     public.topup_requests, public.withdrawal_requests FROM authenticated;

GRANT SELECT ON public.wallets, public.wallet_transactions, public.card_transactions,
               public.topup_requests, public.withdrawal_requests TO authenticated;

GRANT INSERT (user_id, amount, payment_method, transaction_id, receipt_url) ON public.topup_requests TO authenticated;
GRANT DELETE ON public.topup_requests TO authenticated;

DROP POLICY IF EXISTS "update_own_topup_requests" ON public.topup_requests;
DROP POLICY IF EXISTS "insert_own_withdrawals" ON public.withdrawal_requests;
DROP POLICY IF EXISTS "update_own_withdrawals" ON public.withdrawal_requests;
DROP POLICY IF EXISTS "delete_own_withdrawals" ON public.withdrawal_requests;
DROP POLICY IF EXISTS "insert_own_card_tx" ON public.card_transactions;

DROP POLICY IF EXISTS "delete_own_topup_requests" ON public.topup_requests;
CREATE POLICY "delete_own_topup_requests" ON public.topup_requests FOR DELETE
  TO authenticated USING (auth.uid() = user_id AND status <> 'approved');

DROP POLICY IF EXISTS "admin_select_topup_requests" ON public.topup_requests;
CREATE POLICY "admin_select_topup_requests" ON public.topup_requests FOR SELECT
  TO authenticated USING (is_admin());

DROP POLICY IF EXISTS "admin_select_withdrawals" ON public.withdrawal_requests;
CREATE POLICY "admin_select_withdrawals" ON public.withdrawal_requests FOR SELECT
  TO authenticated USING (is_admin());

DROP POLICY IF EXISTS "admin_select_card_tx" ON public.card_transactions;
CREATE POLICY "admin_select_card_tx" ON public.card_transactions FOR SELECT
  TO authenticated USING (is_admin());

-- 5. constraints on top-up requests
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'topup_requests_amount_range') THEN
    ALTER TABLE public.topup_requests
      ADD CONSTRAINT topup_requests_amount_range CHECK (amount BETWEEN 1 AND 1000000) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'topup_requests_method_valid') THEN
    ALTER TABLE public.topup_requests
      ADD CONSTRAINT topup_requests_method_valid CHECK (payment_method IN ('airtel', 'moov')) NOT VALID;
  END IF;
END $$;
