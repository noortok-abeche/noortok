/*
# Add user_id to comments table + RLS for comments

1. Changes
- Adds `user_id` column (nullable uuid, references auth.users) to `comments` table.
- Enables RLS on `comments` table.
- SELECT policy: anyone (anon + authenticated) can read comments (public).
- INSERT policy: authenticated users can insert their own comments.
- DELETE policy: users can delete their own comments.

2. Notes
- `user_id` is nullable so existing comments are not lost.
- New comments will include `user_id` from the authenticated session.
- The `author` text column is kept for backward compatibility (display name).
*/

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'comments' AND column_name = 'user_id'
  ) THEN
    ALTER TABLE comments ADD COLUMN user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;
  END IF;
END $$;

ALTER TABLE comments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_comments" ON comments;
CREATE POLICY "anon_select_comments" ON comments FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "auth_insert_comments" ON comments;
CREATE POLICY "auth_insert_comments" ON comments FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "auth_delete_comments" ON comments;
CREATE POLICY "auth_delete_comments" ON comments FOR DELETE
  TO authenticated USING (auth.uid() = user_id);