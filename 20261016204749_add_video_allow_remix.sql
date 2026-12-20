/*
# Let creators block Duet / Stitch on their videos

1. Modified table `videos`
- `allow_remix` (boolean, default true): whether others may duet/stitch this video.

2. Enforcement (triggers, independent of table policies)
- BEFORE INSERT: a new video whose `remix_of` points at a video with `allow_remix = false` is rejected.
- BEFORE UPDATE: only the video's owner (or an admin) can change `allow_remix`.

3. Function
- `set_video_allow_remix(video_id, allow)`: owner-only toggle, authenticated users only.
*/

ALTER TABLE videos ADD COLUMN IF NOT EXISTS allow_remix boolean NOT NULL DEFAULT true;

CREATE OR REPLACE FUNCTION enforce_video_remix_rules()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.remix_of IS NOT NULL AND EXISTS (
      SELECT 1 FROM videos WHERE id = NEW.remix_of AND allow_remix = false
    ) THEN
      RAISE EXCEPTION 'remix_not_allowed';
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.allow_remix IS DISTINCT FROM OLD.allow_remix
       AND (auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM OLD.user_id)
       AND NOT is_admin() THEN
      RAISE EXCEPTION 'Not authorized';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION enforce_video_remix_rules() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS videos_enforce_remix_rules ON videos;
CREATE TRIGGER videos_enforce_remix_rules BEFORE INSERT OR UPDATE ON videos
  FOR EACH ROW EXECUTE FUNCTION enforce_video_remix_rules();

CREATE OR REPLACE FUNCTION set_video_allow_remix(p_video uuid, p_allow boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authorized'; END IF;
  UPDATE videos SET allow_remix = p_allow WHERE id = p_video AND user_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'Not authorized'; END IF;
  RETURN p_allow;
END;
$$;
REVOKE EXECUTE ON FUNCTION set_video_allow_remix(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION set_video_allow_remix(uuid, boolean) TO authenticated;
