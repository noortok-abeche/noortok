/*
# Stories (photos/videos that disappear after 24 hours)

1. New Tables
- `stories`
  - `id` uuid pk
  - `user_id` uuid default auth.uid() - author
  - `media_url` text - public URL of the uploaded photo/video
  - `media_type` text ('image' | 'video')
  - `caption` text (max 80) and `caption_color` (hex) - optional text overlay
  - `filter_id` text - one of the allowed color filters
  - `created_at`, `expires_at` (default now() + 24h)
- `story_views`
  - `story_id` fk -> stories, `viewer_id` default auth.uid(), `viewed_at`
  - primary key (story_id, viewer_id) so each person counts once

2. Security
- RLS on both.
- Signed-in users can see stories that have not expired; authors can always see their own.
- Users can only create/delete their own stories. No client updates.
- Views: a viewer can record only their own view; a viewer sees their own view rows and an author sees who viewed their stories.

3. Notes
1. expires_at cannot be pushed further than 24h after creation (check constraint).
*/

CREATE TABLE IF NOT EXISTS stories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  media_url text NOT NULL,
  media_type text NOT NULL CHECK (media_type IN ('image', 'video')),
  caption text CHECK (caption IS NULL OR char_length(caption) <= 80),
  caption_color text CHECK (caption_color IS NULL OR caption_color ~ '^#[0-9A-Fa-f]{6}$'),
  filter_id text NOT NULL DEFAULT 'none' CHECK (filter_id IN ('none','bright','warm','cool','bw','vintage','vivid')),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours'),
  CONSTRAINT stories_expiry_max CHECK (expires_at <= created_at + interval '24 hours')
);

CREATE INDEX IF NOT EXISTS stories_user_active_idx ON stories(user_id, expires_at DESC);
CREATE INDEX IF NOT EXISTS stories_expires_idx ON stories(expires_at);

CREATE TABLE IF NOT EXISTS story_views (
  story_id uuid NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  viewer_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  viewed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (story_id, viewer_id)
);

CREATE INDEX IF NOT EXISTS story_views_viewer_idx ON story_views(viewer_id);

ALTER TABLE stories ENABLE ROW LEVEL SECURITY;
ALTER TABLE story_views ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_active_stories" ON stories;
CREATE POLICY "select_active_stories" ON stories FOR SELECT
  TO authenticated USING (expires_at > now() OR user_id = auth.uid());

DROP POLICY IF EXISTS "insert_own_stories" ON stories;
CREATE POLICY "insert_own_stories" ON stories FOR INSERT
  TO authenticated WITH CHECK (user_id = auth.uid() AND created_at >= now() - interval '1 minute');

DROP POLICY IF EXISTS "delete_own_stories" ON stories;
CREATE POLICY "delete_own_stories" ON stories FOR DELETE
  TO authenticated USING (user_id = auth.uid());

REVOKE UPDATE ON stories FROM anon, authenticated;

DROP POLICY IF EXISTS "select_story_views" ON story_views;
CREATE POLICY "select_story_views" ON story_views FOR SELECT
  TO authenticated USING (
    viewer_id = auth.uid() OR
    EXISTS (SELECT 1 FROM stories s WHERE s.id = story_views.story_id AND s.user_id = auth.uid())
  );

DROP POLICY IF EXISTS "insert_own_story_view" ON story_views;
CREATE POLICY "insert_own_story_view" ON story_views FOR INSERT
  TO authenticated WITH CHECK (
    viewer_id = auth.uid() AND
    EXISTS (SELECT 1 FROM stories s WHERE s.id = story_views.story_id AND s.expires_at > now())
  );

DROP POLICY IF EXISTS "delete_own_story_view" ON story_views;
CREATE POLICY "delete_own_story_view" ON story_views FOR DELETE
  TO authenticated USING (viewer_id = auth.uid());

REVOKE UPDATE ON story_views FROM anon, authenticated;
REVOKE ALL ON stories, story_views FROM anon;
