/*
# Fix transfer_wallet: is_banned column reference + transfers INSERT policy

1. Problem
The `transfer_wallet` SECURITY DEFINER function references
`noortok_users.is_banned` in its ban check, but the `is_banned` column
lives on the `profiles` table, not `noortok_users`. This causes every
P2P transfer to fail with a "column does not exist" error, leaving the
`transfers` table permanently empty.

Additionally, the `transfers` table has RLS enabled but no INSERT
policy. The `transfer_wallet` function is SECURITY DEFINER (runs as
the table owner), so it bypasses RLS — but this is still good to have
for completeness and any future direct inserts.

2. Changes
- Recreate `transfer_wallet` with the ban check reading from `profiles`
  instead of `noortok_users`.
- Add an INSERT policy on `transfers` scoped to authenticated users
  (they can only insert rows where they are the sender).

3. Security
- The ban check now correctly queries `profiles.is_banned` for the
  sender's user_id.
- The INSERT policy uses `auth.uid() = sender_id` so users can only
  create transfers from their own account. (The actual transfer
  creation goes through the SECURITY DEFINER function which bypasses
  RLS, but this policy covers any direct inserts.)
- No data is lost — the function is recreated with CREATE OR REPLACE,
  no tables or columns are touched.
*/

-- ---------------------------------------------------------------------------
-- Fix transfer_wallet: read is_banned from profiles, not noortok_users
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION transfer_wallet(
  p_recipient_id uuid,
  p_amount numeric,
  p_recipient_country text DEFAULT NULL,
  p_note text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sender_id uuid := auth.uid();
  v_sender_banned boolean;
  v_sender_wallet wallets%ROWTYPE;
  v_recipient_wallet wallets%ROWTYPE;
  v_rate numeric(18,8);
  v_amount_sent numeric(18,2);
  v_amount_received numeric(18,2);
  v_transfer_id uuid;
BEGIN
  -- Validate caller
  IF v_sender_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'auth_required');
  END IF;

  IF v_sender_id = p_recipient_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'self_transfer');
  END IF;

  IF p_amount <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_amount');
  END IF;

  v_amount_sent := round(p_amount::numeric, 2);

  -- Check sender ban status from profiles table (not noortok_users)
  SELECT is_banned INTO v_sender_banned FROM profiles WHERE user_id = v_sender_id;
  IF v_sender_banned THEN
    RETURN jsonb_build_object('success', false, 'error', 'banned');
  END IF;

  -- Lock sender wallet
  SELECT * INTO v_sender_wallet FROM wallets WHERE user_id = v_sender_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'sender_wallet_missing');
  END IF;

  IF v_sender_wallet.balance < v_amount_sent THEN
    RETURN jsonb_build_object('success', false, 'error', 'insufficient_balance');
  END IF;

  -- Lock recipient wallet
  SELECT * INTO v_recipient_wallet FROM wallets WHERE user_id = p_recipient_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'recipient_wallet_missing');
  END IF;

  -- Same currency: rate = 1
  IF v_sender_wallet.currency = v_recipient_wallet.currency THEN
    v_rate := 1.0;
  ELSE
    -- Look up exchange rate: sender_currency -> recipient_currency
    SELECT rate INTO v_rate
    FROM exchange_rates
    WHERE base_currency = v_sender_wallet.currency
    AND quote_currency = v_recipient_wallet.currency;

    IF NOT FOUND THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'no_exchange_rate',
        'from', v_sender_wallet.currency,
        'to', v_recipient_wallet.currency
      );
    END IF;
  END IF;

  v_amount_received := round(v_amount_sent * v_rate, 2);

  -- Debit sender (integer balance for XAF; numeric for others)
  IF v_sender_wallet.currency IN ('XAF','XOF','CLP','PYG','UGX','RWF','VUV') THEN
    UPDATE wallets SET balance = balance - v_amount_sent::int, updated_at = now()
    WHERE user_id = v_sender_id;
  ELSE
    UPDATE wallets SET balance = balance - round(v_amount_sent), updated_at = now()
    WHERE user_id = v_sender_id;
  END IF;

  -- Credit recipient
  IF v_recipient_wallet.currency IN ('XAF','XOF','CLP','PYG','UGX','RWF','VUV') THEN
    UPDATE wallets SET balance = balance + v_amount_received::int, updated_at = now()
    WHERE user_id = p_recipient_id;
  ELSE
    UPDATE wallets SET balance = balance + round(v_amount_received), updated_at = now()
    WHERE user_id = p_recipient_id;
  END IF;

  -- Insert transfer record
  INSERT INTO transfers (sender_id, recipient_id, amount_sent, currency_sent,
    amount_received, currency_received, exchange_rate, recipient_country, note)
  VALUES (v_sender_id, p_recipient_id, v_amount_sent, v_sender_wallet.currency,
    v_amount_received, v_recipient_wallet.currency, v_rate, p_recipient_country, p_note)
  RETURNING id INTO v_transfer_id;

  -- Sender transaction log (negative)
  INSERT INTO wallet_transactions (user_id, type, amount, description)
  VALUES (v_sender_id, 'transfer', -v_amount_sent::int,
    COALESCE('تحويل إلى ' || v_recipient_wallet.currency, 'تحويل'));

  -- Recipient transaction log (positive)
  INSERT INTO wallet_transactions (user_id, type, amount, description)
  VALUES (p_recipient_id, 'transfer_in', v_amount_received::int,
    COALESCE('تحويل وارد من ' || v_sender_wallet.currency, 'تحويل وارد'));

  RETURN jsonb_build_object(
    'success', true,
    'transfer_id', v_transfer_id,
    'amount_sent', v_amount_sent,
    'currency_sent', v_sender_wallet.currency,
    'amount_received', v_amount_received,
    'currency_received', v_recipient_wallet.currency,
    'exchange_rate', v_rate
  );
END;
$$;

GRANT EXECUTE ON FUNCTION transfer_wallet TO authenticated;
REVOKE EXECUTE ON FUNCTION transfer_wallet FROM anon;

-- ---------------------------------------------------------------------------
-- Add INSERT policy on transfers (for completeness / direct inserts)
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "insert_own_transfers" ON transfers;
CREATE POLICY "insert_own_transfers" ON transfers FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = sender_id);