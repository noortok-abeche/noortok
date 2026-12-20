/*
# Create general notifications table for likes, comments, follows

1. New Table
- `notifications` — stores like/comment/follow notifications for users.
- `id` (uuid, primary key)
- `user_id` (uuid, not null) — the recipient of the notification
- `actor_id` (uuid, nullable) — who performed the action
- `type` (text, not null) — 'like', 'comment', 'follow', 'video'
- `video_id` (uuid, nullable) — related video if applicable
- `text` (text, nullable) — notification text
- `read` (boolean, default false)
- `created_at` (timestamptz, default now())

2. RLS
- Owner-scoped: users can only see their own notifications.
- Users can update read status of their own notifications.
- INSERT is done via SECURITY DEFINER functions or by the system, not directly by users.
- DELETE own notifications allowed.

3. Security
- RLS enabled. SELECT/UPDATE/DELETE scoped to owner.
- INSERT restricted to authenticated (for self-created system notifications)
  but in practice the app inserts with the actor's session.
*/

CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('like', 'comment', 'follow', 'video', 'system')),
  video_id uuid REFERENCES videos(id) ON DELETE CASCADE,
  text text,
  read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_notifications" ON notifications;
CREATE POLICY "select_own_notifications"
  ON notifications FOR SELECT
  TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "update_own_notifications" ON notifications;
CREATE POLICY "update_own_notifications"
  ON notifications FOR UPDATE
  TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "delete_own_notifications" ON notifications;
CREATE POLICY "delete_own_notifications"
  ON notifications FOR DELETE
  TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "insert_notifications" ON notifications;
CREATE POLICY "insert_notifications"
  ON notifications FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = user_id OR auth.uid() = actor_id);

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
  ON notifications (user_id) WHERE read = false;

CREATE INDEX IF NOT EXISTS idx_notifications_created_at
  ON notifications (created_at DESC);
