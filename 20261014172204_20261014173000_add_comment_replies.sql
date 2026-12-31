/*
# Add comment replies support

1. Changes to existing table
- `comments.parent_id` (uuid, nullable) — references another comment
  for threaded replies. NULL means top-level comment.

2. Index
- Index on parent_id for efficient reply lookups.

3. Security
- No RLS policy changes. Existing policies apply.
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'comments' AND column_name = 'parent_id'
  ) THEN
    ALTER TABLE comments ADD COLUMN parent_id uuid REFERENCES comments(id) ON DELETE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_comments_parent ON comments(parent_id);
