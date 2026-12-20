/*
# Create card_transactions table for mock card payments + merchant balance tracking

1. New Table
- `card_transactions` — records every card top-up (mock mode for now, ready for Stripe later)
- `id` (uuid, primary key)
- `user_id` (uuid, not null, defaults to auth.uid())
- `amount` (integer, not null) — amount charged in FCFA
- `card_last4` (text) — last 4 digits of card for display
- `card_brand` (text) — 'visa' or 'mastercard'
- `status` (text, default 'completed') — 'completed' (mock mode always succeeds)
- `created_at` (timestamptz, default now())

2. RLS
- Owner-scoped: users can read their own card transactions.
- Insert allowed for authenticated (the app inserts after mock success).
- No update/delete from client side.

3. Notes
- In mock mode, payment always succeeds. When Stripe is configured later,
  the edge function will insert the row after a real PaymentIntent confirms.
- The merchant balance is the SUM of all card_transactions.amount.
*/

CREATE TABLE IF NOT EXISTS card_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  amount integer NOT NULL CHECK (amount > 0),
  card_last4 text NOT NULL,
  card_brand text NOT NULL CHECK (card_brand IN ('visa', 'mastercard')),
  status text NOT NULL DEFAULT 'completed' CHECK (status IN ('pending', 'completed', 'failed')),
  created_at timestamptz DEFAULT now()
);

ALTER TABLE card_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_card_tx" ON card_transactions;
CREATE POLICY "select_own_card_tx"
  ON card_transactions FOR SELECT
  TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "insert_own_card_tx" ON card_transactions;
CREATE POLICY "insert_own_card_tx"
  ON card_transactions FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = user_id);
