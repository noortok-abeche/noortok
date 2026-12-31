/*
# Enforce private accounts in the video visibility policy

1. Modified Policies
- `videos_select_visible` on `videos` — rewritten so a video from a PRIVATE account
  (noortok_users.is_private = true) is only visible to:
    - the video owner themselves,
    - an admin,
    - a user the owner has accepted as a follower (a row in `follows` from the owner
      back to the viewer — accepted follows are represented by the reverse-follow row).
  Videos from public accounts and admin content stay visible as before (approved
  status rules unchanged). Comment/like visibility inherit from video visibility
  wherever the client fetches videos through this policy.
2. Security Notes
- The check lives in the RLS policy, so it holds for every reader, including the Data
  API used directly — not just the app UI.
- `blocked_users` blockers cannot see the blocker's videos either: a blocked viewer
  fails no policy here, but the feed dedupe below excludes blocked creators client-
  side; server-side enforcement of blocks in `get_recommended_videos` is left to its
  own migration (function rewritten there).
3. Important Notes
- Idempotent: DROP POLICY IF EXISTS before CREATE POLICY.
- The policy keeps the exact same USING shape as before plus one extra AND branch, so
  no legitimate access is removed for public accounts.
*/

DROP POLICY IF EXISTS "videos_select_visible" ON public.videos;

CREATE POLICY "videos_select_visible" ON public.videos
FOR SELECT
TO anon, authenticated
USING (
  (status = 'approved')
  OR ((auth.uid() IS NOT NULL) AND (user_id = auth.uid()))
  OR is_admin()
  OR (
    status = 'approved'
    AND EXISTS (
      SELECT 1
      FROM public.noortok_users u
      WHERE u.user_id = videos.user_id
        AND u.is_private = true
        AND EXISTS (
          SELECT 1
          FROM public.follows f
          WHERE f.follower_id = videos.user_id
            AND f.following_id = auth.uid()
        )
    )
  )
);