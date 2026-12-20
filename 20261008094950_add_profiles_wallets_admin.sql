/*
# HalalTikTok — User profiles, wallets, and admin role

1. Overview
   Adds user profiles (phone-based), wallet balances, and an admin role system.
   Since we use Supabase email/password auth with phone number stored as a profile,
   the profiles table links to auth.users.

2. New Tables
   - `profiles`: Stores phone number, display name, and admin flag for each user.
     Linked to auth.users via user_id.
   - `wallets`: Stores FCFA balance for each user. One wallet per user.

3. Security
   - RLS enabled on both tables.
   - Profiles: users can read all profiles (public), but only update their own.
   - Wallets: users can only read their own wallet. Updates go through a SECURITY DEFINER
     function so users can't directly modify their balance.
   - Admin check: a SECURITY DEFINER function `is_admin()` checks the profiles table.

4. Functions
   - `is_admin()`: Returns true if the current user's profile has is_admin = true.
   - `add_wallet_funds(user_uuid, amount)`: SECURITY DEFINER function to add funds to a wallet.
     This is the only way wallet balances should change.

5. Notes
   - Wallet balance is in FCFA (West African CFA franc), stored as integer (no decimals).
   - Admin users see the admin dashboard button in the app.
*/

-- Profiles table
CREATE TABLE IF NOT EXISTS profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  phone text NOT NULL,
  display_name text NOT NULL DEFAULT 'مستخدم',
  is_admin boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Wallets table
CREATE TABLE IF NOT EXISTS wallets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  balance integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_profiles_user_id ON profiles(user_id);
CREATE INDEX IF NOT EXISTS idx_wallets_user_id ON wallets(user_id);

-- Enable RLS
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE wallets ENABLE ROW LEVEL SECURITY;

-- Profiles policies
DROP POLICY IF EXISTS "select_profiles" ON profiles;
CREATE POLICY "select_profiles" ON profiles FOR SELECT
  TO authenticated USING (true);

DROP POLICY IF EXISTS "insert_own_profile" ON profiles;
CREATE POLICY "insert_own_profile" ON profiles FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "update_own_profile" ON profiles;
CREATE POLICY "update_own_profile" ON profiles FOR UPDATE
  TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Wallets policies (read-only for users; balance changes via function)
DROP POLICY IF EXISTS "select_own_wallet" ON wallets;
CREATE POLICY "select_own_wallet" ON wallets FOR SELECT
  TO authenticated USING (auth.uid() = user_id);

-- is_admin function (SECURITY DEFINER so it can read profiles regardless of RLS context)
CREATE OR REPLACE FUNCTION is_admin()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT is_admin FROM profiles WHERE user_id = auth.uid()),
    false
  );
$$;

-- add_wallet_funds function (SECURITY DEFINER — only way to change balance)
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
END;
$$;

-- Grant execute on functions
GRANT EXECUTE ON FUNCTION is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION add_wallet_funds(uuid, integer) TO authenticated;

-- Auto-create profile + wallet on signup via trigger
CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO profiles (user_id, phone, display_name)
  VALUES (NEW.id, NEW.raw_user_meta_data->>'phone', COALESCE(NEW.raw_user_meta_data->>'display_name', 'مستخدم'));
  INSERT INTO wallets (user_id, balance) VALUES (NEW.id, 0);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION handle_new_user();
