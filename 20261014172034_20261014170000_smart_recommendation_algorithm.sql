/*
# Smart recommendation algorithm for video feed

1. New Function
- `get_recommended_videos(p_user_id uuid, p_limit int default 20)`
  SECURITY DEFINER function that returns approved videos ordered by a
  recommendation score instead of just created_at.

2. Scoring formula
  score = (likes_count * 3) + (comments_count * 2) + (views_count * 0.1)
         + (saves_count * 5)
         + recency_bonus

  recency_bonus = 1000 / (1 + hours_since_upload)
  → A video uploaded 1 hour ago gets ~1000 bonus, 24h ago ~41, 7d ago ~6.

  If the user is logged in:
  - Videos from creators they follow get a 5000 bonus (prioritize followed content)
  - Videos in categories the user has liked before get a 2000 bonus

3. Returns
  Set of videos with all columns, ordered by score DESC.

4. Security
  SECURITY DEFINER so it can read likes and follows without RLS interference.
  EXECUTE granted to anon and authenticated (public feed for guests too).
*/

CREATE OR REPLACE FUNCTION get_recommended_videos(
  p_user_id uuid DEFAULT NULL,
  p_limit integer DEFAULT 20
)
RETURNS SETOF videos
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_has_session boolean := p_user_id IS NOT NULL;
BEGIN
  RETURN QUERY
  SELECT v.*
  FROM videos v
  WHERE v.status = 'approved'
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

GRANT EXECUTE ON FUNCTION get_recommended_videos(uuid, integer) TO anon, authenticated;
