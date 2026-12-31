/*
# Add likes_count to comments table

1. Changes
- Adds `likes_count` column (integer, default 0) to `comments` table.
- This enables per-comment like counts, matching TikTok's comment UI.

2. Notes
- Column is nullable-safe with default 0 so existing comments show 0 likes.
- No RLS changes needed -- existing policies still apply.
*/

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'comments' AND column_name = 'likes_count'
  ) THEN
    ALTER TABLE comments ADD COLUMN likes_count integer NOT NULL DEFAULT 0;
  END IF;
END $$;