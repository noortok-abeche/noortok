/*
# Add saves_count to videos table

1. Changes
- Adds `saves_count` column (integer, default 0) to `videos` table.
- Enables the bookmark/save feature on videos, matching TikTok's save button.

2. Notes
- Column defaults to 0 so existing videos show 0 saves.
- No RLS changes needed -- existing policies still apply.
*/

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'videos' AND column_name = 'saves_count'
  ) THEN
    ALTER TABLE videos ADD COLUMN saves_count integer NOT NULL DEFAULT 0;
  END IF;
END $$;