/*
# Create profile_visitors table

1. New Tables
- `profile_visitors` — records each time a user visits another user's profile.
  - `id` (uuid, primary key)
  - `profile_owner_id` (uuid, the user whose profile was visited)
  - `visitor_id` (uuid, the user who visited; nullable for anonymous/guest visits)
  - `visitor_name` (text, display name of the visitor at time of visit, for display)
  - `created_at` (timestamptz, when the visit occurred)

2. Security
- Enable RLS on `profile_visitors`.
- SELECT: authenticated users can only read visits to their own profile (profile_owner_id = auth.uid()).
- INSERT: authenticated users can insert a visit record. The visitor_id defaults to auth.uid() so the client can omit it.
- No UPDATE or DELETE policies — visit records are immutable audit logs.

3. Notes
- The `visitor_id` column has DEFAULT auth.uid() so frontend inserts work without passing it explicitly.
- `visitor_name` is stored denormalized so the list renders without extra joins.
*/

CREATE TABLE IF NOT EXISTS profile_visitors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_owner_id uuid NOT NULL,
  visitor_id uuid DEFAULT auth.uid(),
  visitor_name text,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE profile_visitors ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_visitors" ON profile_visitors;
CREATE POLICY "select_own_visitors"
ON profile_visitors FOR SELECT
TO authenticated
USING (auth.uid() = profile_owner_id);

DROP POLICY IF EXISTS "insert_visit" ON profile_visitors;
CREATE POLICY "insert_visit"
ON profile_visitors FOR INSERT
TO authenticated
WITH CHECK (true);

CREATE INDEX IF NOT EXISTS idx_profile_visitors_owner ON profile_visitors(profile_owner_id, created_at DESC);
