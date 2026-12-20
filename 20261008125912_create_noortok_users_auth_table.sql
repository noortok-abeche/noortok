/*
# Create NoorTok authentication users table

## Purpose
Creates the public `users` table used by NoorTok to store the application-level
identity for each authenticated account. It is separate from any legacy profile
or CPAminer data and is linked only to Supabase Auth accounts.

## New table and columns
- `users`
  - `id` (uuid, primary key, references auth.users)
  - `phone` (text, nullable — normalized NoorTok phone number)
  - `email` (text, nullable — account email or OAuth email)
  - `username` (text, nullable — NoorTok display username)
  - `created_at` (timestamptz, defaults to now())

## Security
- Enables row-level security on `users`.
- Authenticated users can select, insert, update, and delete only their own row.
- Anonymous users cannot access this table.

## Important notes
1. The `id` value is the authenticated Supabase user ID, preventing duplicate
   application identities for one login account.
2. The frontend writes the phone number `+235...` during phone registration.
3. OAuth sign-ins write the provider email and username after Supabase returns
   an authenticated session.
*/

CREATE TABLE IF NOT EXISTS public.users (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  phone text,
  email text,
  username text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "users_select_own" ON public.users;
CREATE POLICY "users_select_own"
ON public.users FOR SELECT
TO authenticated
USING (auth.uid() = id);

DROP POLICY IF EXISTS "users_insert_own" ON public.users;
CREATE POLICY "users_insert_own"
ON public.users FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "users_update_own" ON public.users;
CREATE POLICY "users_update_own"
ON public.users FOR UPDATE
TO authenticated
USING (auth.uid() = id)
WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "users_delete_own" ON public.users;
CREATE POLICY "users_delete_own"
ON public.users FOR DELETE
TO authenticated
USING (auth.uid() = id);
