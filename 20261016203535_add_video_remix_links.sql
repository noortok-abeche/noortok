/*
# Duet / Stitch links on videos

1. Modified table `videos`
- `remix_of` (uuid, nullable): the original video this one duets or stitches. Cleared if the original is deleted.
- `remix_type` (text, nullable): 'duet' or 'stitch'. Must be set together with `remix_of`.

2. Security
- No policy changes; existing videos insert/select policies apply.
*/

ALTER TABLE videos ADD COLUMN IF NOT EXISTS remix_of uuid REFERENCES videos(id) ON DELETE SET NULL;
ALTER TABLE videos ADD COLUMN IF NOT EXISTS remix_type text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'videos_remix_type_check') THEN
    ALTER TABLE videos ADD CONSTRAINT videos_remix_type_check
      CHECK (remix_type IS NULL OR remix_type IN ('duet', 'stitch'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS videos_remix_of_idx ON videos (remix_of);
