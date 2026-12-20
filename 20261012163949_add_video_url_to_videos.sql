/*
# Add video_url column to videos table

1. Changes to existing tables
   - `videos`: Add `video_url` column (text, nullable).
     When a user records a video via the camera, the actual video file URL is stored here.
     The existing `image_url` column continues to hold a poster/thumbnail image.
     For photo uploads, `video_url` stays NULL and `image_url` holds the photo.
   - `videos`: Add `poster_url` column (text, nullable).
     Stores a generated thumbnail/poster image URL for video content.
     Falls back to `image_url` when NULL.

2. Security
   - No RLS changes needed — existing policies already cover SELECT/INSERT/UPDATE/DELETE.

3. Notes
   - Both columns are nullable so existing seed/demo rows are not affected.
   - The frontend will use `video_url` to determine whether to render a <video> or <img> element.
*/

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'videos' AND column_name = 'video_url') THEN
    ALTER TABLE videos ADD COLUMN video_url text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'videos' AND column_name = 'poster_url') THEN
    ALTER TABLE videos ADD COLUMN poster_url text;
  END IF;
END $$;
