/*
# Create topup_requests table for pending mobile money deposits

1. New Table
- `topup_requests` — stores user recharge requests via Airtel Money / Moov Money
  that need manual admin review before crediting the wallet.
- `id` (uuid, primary key)
- `user_id` (uuid, not null, defaults to auth.uid())
- `amount` (integer, not null) — amount in FCFA
- `payment_method` (text, not null) — 'airtel' or 'moov'
- `transaction_id` (text) — the mobile money transaction reference the user entered
- `receipt_url` (text) — optional uploaded receipt image URL in storage
- `status` (text, not null, default 'pending') — 'pending', 'approved', 'rejected'
- `created_at` (timestamptz, default now())
- `reviewed_at` (timestamptz, nullable)

2. Security
- RLS enabled.
- Owner-scoped CRUD: users can read/insert their own requests.
- Update/delete restricted to owner (for cancellation only).
- Admin approval happens via service role or admin panel (not client-side).

3. Notes
- Card payments still use the instant `add_wallet_funds` RPC.
- Mobile money requests are saved as 'pending' and shown in the user's
  transaction history with a "قيد المراجعة" badge until approved.
*/

CREATE TABLE IF NOT EXISTS topup_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  amount integer NOT NULL CHECK (amount > 0),
  payment_method text NOT NULL CHECK (payment_method IN ('airtel', 'moov')),
  transaction_id text,
  receipt_url text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at timestamptz DEFAULT now(),
  reviewed_at timestamptz
);

ALTER TABLE topup_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_topup_requests" ON topup_requests;
CREATE POLICY "select_own_topup_requests"
  ON topup_requests FOR SELECT
  TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "insert_own_topup_requests" ON topup_requests;
CREATE POLICY "insert_own_topup_requests"
  ON topup_requests FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "update_own_topup_requests" ON topup_requests;
CREATE POLICY "update_own_topup_requests"
  ON topup_requests FOR UPDATE
  TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "delete_own_topup_requests" ON topup_requests;
CREATE POLICY "delete_own_topup_requests"
  ON topup_requests FOR DELETE
  TO authenticated USING (auth.uid() = user_id);
