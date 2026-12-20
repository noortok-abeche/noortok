/*
# Sound library

1. New table `sounds`
- id, user_id (defaults to the signed-in user), title (1-80 chars), audio_url,
  source_video_id (set when the sound is the original audio of a video; unique), uses_count, created_at.

2. Modified table `videos`
- New nullable column `sound_id` linking a video to the sound it uses.

3. Security
- RLS on `sounds`: everyone (including guests) can browse; signed-in users can add their own uploaded sounds
  (only title + audio_url are client-writable); owners can delete their own; no client UPDATE.
- `get_or_create_video_sound(video_id)` (SECURITY DEFINER) creates the "original sound" of an approved video,
  reading the audio URL from the video itself so it cannot be forged. Authenticated only.
- Trigger keeps `uses_count` in sync when a video with a sound is inserted.
*/

CREATE TABLE IF NOT EXISTS sounds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 80),
  audio_url text NOT NULL,
  source_video_id uuid UNIQUE REFERENCES videos(id) ON DELETE CASCADE,
  uses_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sounds_uses_idx ON sounds (uses_count DESC, created_at DESC);

ALTER TABLE sounds ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "sounds_select_all" ON sounds;
CREATE POLICY "sounds_select_all" ON sounds FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "sounds_insert_own" ON sounds;
CREATE POLICY "sounds_insert_own" ON sounds FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND source_video_id IS NULL);

DROP POLICY IF EXISTS "sounds_delete_own" ON sounds;
CREATE POLICY "sounds_delete_own" ON sounds FOR DELETE TO authenticated USING (user_id = auth.uid());

REVOKE INSERT, UPDATE ON sounds FROM anon, authenticated;
GRANT INSERT (title, audio_url) ON sounds TO authenticated;

ALTER TABLE videos ADD COLUMN IF NOT EXISTS sound_id uuid REFERENCES sounds(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS videos_sound_id_idx ON videos (sound_id);

CREATE OR REPLACE FUNCTION bump_sound_uses()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.sound_id IS NOT NULL THEN
    UPDATE sounds SET uses_count = uses_count + 1 WHERE id = NEW.sound_id;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION bump_sound_uses() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS videos_bump_sound_uses ON videos;
CREATE TRIGGER videos_bump_sound_uses AFTER INSERT ON videos
  FOR EACH ROW EXECUTE FUNCTION bump_sound_uses();

CREATE OR REPLACE FUNCTION get_or_create_video_sound(p_video uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_sound uuid;
  v_url text;
  v_creator text;
  v_owner uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authorized'; END IF;

  SELECT id INTO v_sound FROM sounds WHERE source_video_id = p_video;
  IF v_sound IS NOT NULL THEN RETURN v_sound; END IF;

  SELECT video_url, creator, user_id INTO v_url, v_creator, v_owner
  FROM videos WHERE id = p_video AND status = 'approved' AND video_url IS NOT NULL;
  IF v_url IS NULL OR v_owner IS NULL THEN RAISE EXCEPTION 'Sound unavailable'; END IF;

  INSERT INTO sounds (user_id, title, audio_url, source_video_id)
  VALUES (v_owner, left('الصوت الأصلي - ' || coalesce(nullif(v_creator, ''), 'NoorTok'), 80), v_url, p_video)
  ON CONFLICT (source_video_id) DO NOTHING
  RETURNING id INTO v_sound;

  IF v_sound IS NULL THEN
    SELECT id INTO v_sound FROM sounds WHERE source_video_id = p_video;
  END IF;
  RETURN v_sound;
END;
$$;
REVOKE EXECUTE ON FUNCTION get_or_create_video_sound(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION get_or_create_video_sound(uuid) TO authenticated;
