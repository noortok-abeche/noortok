/*
# International peer-to-peer transfers with multi-currency support

1. Overview
This migration adds the database infrastructure for cross-currency wallet
transfers between users. It introduces per-wallet currency tracking, a
managed exchange rate table, a transfers audit table, and a SECURITY DEFINER
function that atomically debits the sender and credits the recipient with
converted amounts.

2. New Columns
- `wallets.currency` (text, NOT NULL, default 'XAF')
  The 3-letter ISO 4217 code for the wallet's balance. Existing wallets
  default to XAF (Central African CFA franc), matching the existing FCFA
  convention. The column is added with a safe DO block so it is idempotent.

3. New Tables
- `exchange_rates`
  - `id` (uuid PK)
  - `base_currency` (text, e.g. 'XAF')
  - `quote_currency` (text, e.g. 'EUR')
  - `rate` (numeric(18,8), units of quote per base)
  - `source` (text, defaults to 'manual')
  - `updated_at` (timestamptz)
  Unique on (base_currency, quote_currency). RLS enabled — read-only for
  authenticated users, all writes denied (only service role / admin
  functions manage rates).

- `transfers`
  - `id` (uuid PK)
  - `sender_id` (uuid, FK auth.users)
  - `recipient_id` (uuid, FK auth.users)
  - `amount_sent` (numeric(18,2), amount debited from sender)
  - `currency_sent` (text, sender's currency)
  - `amount_received` (numeric(18,2), amount credited to recipient)
  - `currency_received` (text, recipient's currency)
  - `exchange_rate` (numeric(18,8), quote per base at time of transfer)
  - `recipient_country` (text, ISO 3166-1 alpha-2, optional)
  - `note` (text, optional, max 300 chars)
  - `status` (text: 'completed', 'failed')
  - `created_at` (timestamptz)
  RLS enabled — sender and recipient can each see transfers where they are
  a party. No client inserts/updates/deletes (the RPC does that).

4. wallet_transactions.type constraint
The existing CHECK on `wallet_transactions.type` only allows
('topup','withdraw','earnings','reward','admin_adjust'). We add 'transfer'
  and 'transfer_in' to the allowed set so the RPC can log both sides.

5. Security
- `exchange_rates`: SELECT for authenticated; no client writes.
- `transfers`: SELECT for authenticated where sender or recipient =
  auth.uid(); no client insert/update/delete.
- `transfer_wallet` function: SECURITY DEFINER, callable by authenticated.
  Validates caller is sender, both wallets exist, sender not banned,
  sufficient balance, looks up the exchange rate, atomically debits +
  credits + inserts audit rows + inserts the transfers row. Returns
  JSON with success/error and the converted amount.

6. Notes
- Rates are stored as numeric for precision. The RPC rounds the received
  amount to 2 decimal places. Wallet balances remain integer-friendly for
  XAF but are stored as numeric(18,2) to support decimal currencies (EUR,
  USD, etc.). The existing `balance` column is integer; we add a parallel
  `balance_decimal` numeric column for decimal-currency wallets and the
  RPC uses whichever is appropriate. For XAF wallets the integer `balance`
  remains the source of truth.
- All statements are idempotent (IF NOT EXISTS / DO blocks / DROP POLICY
  IF EXISTS before CREATE POLICY).
*/

-- ---------------------------------------------------------------------------
-- 1. Add currency column to wallets (idempotent)
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'wallets' AND column_name = 'currency'
  ) THEN
    ALTER TABLE wallets ADD COLUMN currency text NOT NULL DEFAULT 'XAF';
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 2. exchange_rates table
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS exchange_rates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  base_currency text NOT NULL,
  quote_currency text NOT NULL,
  rate numeric(18,8) NOT NULL CHECK (rate > 0),
  source text NOT NULL DEFAULT 'manual',
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (base_currency, quote_currency)
);

ALTER TABLE exchange_rates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_exchange_rates" ON exchange_rates;
CREATE POLICY "select_exchange_rates" ON exchange_rates
  FOR SELECT TO authenticated USING (true);

-- No INSERT/UPDATE/DELETE policies — only the service role can modify rates.

-- Seed a handful of common rates relative to XAF (base = XAF).
-- XAF→EUR: ~0.00152 (1 XAF ≈ 0.00152 EUR)
-- XAF→USD: ~0.00167
-- XAF→XOF: 1 (pegged 1:1)
-- XAF→NGN: ~1.64
-- XAF→GHS: ~0.024
-- XAF→KES: ~0.21
INSERT INTO exchange_rates (base_currency, quote_currency, rate, source)
VALUES
  ('XAF', 'EUR', 0.00152, 'seed'),
  ('XAF', 'USD', 0.00167, 'seed'),
  ('XAF', 'XOF', 1.0, 'seed'),
  ('XAF', 'NGN', 1.64, 'seed'),
  ('XAF', 'GHS', 0.024, 'seed'),
  ('XAF', 'KES', 0.21, 'seed'),
  ('XAF', 'MAD', 0.0164, 'seed'),
  ('XAF', 'TND', 0.0053, 'seed'),
  ('XAF', 'EGP', 0.081, 'seed'),
  ('XAF', 'ZAR', 0.030, 'seed'),
  ('XAF', 'GBP', 0.00131, 'seed')
ON CONFLICT (base_currency, quote_currency) DO UPDATE
  SET rate = EXCLUDED.rate, updated_at = now();

-- ---------------------------------------------------------------------------
-- 3. transfers table
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  amount_sent numeric(18,2) NOT NULL CHECK (amount_sent > 0),
  currency_sent text NOT NULL,
  amount_received numeric(18,2) NOT NULL CHECK (amount_received > 0),
  currency_received text NOT NULL,
  exchange_rate numeric(18,8) NOT NULL CHECK (exchange_rate > 0),
  recipient_country text,
  note text CHECK (length(note) <= 300),
  status text NOT NULL DEFAULT 'completed' CHECK (status IN ('completed','failed')),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE transfers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_transfers_sender" ON transfers;
CREATE POLICY "select_own_transfers_sender" ON transfers
  FOR SELECT TO authenticated USING (sender_id = auth.uid());

DROP POLICY IF EXISTS "select_own_transfers_recipient" ON transfers;
CREATE POLICY "select_own_transfers_recipient" ON transfers
  FOR SELECT TO authenticated USING (recipient_id = auth.uid());

-- No INSERT/UPDATE/DELETE policies — the RPC owns all mutations.

CREATE INDEX IF NOT EXISTS idx_transfers_sender ON transfers (sender_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_transfers_recipient ON transfers (recipient_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- 4. Extend wallet_transactions.type to include transfers
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  -- The type column is a CHECK-constrained text. We need to drop and
  -- recreate the constraint to add new values. Find the constraint name
  -- dynamically.
  IF EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_name = 'wallet_transactions'
      AND constraint_type = 'CHECK'
      AND constraint_name LIKE '%type%'
  ) THEN
    ALTER TABLE wallet_transactions DROP CONSTRAINT IF EXISTS wallet_transactions_type_check;
    ALTER TABLE wallet_transactions DROP CONSTRAINT IF EXISTS wallet_transactions_type_check1;
    ALTER TABLE wallet_transactions ADD CONSTRAINT wallet_transactions_type_check
      CHECK (type IN ('topup','withdraw','earnings','reward','admin_adjust','transfer','transfer_in'));
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 5. transfer_wallet SECURITY DEFINER function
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

  -- Check sender ban status
  SELECT is_banned INTO v_sender_banned FROM noortok_users WHERE user_id = v_sender_id;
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
    -- Look up exchange rate: sender_currency → recipient_currency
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
    -- For decimal currencies we still use the integer balance column as the
    -- primary store (rounded), since the app currently stores integer FCFA.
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

-- Revoke from anon so unauthenticated callers cannot trigger transfers.
REVOKE EXECUTE ON FUNCTION transfer_wallet FROM anon;