/*
# Comment and story privacy settings (Instagram-style)

1. Modified Tables
- `noortok_users` — two new columns (appended at the end, idempotent):
  - `comment_permission text NOT NULL DEFAULT 'everyone'` — who can comment on this
    user's videos: 'everyone' or 'followers'.
  - `story_visibility text NOT NULL DEFAULT 'everyone'` — who can see this user's
    stories: 'everyone' or 'followers'.
2. Modified Views
- `public_profiles` — re-created with the same columns as before, the two new settings
  appended LAST (column names/order of existing columns must not change).
3. Modified Policies
- `auth_insert_comments` on `comments` — now also enforces the VIDEO OWNER's
  comment_permission: commenting is allowed if the owner allows everyone, or the
  commenter follows the owner, or the commenter IS the owner, or is admin.
- `select_active_stories` on `stories` — now enforces the STORY OWNER's
  story_visibility: active stories are visible if the owner allows everyone, or the
  viewer follows the owner, or the viewer IS the owner. Own stories and admin bypass.
4. Security Notes
- Both checks live in RLS policies, so they hold for any Data API caller.
- The settings lookup reads `public_profiles` (owner-rights view) because RLS on
  `noortok_users` would otherwise hide other users' rows from the subqueries.
5. Important Notes
- Column-level grants: authenticated can UPDATE only these two new columns on
  noortok_users (the previous column grant list is extended, not widened beyond user
  preferences).
- Idempotent: ADD COLUMN IF NOT EXISTS, DROP POLICY IF EXISTS before CREATE POLICY.
*/

ALTER TABLE public.noortok_users
  ADD COLUMN IF NOT EXISTS comment_permission text NOT NULL DEFAULT 'everyone';

ALTER TABLE public.noortok_users
  ADD COLUMN IF NOT EXISTS story_visibility text NOT NULL DEFAULT 'everyone';

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'noortok_users_comment_permission_check'
  ) THEN
    ALTER TABLE public.noortok_users
      ADD CONSTRAINT noortok_users_comment_permission_check
      CHECK (comment_permission IN ('everyone', 'followers'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'noortok_users_story_visibility_check'
  ) THEN
    ALTER TABLE public.noortok_users
      ADD CONSTRAINT noortok_users_story_visibility_check
      CHECK (story_visibility IN ('everyone', 'followers'));
  END IF;
END $$;

REVOKE UPDATE ON public.noortok_users FROM authenticated;
GRANT UPDATE (phone, display_name, avatar_url, bio, cover_url, comment_permission, story_visibility)
  ON public.noortok_users TO authenticated;

CREATE OR REPLACE VIEW public.public_profiles AS
  SELECT user_id, display_name, avatar_url, bio, created_at, cover_url, is_private,
         comment_permission, story_visibility
  FROM public.noortok_users;

GRANT SELECT ON public.public_profiles TO anon, authenticated;

DROP POLICY IF EXISTS "auth_insert_comments" ON public.comments;
CREATE POLICY "auth_insert_comments" ON public.comments
FOR INSERT TO authenticated
WITH CHECK (
  auth.uid() = user_id
  AND (
    NOT EXISTS (
      SELECT 1 FROM public.videos v
      JOIN public.public_profiles pp ON pp.user_id = v.user_id
      WHERE v.id = comments.video_id AND pp.comment_permission = 'followers'
    )
    OR EXISTS (
      SELECT 1 FROM public.follows f
      JOIN public.videos v2 ON v2.user_id = f.following_id
      WHERE v2.id = comments.video_id AND f.follower_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.videos v3 WHERE v3.id = comments.video_id AND v3.user_id = auth.uid()
    )
    OR is_admin()
  )
);

DROP POLICY IF EXISTS "select_active_stories" ON public.stories;
CREATE POLICY "select_active_stories" ON public.stories
FOR SELECT TO authenticated
USING (
  user_id = auth.uid()
  OR is_admin()
  OR (
    expires_at > now()
    AND (
      NOT EXISTS (
        SELECT 1 FROM public.public_profiles pp
        WHERE pp.user_id = stories.user_id AND pp.story_visibility = 'followers'
      )
      OR EXISTS (
        SELECT 1 FROM public.follows f
        WHERE f.follower_id = auth.uid() AND f.following_id = stories.user_id
      )
    )
  )
);