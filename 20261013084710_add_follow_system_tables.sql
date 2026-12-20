/*
# Follow System: Categories, Notifications, and Offline Queue

## Purpose
Extends the existing `follows` table with categorization, new-post notifications,
and an offline follow queue for syncing actions when the user reconnects.

## New Tables

1. `follow_categories`
   - Groups followed accounts: "Islamic Scholars", "Quran Reciters", "Friends", etc.
   - `id` (uuid PK)
   - `user_id` (uuid, FK auth.users) — the user who created the category
   - `following_id` (uuid, FK auth.users) — the followed account
   - `category` (text) — category name
   - `created_at` (timestamptz)
   - Unique constraint on (user_id, following_id) so each follow has one category

2. `follow_notifications`
   - Notifies when a followed creator posts a new video
   - `id` (uuid PK)
   - `user_id` (uuid, FK auth.users) — the follower to notify
   - `video_id` (uuid, FK videos) — the new video
   - `creator_id` (uuid, FK auth.users) — who posted
   - `read` (boolean, default false)
   - `created_at` (timestamptz)

3. `follow_queue`
   - Offline follow/unfollow actions queued for sync
   - `id` (uuid PK)
   - `user_id` (uuid, FK auth.users)
   - `target_id` (uuid, FK auth.users) — account to follow/unfollow
   - `action` (text) — 'follow' or 'unfollow'
   - `synced` (boolean, default false)
   - `created_at` (timestamptz)

## Security (RLS)
- All tables: authenticated-only CRUD scoped by user_id ownership
- follow_notifications: user can only see their own notifications
- follow_queue: user can only manage their own queue entries
- follow_categories: user can only manage their own categorizations

## Important Notes
- The existing `follows` table and its policies remain unchanged
- These tables supplement follows with grouping, notifications, and offline support
- All policies use auth.uid() for ownership checks
*/

-- 1. follow_categories
CREATE TABLE IF NOT EXISTS follow_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  following_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  category text NOT NULL DEFAULT 'Friends',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id, following_id)
);

ALTER TABLE follow_categories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_follow_categories" ON follow_categories;
CREATE POLICY "select_own_follow_categories" ON follow_categories FOR SELECT
  TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "insert_own_follow_categories" ON follow_categories;
CREATE POLICY "insert_own_follow_categories" ON follow_categories FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "update_own_follow_categories" ON follow_categories;
CREATE POLICY "update_own_follow_categories" ON follow_categories FOR UPDATE
  TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "delete_own_follow_categories" ON follow_categories;
CREATE POLICY "delete_own_follow_categories" ON follow_categories FOR DELETE
  TO authenticated USING (auth.uid() = user_id);

-- 2. follow_notifications
CREATE TABLE IF NOT EXISTS follow_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  video_id uuid NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
  creator_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE follow_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_follow_notifications" ON follow_notifications;
CREATE POLICY "select_own_follow_notifications" ON follow_notifications FOR SELECT
  TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "insert_own_follow_notifications" ON follow_notifications;
CREATE POLICY "insert_own_follow_notifications" ON follow_notifications FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "update_own_follow_notifications" ON follow_notifications;
CREATE POLICY "update_own_follow_notifications" ON follow_notifications FOR UPDATE
  TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "delete_own_follow_notifications" ON follow_notifications;
CREATE POLICY "delete_own_follow_notifications" ON follow_notifications FOR DELETE
  TO authenticated USING (auth.uid() = user_id);

-- 3. follow_queue
CREATE TABLE IF NOT EXISTS follow_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  target_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  action text NOT NULL CHECK (action IN ('follow', 'unfollow')),
  synced boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE follow_queue ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_follow_queue" ON follow_queue;
CREATE POLICY "select_own_follow_queue" ON follow_queue FOR SELECT
  TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "insert_own_follow_queue" ON follow_queue;
CREATE POLICY "insert_own_follow_queue" ON follow_queue FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "update_own_follow_queue" ON follow_queue;
CREATE POLICY "update_own_follow_queue" ON follow_queue FOR UPDATE
  TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "delete_own_follow_queue" ON follow_queue;
CREATE POLICY "delete_own_follow_queue" ON follow_queue FOR DELETE
  TO authenticated USING (auth.uid() = user_id);

-- Indexes for common queries
CREATE INDEX IF NOT EXISTS idx_follow_categories_user ON follow_categories(user_id);
CREATE INDEX IF NOT EXISTS idx_follow_notifications_user_unread ON follow_notifications(user_id) WHERE NOT read;
CREATE INDEX IF NOT EXISTS idx_follow_notifications_user_created ON follow_notifications(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_follow_queue_user_unsynced ON follow_queue(user_id) WHERE NOT synced;
CREATE INDEX IF NOT EXISTS idx_follows_follower ON follows(follower_id);
CREATE INDEX IF NOT EXISTS idx_follows_following ON follows(following_id);
