/*
# Ensure the follows relationship table is available and secure

1. Purpose
- Preserve one durable relationship for every follower/following pair.
- Support following, unfollowing, follower lists, following lists, and mutual Friends labels.

2. Existing Table
- `follows` is retained if it already exists.
- `id` identifies the relationship row.
- `follower_id` identifies the authenticated user who follows.
- `following_id` identifies the account being followed.
- `created_at` records when the relationship was created.
- A unique follower/following pair prevents duplicate relationships.

3. Security
- Row level security remains enabled.
- Authenticated users may read relationships so the app can determine followers and mutual Friends.
- Authenticated users may only create, change, or remove relationships where they are the follower.
- Anonymous users cannot access the relationship table.

4. Important Notes
- This migration is idempotent and does not delete or recreate existing rows.
- Mutual Friends status is derived when both directional rows exist: A follows B and B follows A.
*/

CREATE TABLE IF NOT EXISTS follows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  follower_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  following_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (follower_id, following_id)
);

ALTER TABLE follows ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_follows_follower_id ON follows (follower_id);
CREATE INDEX IF NOT EXISTS idx_follows_following_id ON follows (following_id);

DROP POLICY IF EXISTS "auth_select_follows" ON follows;
CREATE POLICY "auth_select_follows" ON follows FOR SELECT
  TO authenticated USING (true);

DROP POLICY IF EXISTS "auth_insert_follows" ON follows;
CREATE POLICY "auth_insert_follows" ON follows FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = follower_id AND follower_id <> following_id);

DROP POLICY IF EXISTS "auth_update_follows" ON follows;
CREATE POLICY "auth_update_follows" ON follows FOR UPDATE
  TO authenticated USING (auth.uid() = follower_id)
  WITH CHECK (auth.uid() = follower_id AND follower_id <> following_id);

DROP POLICY IF EXISTS "auth_delete_follows" ON follows;
CREATE POLICY "auth_delete_follows" ON follows FOR DELETE
  TO authenticated USING (auth.uid() = follower_id);
