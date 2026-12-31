/*
# Private top-up receipts

1. Storage
- New private bucket `receipts` (not public, images only, 10MB max).
- Files live under `<user_id>/<file>`.
- Policies on storage.objects for this bucket:
  - INSERT: authenticated users may upload only into their own folder (and not when banned).
  - SELECT: the folder owner or an admin.
  - DELETE: the folder owner or an admin.
  - No UPDATE policy (files cannot be overwritten).

2. Modified tables
- `topup_requests`: CHECK constraint (NOT VALID, applies to new rows) so `receipt_url`
  can only be a storage path inside the requester's own folder. This prevents someone
  from storing a link pointing to another user's file or to a malicious address.

3. Notes
- Receipts are now viewed with short-lived signed links instead of permanent public links.
*/

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('receipts', 'receipts', false, 10485760, ARRAY['image/jpeg','image/png','image/webp','image/heic','image/heif'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "receipts_insert_own" ON storage.objects;
CREATE POLICY "receipts_insert_own" ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'receipts'
  AND (storage.foldername(name))[1] = auth.uid()::text
  AND NOT public.is_banned_user()
);

DROP POLICY IF EXISTS "receipts_select_owner_or_admin" ON storage.objects;
CREATE POLICY "receipts_select_owner_or_admin" ON storage.objects FOR SELECT
TO authenticated
USING (
  bucket_id = 'receipts'
  AND ((storage.foldername(name))[1] = auth.uid()::text OR public.is_admin())
);

DROP POLICY IF EXISTS "receipts_delete_owner_or_admin" ON storage.objects;
CREATE POLICY "receipts_delete_owner_or_admin" ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'receipts'
  AND ((storage.foldername(name))[1] = auth.uid()::text OR public.is_admin())
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'topup_requests_receipt_path_chk') THEN
    ALTER TABLE public.topup_requests
      ADD CONSTRAINT topup_requests_receipt_path_chk
      CHECK (receipt_url IS NULL OR receipt_url ~ ('^' || user_id::text || '/[0-9]+\.[A-Za-z0-9]{1,5}$'))
      NOT VALID;
  END IF;
END $$;
