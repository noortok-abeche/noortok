/*
# Add user identity to videos, avatar to profiles, create follows table

1. Changes to existing tables
   - `videos`: Add `user_id` column (uuid, nullable, defaults to auth.uid()).
     Existing rows get NULL (shared/demo content). New uploads will be owned by the uploader.
   - `noortok_users`: Add `avatar_url` column (text, nullable) for profile pictures.
   - `videos`: Add index on `user_id` for profile queries.

2. New Tables
   - `follows`: Tracks follower/following relationships between users.
     - `follower_id` (uuid): the user who follows
     - `following_id` (uuid): the user being followed
     - Unique constraint prevents duplicate follows.

3. Security
   - `videos` existing anon policies remain (feed is public). Add authenticated policies so
     logged-in users can see their own pending videos on their profile.
   - `follows`: authenticated users can read all follows (to show counts),
     insert/delete only their own follows.

4. Notes
   - `user_id` on videos is nullable so existing demo rows without an owner are not lost.
   - New uploads set user_id via DEFAULT auth.uid().
*/

-- Add user_id to videos
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'videos' AND column_name = 'user_id') THEN
    ALTER TABLE videos ADD COLUMN user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid();
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_videos_user ON videos(user_id, created_at DESC);

-- Add avatar_url to noortok_users
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'noortok_users' AND column_name = 'avatar_url') THEN
    ALTER TABLE noortok_users ADD COLUMN avatar_url text;
  END IF;
END $$;

-- Create follows table
CREATE TABLE IF NOT EXISTS follows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  follower_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  following_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(follower_id, following_id)
);

ALTER TABLE follows ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "auth_select_follows" ON follows;
CREATE POLICY "auth_select_follows" ON follows FOR SELECT
  TO authenticated USING (true);

DROP POLICY IF EXISTS "auth_insert_follows" ON follows;
CREATE POLICY "auth_insert_follows" ON follows FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = follower_id);

DROP POLICY IF EXISTS "auth_delete_follows" ON follows;
CREATE POLICY "auth_delete_follows" ON follows FOR DELETE
  TO authenticated USING (auth.uid() = follower_id);

-- Add SELECT policy for authenticated users to see their own videos (including pending)
DROP POLICY IF EXISTS "auth_select_own_videos" ON videos;
CREATE POLICY "auth_select_own_videos" ON videos FOR SELECT
  TO authenticated USING (auth.uid() = user_id);
