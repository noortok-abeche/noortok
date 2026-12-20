/*
# Auto-publish videos + moderation & ban system

## Summary
Videos now go live immediately. Safety is enforced by the database:
caption keyword screening, automatic hiding after repeated reports,
and an admin-only ban that stops a user from publishing anything.

## 1. Modified tables
- `profiles`: new `is_banned` (bool, default false), `banned_at`, `ban_reason`.
  Users cannot write these (or `is_admin`) — only admin functions can.
- `videos`: new `moderation_note` (why the system/admin hid it), `moderated_at`.
- `reports`: new `reporter_id` (defaults to the signed-in user); one report per user per video.

## 2. New tables
- `moderation_terms` (`term` text PK): blocked words for captions. Admin-only access.

## 3. Behaviour
1. Video INSERT may use status 'approved' (auto-publish). Banned users cannot insert.
2. Trigger `screen_new_video`: if the caption contains a blocked term the video is
   saved as 'hidden' with moderation_note = 'auto_flagged_caption' for admin review.
3. `report_video(video, reason)`: signed-in users report once per video; at 3 distinct
   reports the video is auto-hidden ('auto_hidden_reports').
4. Admin functions: `admin_remove_video`, `admin_ban_user`, `admin_unban_user`.
5. Banned users are blocked from inserting comments, stories, live rooms and messages.

## 4. Security fixes
1. Users could no longer self-grant admin at row creation: INSERT on `profiles` and
   `noortok_users` is narrowed to non-privileged columns; anon write grants removed.
2. `reports` was fully public (anyone could read/delete). Now admin-only read/update/delete;
   inserts only through `report_video`.
3. `comments` allowed anyone to delete any comment and anonymous inserts. Now only the
   author or an admin can delete; inserts require sign-in.
4. `increment_report_count` is no longer callable from the app (could inflate counts).
*/

-- ---------- profiles: ban columns + privilege lockdown ----------
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS is_banned boolean NOT NULL DEFAULT false;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS banned_at timestamptz;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS ban_reason text;

REVOKE INSERT, UPDATE ON profiles FROM anon;
REVOKE INSERT, UPDATE ON profiles FROM authenticated;
GRANT INSERT (user_id, phone, display_name) ON profiles TO authenticated;
GRANT UPDATE (phone, display_name) ON profiles TO authenticated;

REVOKE INSERT, UPDATE ON noortok_users FROM anon;
REVOKE INSERT, UPDATE ON noortok_users FROM authenticated;
GRANT INSERT (user_id, phone, display_name, avatar_url, bio) ON noortok_users TO authenticated;
GRANT UPDATE (phone, display_name, avatar_url, bio) ON noortok_users TO authenticated;

CREATE OR REPLACE FUNCTION is_banned_user()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT is_banned FROM profiles WHERE user_id = auth.uid()), false);
$$;
REVOKE EXECUTE ON FUNCTION is_banned_user() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION is_banned_user() TO authenticated;

-- ---------- videos: moderation columns ----------
ALTER TABLE videos ADD COLUMN IF NOT EXISTS moderation_note text;
ALTER TABLE videos ADD COLUMN IF NOT EXISTS moderated_at timestamptz;

-- ---------- blocked terms ----------
CREATE TABLE IF NOT EXISTS moderation_terms (
  term text PRIMARY KEY CHECK (term = lower(btrim(term)) AND length(term) BETWEEN 2 AND 40),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE moderation_terms ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "moderation_terms_select_admin" ON moderation_terms;
CREATE POLICY "moderation_terms_select_admin" ON moderation_terms FOR SELECT TO authenticated USING (is_admin());
DROP POLICY IF EXISTS "moderation_terms_insert_admin" ON moderation_terms;
CREATE POLICY "moderation_terms_insert_admin" ON moderation_terms FOR INSERT TO authenticated WITH CHECK (is_admin());
DROP POLICY IF EXISTS "moderation_terms_update_admin" ON moderation_terms;
CREATE POLICY "moderation_terms_update_admin" ON moderation_terms FOR UPDATE TO authenticated USING (is_admin()) WITH CHECK (is_admin());
DROP POLICY IF EXISTS "moderation_terms_delete_admin" ON moderation_terms;
CREATE POLICY "moderation_terms_delete_admin" ON moderation_terms FOR DELETE TO authenticated USING (is_admin());

INSERT INTO moderation_terms (term) VALUES
  ('porn'),('porno'),('pornhub'),('xxx'),('nsfw'),('nude'),('nudes'),('naked'),('sex'),('sexy'),
  ('onlyfans'),('xnxx'),('xvideos'),('hentai'),('boobs'),('fuck'),
  ('sexe'),('nue'),('nues'),('baise'),('salope'),
  ('سكس'),('اباحي'),('إباحي'),('اباحية'),('إباحية'),('عاري'),('عارية'),('عاريات'),
  ('نيك'),('شرموطة'),('قحبة'),('زب'),('كس')
ON CONFLICT (term) DO NOTHING;

CREATE OR REPLACE FUNCTION text_has_blocked_term(p_text text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM moderation_terms t
    WHERE (' ' || regexp_replace(lower(COALESCE(p_text, '')), '[[:space:][:punct:]#@_،؛؟]+', ' ', 'g') || ' ')
          LIKE ('% ' || t.term || ' %')
  );
$$;
REVOKE EXECUTE ON FUNCTION text_has_blocked_term(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION screen_new_video()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.moderation_note := NULL;
  NEW.moderated_at := NULL;
  IF text_has_blocked_term(NEW.title) THEN
    NEW.status := 'hidden';
    NEW.moderation_note := 'auto_flagged_caption';
    NEW.moderated_at := now();
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION screen_new_video() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS screen_new_video_trg ON videos;
CREATE TRIGGER screen_new_video_trg BEFORE INSERT ON videos
  FOR EACH ROW EXECUTE FUNCTION screen_new_video();

DROP POLICY IF EXISTS "videos_insert_own_pending" ON videos;
DROP POLICY IF EXISTS "videos_insert_own" ON videos;
CREATE POLICY "videos_insert_own" ON videos FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND NOT is_banned_user()
    AND (status IN ('approved', 'pending') OR is_admin())
    AND likes_count = 0 AND comments_count = 0 AND views_count = 0 AND reports_count = 0
    AND COALESCE(saves_count, 0) = 0
  );

-- ---------- block banned users from other content ----------
DROP POLICY IF EXISTS "block_banned_insert" ON comments;
CREATE POLICY "block_banned_insert" ON comments AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (NOT is_banned_user());
DROP POLICY IF EXISTS "block_banned_insert" ON stories;
CREATE POLICY "block_banned_insert" ON stories AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (NOT is_banned_user());
DROP POLICY IF EXISTS "block_banned_insert" ON live_rooms;
CREATE POLICY "block_banned_insert" ON live_rooms AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (NOT is_banned_user());
DROP POLICY IF EXISTS "block_banned_insert" ON messages;
CREATE POLICY "block_banned_insert" ON messages AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (NOT is_banned_user());

-- ---------- comments: close open delete / anonymous insert ----------
DROP POLICY IF EXISTS "anon_delete_comments" ON comments;
DROP POLICY IF EXISTS "anon_insert_comments" ON comments;
DROP POLICY IF EXISTS "auth_delete_comments" ON comments;
CREATE POLICY "auth_delete_comments" ON comments FOR DELETE TO authenticated
  USING (auth.uid() = user_id OR is_admin());

-- ---------- reports ----------
ALTER TABLE reports ADD COLUMN IF NOT EXISTS reporter_id uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS reports_video_reporter_key ON reports (video_id, reporter_id) WHERE reporter_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS reports_status_idx ON reports (status);

ALTER TABLE reports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "anon_delete_reports" ON reports;
DROP POLICY IF EXISTS "anon_insert_reports" ON reports;
DROP POLICY IF EXISTS "anon_select_reports" ON reports;
DROP POLICY IF EXISTS "reports_select_admin" ON reports;
CREATE POLICY "reports_select_admin" ON reports FOR SELECT TO authenticated USING (is_admin());
DROP POLICY IF EXISTS "reports_update_admin" ON reports;
CREATE POLICY "reports_update_admin" ON reports FOR UPDATE TO authenticated USING (is_admin()) WITH CHECK (is_admin());
DROP POLICY IF EXISTS "reports_delete_admin" ON reports;
CREATE POLICY "reports_delete_admin" ON reports FOR DELETE TO authenticated USING (is_admin());
REVOKE INSERT ON reports FROM anon, authenticated;

REVOKE EXECUTE ON FUNCTION increment_report_count(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION report_video(p_video_id uuid, p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_reason text := btrim(COALESCE(p_reason, ''));
  v_name text;
  v_inserted uuid;
  v_count integer;
  v_hidden boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'auth_required');
  END IF;
  IF length(v_reason) < 2 OR length(v_reason) > 500 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_reason');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM videos WHERE id = p_video_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;

  SELECT COALESCE(NULLIF(display_name, ''), 'مستخدم') INTO v_name FROM profiles WHERE user_id = v_uid;

  INSERT INTO reports (video_id, reporter, reporter_id, reason, status)
  VALUES (p_video_id, COALESCE(v_name, 'مستخدم'), v_uid, v_reason, 'pending')
  ON CONFLICT (video_id, reporter_id) WHERE reporter_id IS NOT NULL DO NOTHING
  RETURNING id INTO v_inserted;

  IF v_inserted IS NULL THEN
    RETURN jsonb_build_object('success', true, 'already_reported', true);
  END IF;

  SELECT count(DISTINCT reporter_id) INTO v_count FROM reports
   WHERE video_id = p_video_id AND status = 'pending' AND reporter_id IS NOT NULL;

  UPDATE videos SET reports_count = v_count WHERE id = p_video_id;

  IF v_count >= 3 THEN
    UPDATE videos SET status = 'hidden', moderation_note = 'auto_hidden_reports', moderated_at = now()
     WHERE id = p_video_id AND status = 'approved';
    v_hidden := FOUND;
  END IF;

  RETURN jsonb_build_object('success', true, 'auto_hidden', v_hidden);
END;
$$;
REVOKE EXECUTE ON FUNCTION report_video(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION report_video(uuid, text) TO authenticated;

-- ---------- admin actions ----------
CREATE OR REPLACE FUNCTION admin_ban_user(p_user_id uuid, p_reason text, p_hide_content boolean DEFAULT true)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_hidden integer := 0;
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Not authorized'; END IF;
  IF p_user_id IS NULL OR p_user_id = auth.uid() THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_target');
  END IF;
  IF EXISTS (SELECT 1 FROM profiles WHERE user_id = p_user_id AND is_admin) THEN
    RETURN jsonb_build_object('success', false, 'error', 'target_is_admin');
  END IF;

  UPDATE profiles
     SET is_banned = true, banned_at = now(), ban_reason = left(btrim(COALESCE(p_reason, '')), 300)
   WHERE user_id = p_user_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;

  IF p_hide_content THEN
    UPDATE videos SET status = 'hidden', moderation_note = 'owner_banned', moderated_at = now()
     WHERE user_id = p_user_id AND status <> 'hidden';
    GET DIAGNOSTICS v_hidden = ROW_COUNT;
    DELETE FROM stories WHERE user_id = p_user_id;
  END IF;

  UPDATE live_rooms SET status = 'ended', ended_at = now() WHERE host_user_id = p_user_id AND status = 'live';

  RETURN jsonb_build_object('success', true, 'hidden_videos', v_hidden);
END;
$$;
REVOKE EXECUTE ON FUNCTION admin_ban_user(uuid, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION admin_ban_user(uuid, text, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION admin_unban_user(p_user_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Not authorized'; END IF;
  UPDATE profiles SET is_banned = false, banned_at = NULL, ban_reason = NULL WHERE user_id = p_user_id;
  RETURN jsonb_build_object('success', FOUND);
END;
$$;
REVOKE EXECUTE ON FUNCTION admin_unban_user(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION admin_unban_user(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION admin_remove_video(p_video_id uuid, p_ban_owner boolean DEFAULT false, p_reason text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_owner uuid;
  v_banned boolean := false;
  v_ban jsonb;
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Not authorized'; END IF;

  DELETE FROM videos WHERE id = p_video_id RETURNING user_id INTO v_owner;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;

  IF p_ban_owner AND v_owner IS NOT NULL THEN
    v_ban := admin_ban_user(v_owner, COALESCE(p_reason, 'محتوى مخالف'), true);
    v_banned := COALESCE((v_ban->>'success')::boolean, false);
  END IF;

  RETURN jsonb_build_object('success', true, 'owner_banned', v_banned);
END;
$$;
REVOKE EXECUTE ON FUNCTION admin_remove_video(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION admin_remove_video(uuid, boolean, text) TO authenticated;
