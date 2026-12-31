/*
# Exclude blocked users from video recommendations (server-side)

1. Modified Functions
- `get_recommended_videos(p_user_id uuid DEFAULT NULL, p_limit integer DEFAULT 20)` —
  rewritten to also exclude videos whose creator is blocked BY the caller or has
  blocked the caller (`blocked_users` in either direction). Defaults and the
  SECURITY DEFINER / search_path settings are preserved exactly as before.
2. Security Notes
- The function is SECURITY DEFINER and keeps its existing EXECUTE grants (anon +
  authenticated). The signature is unchanged, so no grant or client change is needed.
3. Important Notes
- plpgsql_check validates the body at migration time.
- Uses DROP FUNCTION + CREATE FUNCTION because CREATE OR REPLACE cannot change
  parameter defaults on an existing function.
*/

DROP FUNCTION IF EXISTS public.get_recommended_videos(uuid, integer);

CREATE FUNCTION public.get_recommended_videos(p_user_id uuid DEFAULT NULL::uuid, p_limit integer DEFAULT 20)
RETURNS SETOF videos
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
v_has_session boolean := p_user_id IS NOT NULL;
BEGIN
RETURN QUERY
SELECT v.*
FROM videos v
WHERE v.status = 'approved'
  AND NOT EXISTS (
    SELECT 1 FROM blocked_users b
    WHERE (b.blocker_id = p_user_id AND b.blocked_id = v.user_id)
       OR (b.blocker_id = v.user_id AND b.blocked_id = p_user_id)
  )
ORDER BY
(
  (v.likes_count * 3)
  + (v.comments_count * 2)
  + (v.views_count * 0.1)
  + (COALESCE(v.saves_count, 0) * 5)
  + (1000.0 / GREATEST(1, EXTRACT(EPOCH FROM (now() - v.created_at)) / 3600))
  + CASE
      WHEN v_has_session AND EXISTS (
        SELECT 1 FROM follows f
        WHERE f.follower_id = p_user_id AND f.following_id = v.user_id
      ) THEN 5000
      ELSE 0
    END
  + CASE
      WHEN v_has_session AND EXISTS (
        SELECT 1 FROM likes l
        JOIN videos v2 ON v2.id = l.video_id
        WHERE l.user_id = p_user_id AND v2.category = v.category
      ) THEN 2000
      ELSE 0
    END
) DESC,
v.created_at DESC
LIMIT p_limit;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_recommended_videos(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_recommended_videos(uuid, integer) TO anon, authenticated;