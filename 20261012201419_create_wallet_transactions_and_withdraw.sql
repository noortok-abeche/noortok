/*
# Create wallet_transactions table and withdraw function

1. New Tables
- `wallet_transactions` — records every wallet balance change (top-up, withdrawal, ad earnings, reward).
  - `id` (uuid, primary key)
  - `user_id` (uuid, the wallet owner)
  - `type` (text: 'topup' | 'withdraw' | 'earnings' | 'reward')
  - `amount` (integer, positive for credit, negative for debit)
  - `description` (text, optional human-readable note)
  - `created_at` (timestamptz)

2. New Functions
- `withdraw_wallet_funds(p_user_id, p_amount)` — SECURITY DEFINER function to withdraw funds.
  Deducts from balance if sufficient funds exist, otherwise raises an exception.
  Inserts a transaction record with type='withdraw' and negative amount.
- Updated `add_wallet_funds` to also insert a transaction record with type='topup'.

3. Security
- Enable RLS on `wallet_transactions`.
- SELECT: users can only read their own transactions.
- INSERT: only via SECURITY DEFINER functions (no direct user inserts).

4. Notes
- All amounts in FCFA (integer, no decimals).
- Transaction records are immutable audit logs (no UPDATE/DELETE policies).
*/

CREATE TABLE IF NOT EXISTS wallet_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('topup', 'withdraw', 'earnings', 'reward')),
  amount integer NOT NULL,
  description text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_wallet_tx_user ON wallet_transactions(user_id, created_at DESC);

ALTER TABLE wallet_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_transactions" ON wallet_transactions;
CREATE POLICY "select_own_transactions"
ON wallet_transactions FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

-- Withdraw function (SECURITY DEFINER — only way to decrease balance)
CREATE OR REPLACE FUNCTION withdraw_wallet_funds(p_user_id uuid, p_amount integer)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  current_balance integer;
BEGIN
  IF p_amount <= 0 THEN
    RAISE EXCEPTION 'Amount must be positive';
  END IF;
  IF p_amount > 1000000 THEN
    RAISE EXCEPTION 'Amount too large';
  END IF;

  SELECT balance INTO current_balance FROM wallets WHERE user_id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Wallet not found';
  END IF;
  IF current_balance < p_amount THEN
    RAISE EXCEPTION 'Insufficient balance';
  END IF;

  UPDATE wallets SET balance = balance - p_amount, updated_at = now() WHERE user_id = p_user_id;
  INSERT INTO wallet_transactions (user_id, type, amount, description)
  VALUES (p_user_id, 'withdraw', -p_amount, 'Retrait de fonds');
END;
$$;

-- Update add_wallet_funds to also record a transaction
CREATE OR REPLACE FUNCTION add_wallet_funds(p_user_id uuid, p_amount integer)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_amount <= 0 THEN
    RAISE EXCEPTION 'Amount must be positive';
  END IF;
  IF p_amount > 1000000 THEN
    RAISE EXCEPTION 'Amount too large';
  END IF;
  UPDATE wallets SET balance = balance + p_amount, updated_at = now() WHERE user_id = p_user_id;
  IF NOT FOUND THEN
    INSERT INTO wallets (user_id, balance) VALUES (p_user_id, p_amount);
  END IF;
  INSERT INTO wallet_transactions (user_id, type, amount, description)
  VALUES (p_user_id, 'topup', p_amount, 'Recharge du portefeuille');
END;
$$;

GRANT EXECUTE ON FUNCTION withdraw_wallet_funds(uuid, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION add_wallet_funds(uuid, integer) TO authenticated;
