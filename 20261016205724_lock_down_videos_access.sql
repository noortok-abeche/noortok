/*
# Lock down the videos table

Previously anyone (including signed-out visitors) could insert, edit, or delete any video.

1. Policies on `videos` (replacing the open anon_* policies)
- SELECT: everyone sees approved videos; owners also see their own pending/hidden ones; admins see all.
- INSERT: signed-in users only, as themselves, with status 'pending' (admins may set any status)
  and all counters starting at zero.
- UPDATE: admins only (moderation). Owners change `allow_remix` via `set_video_allow_remix`;
  counters change only through the existing server functions.
- DELETE: the owner or an admin.

2. New table `video_saves` (user_id, video_id)
- Tracks who saved what so `toggle_video_save` truly toggles instead of only ever incrementing.
- RLS: users can read their own saves; writes happen only through `toggle_video_save`.

3. Function changes
- `toggle_video_save`: real toggle per user, recounts `saves_count`; signed-in users only.
*/

DROP POLICY IF EXISTS "anon_delete_videos" ON videos;
DROP POLICY IF EXISTS "anon_insert_videos" ON videos;
DROP POLICY IF EXISTS "anon_update_videos" ON videos;
DROP POLICY IF EXISTS "anon_select_videos" ON videos;
DROP POLICY IF EXISTS "auth_select_own_videos" ON videos;

ALTER TABLE videos ENABLE ROW LEVEL SECURITY;

CREATE POLICY "videos_select_visible" ON videos FOR SELECT TO anon, authenticated
  USING (status = 'approved' OR (auth.uid() IS NOT NULL AND user_id = auth.uid()) OR is_admin());

CREATE POLICY "videos_insert_own_pending" ON videos FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND (status = 'pending' OR is_admin())
    AND likes_count = 0 AND comments_count = 0 AND views_count = 0 AND reports_count = 0
    AND COALESCE(saves_count, 0) = 0
  );

CREATE POLICY "videos_update_admin" ON videos FOR UPDATE TO authenticated
  USING (is_admin()) WITH CHECK (is_admin());

CREATE POLICY "videos_delete_own_or_admin" ON videos FOR DELETE TO authenticated
  USING (user_id = auth.uid() OR is_admin());

CREATE TABLE IF NOT EXISTS video_saves (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  video_id uuid NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, video_id)
);
CREATE INDEX IF NOT EXISTS video_saves_video_idx ON video_saves (video_id);

ALTER TABLE video_saves ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "video_saves_select_own" ON video_saves;
CREATE POLICY "video_saves_select_own" ON video_saves FOR SELECT TO authenticated
  USING (user_id = auth.uid());

REVOKE INSERT, UPDATE, DELETE ON video_saves FROM anon, authenticated;

CREATE OR REPLACE FUNCTION toggle_video_save(p_video_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_saved boolean;
  v_count integer;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Authentication required');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM videos WHERE id = p_video_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not found');
  END IF;

  DELETE FROM video_saves WHERE user_id = v_uid AND video_id = p_video_id;
  IF FOUND THEN
    v_saved := false;
  ELSE
    INSERT INTO video_saves (user_id, video_id) VALUES (v_uid, p_video_id) ON CONFLICT DO NOTHING;
    v_saved := true;
  END IF;

  UPDATE videos
     SET saves_count = (SELECT count(*) FROM video_saves WHERE video_id = p_video_id)
   WHERE id = p_video_id
   RETURNING saves_count INTO v_count;

  RETURN jsonb_build_object('success', true, 'saved', v_saved, 'saves_count', v_count);
END;
$$;
REVOKE EXECUTE ON FUNCTION toggle_video_save(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION toggle_video_save(uuid) TO authenticated;
