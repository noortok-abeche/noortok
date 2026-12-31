/*
# Secure the `videos` storage bucket

1. Problem
- Old policies let anyone (even without an account) upload, overwrite, delete and list every file in the bucket.

2. New rules (storage.objects, bucket `videos`)
- INSERT: only signed-in users. Storage records the uploader in `owner_id` automatically from the session.
- UPDATE / DELETE: only the user who uploaded the file (`owner_id = auth.uid()`).
- SELECT (listing through the API): only your own files. Public file links keep working because the bucket is public,
  so every existing video, avatar, story and image stays viewable.

3. Notes
- No files are moved or deleted. Existing URLs are unchanged.
*/

DROP POLICY IF EXISTS "anon_delete_videos_bucket" ON storage.objects;
DROP POLICY IF EXISTS "anon_update_videos_bucket" ON storage.objects;
DROP POLICY IF EXISTS "anon_upload_videos_bucket" ON storage.objects;
DROP POLICY IF EXISTS "public_read_videos_bucket" ON storage.objects;

DROP POLICY IF EXISTS "videos_insert_authenticated" ON storage.objects;
CREATE POLICY "videos_insert_authenticated" ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'videos' AND auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "videos_select_own" ON storage.objects;
CREATE POLICY "videos_select_own" ON storage.objects FOR SELECT
  TO authenticated
  USING (bucket_id = 'videos' AND owner_id = auth.uid()::text);

DROP POLICY IF EXISTS "videos_update_own" ON storage.objects;
CREATE POLICY "videos_update_own" ON storage.objects FOR UPDATE
  TO authenticated
  USING (bucket_id = 'videos' AND owner_id = auth.uid()::text)
  WITH CHECK (bucket_id = 'videos' AND owner_id = auth.uid()::text);

DROP POLICY IF EXISTS "videos_delete_own" ON storage.objects;
CREATE POLICY "videos_delete_own" ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'videos' AND owner_id = auth.uid()::text);

UPDATE storage.buckets
SET file_size_limit = 524288000,
    allowed_mime_types = ARRAY['video/*','image/*','audio/*']
WHERE id = 'videos';
