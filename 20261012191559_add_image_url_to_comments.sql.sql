/*
# Add image_url to comments table

1. Changes
- Adds `image_url` column (nullable text) to `comments` table.
- Allows users to attach an image to their comment, like TikTok's comment image feature.

2. Notes
- Column is nullable so existing comments are not affected.
- Images are uploaded to the 'videos' storage bucket under a 'comment-images/' path.
- No RLS changes needed -- existing policies still apply.
*/

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'comments' AND column_name = 'image_url'
  ) THEN
    ALTER TABLE comments ADD COLUMN image_url text;
  END IF;
END $$;