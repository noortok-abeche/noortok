/*
# Create storage bucket for video uploads

1. Storage
   - Creates a public storage bucket `videos` for user-uploaded video thumbnails and files.
   - Allows public read access to uploaded files (so the feed can display them).
   - Allows anon + authenticated to upload files.

2. Notes
   - The bucket is public so feed images load without signed URLs.
   - Files are stored under `videos/` prefix.
*/

INSERT INTO storage.buckets (id, name, public)
VALUES ('videos', 'videos', true)
ON CONFLICT (id) DO NOTHING;

-- Allow public read access to the videos bucket
DROP POLICY IF EXISTS "public_read_videos_bucket" ON storage.objects;
CREATE POLICY "public_read_videos_bucket" ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (bucket_id = 'videos');

-- Allow anon + authenticated to upload to the videos bucket
DROP POLICY IF EXISTS "anon_upload_videos_bucket" ON storage.objects;
CREATE POLICY "anon_upload_videos_bucket" ON storage.objects
  FOR INSERT TO anon, authenticated
  WITH CHECK (bucket_id = 'videos');

-- Allow anon + authenticated to update their uploads
DROP POLICY IF EXISTS "anon_update_videos_bucket" ON storage.objects;
CREATE POLICY "anon_update_videos_bucket" ON storage.objects
  FOR UPDATE TO anon, authenticated
  USING (bucket_id = 'videos') WITH CHECK (bucket_id = 'videos');

-- Allow anon + authenticated to delete their uploads
DROP POLICY IF EXISTS "anon_delete_videos_bucket" ON storage.objects;
CREATE POLICY "anon_delete_videos_bucket" ON storage.objects
  FOR DELETE TO anon, authenticated
  USING (bucket_id = 'videos');
