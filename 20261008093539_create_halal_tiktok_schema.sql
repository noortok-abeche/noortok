/*
# HalalTikTok — Full Schema

1. Overview
   A TikTok-style short-form video app with a halal content focus. Users browse a vertical
   video feed, like and comment on videos, and upload new content. A CEO control panel
   allows reviewing, approving, hiding, or deleting videos, and moderating reports.

2. New Tables
   - `videos`: Stores video posts with title, creator name, image URL, status (pending/approved/hidden),
     likes count, views count, category, and timestamps.
   - `comments`: Stores user comments on videos with text, author name, and timestamps.
   - `likes`: Tracks individual likes per video (prevents duplicate likes).
   - `reports`: Stores user reports against videos for CEO moderation.

3. Security
   - RLS enabled on all tables.
   - Since this app has no sign-in screen, all policies use `TO anon, authenticated` with `USING (true)` /
     `WITH CHECK (true)` — the data is intentionally public/shared (single-tenant app).

4. Notes
   - `videos.status`: 'pending' (new upload, awaiting CEO approval), 'approved' (visible in feed),
     'hidden' (removed from feed by CEO but not deleted).
   - A unique constraint on `likes(video_id, user_identifier)` prevents duplicate likes.
*/

-- Videos table
CREATE TABLE IF NOT EXISTS videos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  creator text NOT NULL,
  image_url text NOT NULL,
  category text NOT NULL DEFAULT 'general',
  status text NOT NULL DEFAULT 'approved',
  likes_count integer NOT NULL DEFAULT 0,
  comments_count integer NOT NULL DEFAULT 0,
  views_count integer NOT NULL DEFAULT 0,
  reports_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Comments table
CREATE TABLE IF NOT EXISTS comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  video_id uuid NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
  author text NOT NULL,
  text text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Likes table
CREATE TABLE IF NOT EXISTS likes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  video_id uuid NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
  user_identifier text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(video_id, user_identifier)
);

-- Reports table
CREATE TABLE IF NOT EXISTS reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  video_id uuid NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
  reporter text NOT NULL,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_videos_status ON videos(status);
CREATE INDEX IF NOT EXISTS idx_videos_created ON videos(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_comments_video ON comments(video_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_likes_video ON likes(video_id);
CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status);

-- Enable RLS
ALTER TABLE videos ENABLE ROW LEVEL SECURITY;
ALTER TABLE comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE likes ENABLE ROW LEVEL SECURITY;
ALTER TABLE reports ENABLE ROW LEVEL SECURITY;

-- Videos policies
DROP POLICY IF EXISTS "anon_select_videos" ON videos;
CREATE POLICY "anon_select_videos" ON videos FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_videos" ON videos;
CREATE POLICY "anon_insert_videos" ON videos FOR INSERT
  TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_videos" ON videos;
CREATE POLICY "anon_update_videos" ON videos FOR UPDATE
  TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_delete_videos" ON videos;
CREATE POLICY "anon_delete_videos" ON videos FOR DELETE
  TO anon, authenticated USING (true);

-- Comments policies
DROP POLICY IF EXISTS "anon_select_comments" ON comments;
CREATE POLICY "anon_select_comments" ON comments FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_comments" ON comments;
CREATE POLICY "anon_insert_comments" ON comments FOR INSERT
  TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_delete_comments" ON comments;
CREATE POLICY "anon_delete_comments" ON comments FOR DELETE
  TO anon, authenticated USING (true);

-- Likes policies
DROP POLICY IF EXISTS "anon_select_likes" ON likes;
CREATE POLICY "anon_select_likes" ON likes FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_likes" ON likes;
CREATE POLICY "anon_insert_likes" ON likes FOR INSERT
  TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_delete_likes" ON likes;
CREATE POLICY "anon_delete_likes" ON likes FOR DELETE
  TO anon, authenticated USING (true);

-- Reports policies
DROP POLICY IF EXISTS "anon_select_reports" ON reports;
CREATE POLICY "anon_select_reports" ON reports FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_reports" ON reports;
CREATE POLICY "anon_insert_reports" ON reports FOR INSERT
  TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_delete_reports" ON reports;
CREATE POLICY "anon_delete_reports" ON reports FOR DELETE
  TO anon, authenticated USING (true);

-- Seed videos
INSERT INTO videos (title, creator, image_url, category, status, likes_count, comments_count, views_count) VALUES
  ('جمال الطبيعة', 'أحمد الطبيعي', 'https://images.pexels.com/photos/12378107/pexels-photo-12378107.jpeg?auto=compress&cs=tinysrgb&h=650&w=940', 'طبيعة', 'approved', 342, 18, 1520),
  ('وصفة طبخ لذيذة', 'سارة الشيف', 'https://images.pexels.com/photos/24357593/pexels-photo-24357593.jpeg?auto=compress&cs=tinysrgb&h=650&w=940', 'طبخ', 'approved', 891, 45, 3200),
  ('فن الخط العربي', 'خالد الخطاط', 'https://images.pexels.com/photos/18699914/pexels-photo-18699914.jpeg?auto=compress&cs=tinysrgb&h=650&w=940', 'فن', 'approved', 567, 22, 2100),
  ('رحلة الجبال', 'يوسف الرحالة', 'https://images.pexels.com/photos/1465901/pexels-photo-1465901.jpeg?auto=compress&cs=tinysrgb&h=650&w=940', 'سفر', 'approved', 1203, 67, 5400),
  ('تمارين الصباح', 'عمر الرياضي', 'https://images.pexels.com/photos/8038623/pexels-photo-8038623.jpeg?auto=compress&cs=tinysrgb&h=650&w=940', 'رياضة', 'approved', 445, 12, 1800),
  ('جمال المساجد', 'ليلى المصورة', 'https://images.pexels.com/photos/20657116/pexels-photo-20657116.jpeg?auto=compress&cs=tinysrgb&h=650&w=940', 'معمار', 'approved', 789, 34, 2900),
  ('بحيرة هادئة', 'أحمد الطبيعي', 'https://images.pexels.com/photos/14730090/pexels-photo-14730090.jpeg?auto=compress&cs=tinysrgb&h=650&w=940', 'طبيعة', 'approved', 654, 28, 2400),
  ('تحضير العجين', 'سارة الشيف', 'https://images.pexels.com/photos/6287277/pexels-photo-6287277.jpeg?auto=compress&cs=tinysrgb&h=650&w=940', 'طبخ', 'approved', 321, 15, 1100)
ON CONFLICT DO NOTHING;

-- Seed comments (using subqueries with proper parentheses)
INSERT INTO comments (video_id, author, text)
SELECT v.id, c.author, c.text FROM (VALUES
  ('جمال الطبيعة', 'محمد', 'سبحان الله، ما أجمل الطبيعة'),
  ('وصفة طبخ لذيذة', 'فاطمة', 'وصفة رائعة! سأجربها اليوم'),
  ('فن الخط العربي', 'علي', 'خط جميل جدا، بارك الله فيك'),
  ('رحلة الجبال', 'نورة', 'منظر خلاب! أين هذا المكان؟'),
  ('تمارين الصباح', 'حسن', 'تمارين مفيدة جدا، شكرا'),
  ('جمال المساجد', 'زينب', 'ما شاء الله، معمارية إسلامية رائعة')
) AS c(title, author, text)
JOIN videos v ON v.title = c.title
ON CONFLICT DO NOTHING;
