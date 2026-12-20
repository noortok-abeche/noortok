/*
# Password reset OTP codes (SMS-delivered)

1. New Table
- `password_reset_otps`
  - `id` (uuid PK)
  - `phone` (text) — the phone number requesting the reset
  - `code_hash` (text) — bcrypt-style hash not available; store a pgcrypto digest of the code so the raw code is never persisted
  - `attempts` (int) — failed verification attempts
  - `consumed_at` (timestamptz) — when the code was used
  - `expires_at` (timestamptz) — when the code expires (10 minutes)
  - `created_at` (timestamptz)
  - `requested_by_admin` (bool) — whether an admin triggered the reset

2. Security
- RLS enabled. The browser never reads this table directly; the edge function
  uses the service role to insert and verify codes. We still enable RLS and
  deny all anon/authenticated access so no client can enumerate or read codes.
- Only the service role (server-side edge functions) can read and write.

3. Notes
- The raw 6-digit code is hashed with digest() before storage.
- A user may have at most one unconsumed, unexpired code at a time; older ones
  are invalidated when a new request comes in.
- The table is idempotent and safe to re-run.
*/

CREATE TABLE IF NOT EXISTS password_reset_otps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone text NOT NULL,
  code_hash text NOT NULL,
  attempts int NOT NULL DEFAULT 0,
  consumed_at timestamptz,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '10 minutes'),
  created_at timestamptz NOT NULL DEFAULT now(),
  requested_by_admin boolean NOT NULL DEFAULT false
);

ALTER TABLE password_reset_otps ENABLE ROW LEVEL SECURITY;

-- Deny all client access. Only the service role bypasses RLS.
DROP POLICY IF EXISTS "deny_all_password_reset_otps_select" ON password_reset_otps;
CREATE POLICY "deny_all_password_reset_otps_select" ON password_reset_otps
  FOR SELECT TO anon, authenticated USING (false);

DROP POLICY IF EXISTS "deny_all_password_reset_otps_insert" ON password_reset_otps;
CREATE POLICY "deny_all_password_reset_otps_insert" ON password_reset_otps
  FOR INSERT TO anon, authenticated WITH CHECK (false);

DROP POLICY IF EXISTS "deny_all_password_reset_otps_update" ON password_reset_otps;
CREATE POLICY "deny_all_password_reset_otps_update" ON password_reset_otps
  FOR UPDATE TO anon, authenticated USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS "deny_all_password_reset_otps_delete" ON password_reset_otps;
CREATE POLICY "deny_all_password_reset_otps_delete" ON password_reset_otps
  FOR DELETE TO anon, authenticated USING (false);

CREATE INDEX IF NOT EXISTS idx_password_reset_otps_phone_expires
  ON password_reset_otps (phone, expires_at DESC);