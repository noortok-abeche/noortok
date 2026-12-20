/*
# Create noortok_users table — fresh NoorTok user database

## What this migration does
1. Creates a brand new `noortok_users` table for NoorTok, completely separate
   from the old `profiles` table. This ensures NoorTok has its own user registry
   independent of any previous application (CPAminer or otherwise).
2. Clears all old content data (videos, comments, likes, reports) so NoorTok
   starts with a clean slate — no legacy content from the old app.
3. Enables RLS with owner-scoped policies (authenticated users access only
   their own row).

## New Tables
- `noortok_users`
  - `id` (uuid, primary key)
  - `user_id` (uuid, references auth.users, unique — links to Supabase auth)
  - `phone` (text — the user's phone number)
  - `display_name` (text — user's display name)
  - `is_admin` (boolean, default false)
  - `created_at` (timestamptz, default now())

## Data Cleanup
- Deletes all rows from `videos`, `comments`, `likes`, `reports` tables.

## Security
- RLS enabled on `noortok_users`.
- Owner-scoped CRUD policies using auth.uid() = user_id.

## Important Notes
1. user_id defaults to auth.uid() for seamless inserts.
2. This table replaces the old `profiles` table for NoorTok.
3. Old content cleared for a fresh start.
*/

CREATE TABLE IF NOT EXISTS noortok_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  phone text DEFAULT '',
  display_name text NOT NULL DEFAULT 'مستخدم',
  is_admin boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE noortok_users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_noortok_user" ON noortok_users;
CREATE POLICY "select_own_noortok_user"
ON noortok_users FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "insert_own_noortok_user" ON noortok_users;
CREATE POLICY "insert_own_noortok_user"
ON noortok_users FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "update_own_noortok_user" ON noortok_users;
CREATE POLICY "update_own_noortok_user"
ON noortok_users FOR UPDATE
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "delete_own_noortok_user" ON noortok_users;
CREATE POLICY "delete_own_noortok_user"
ON noortok_users FOR DELETE
TO authenticated
USING (auth.uid() = user_id);

DELETE FROM comments;
DELETE FROM likes;
DELETE FROM reports;
DELETE FROM videos;
