/*
# Make likes table user_id-compatible

1. Changes to existing table
- `likes.user_identifier` changed from NOT NULL to nullable (was blocking
  the new user_id-based like system from working).
- Adds a unique constraint on (video_id, user_id) to prevent duplicate likes
  per authenticated user.

2. Security
- No policy changes. Existing RLS remains in place.

3. Notes
- Old likes with user_identifier but no user_id still exist; they are not
  affected. New likes use user_id.
*/

ALTER TABLE likes ALTER COLUMN user_identifier DROP NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'likes_video_user_unique'
  ) THEN
    ALTER TABLE likes ADD CONSTRAINT likes_video_user_unique UNIQUE (video_id, user_id);
  END IF;
END $$;
