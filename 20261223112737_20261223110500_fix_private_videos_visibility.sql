/*
# Fix private-account video visibility policy (replacement)

1. Why a replacement
- The previous migration's extra OR branch was dead logic: `(status = 'approved')`
  already made every approved video visible, so private accounts were not actually
  private. This migration rewrites the policy correctly.
2. Modified Policies
- `videos_select_visible` on `videos`:
    - Owner always sees their own videos; admins see everything (unchanged).
    - APPROVED videos are visible only if the creator's account is NOT private, or the
      viewer is an accepted follower (a `follows` row from the creator to the viewer).
    - Anonymous visitors can never see private creators' videos (no session = no follow).
- The privacy lookup reads `public_profiles` (a view running with owner rights) instead
  of `noortok_users` directly, because RLS on `noortok_users` would otherwise filter the
  subquery to the caller's own row and hide every private creator's video from everyone.
3. Important Notes
- Idempotent: DROP POLICY IF EXISTS before CREATE POLICY.
- `blocked_users` enforcement inside recommendations is handled separately.
*/

DROP POLICY IF EXISTS "videos_select_visible" ON public.videos;

CREATE POLICY "videos_select_visible" ON public.videos
FOR SELECT
TO anon, authenticated
USING (
  ((auth.uid() IS NOT NULL) AND (user_id = auth.uid()))
  OR is_admin()
  OR (
    (status = 'approved')
    AND (
      NOT EXISTS (
        SELECT 1 FROM public.public_profiles pp
        WHERE pp.user_id = videos.user_id AND pp.is_private = true
      )
      OR EXISTS (
        SELECT 1 FROM public.follows f
        WHERE f.follower_id = videos.user_id AND f.following_id = auth.uid()
      )
    )
  )
);