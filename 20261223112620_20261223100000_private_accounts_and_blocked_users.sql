/*
# Private accounts, user blocking, and privacy-aware public profiles

1. Modified Tables
- `noortok_users`
  - NEW COLUMN `is_private boolean NOT NULL DEFAULT false` — when true, only approved
    followers can watch the user's videos; the profile itself stays discoverable.
2. New Tables
- `blocked_users` — one row per block action.
  - `blocker_id` (uuid, not null, defaults to auth.uid()) — the user who blocks.
  - `blocked_id` (uuid, not null) — the user being blocked.
  - `created_at` (timestamptz, default now()).
  - PRIMARY KEY (blocker_id, blocked_id) — no duplicate blocks, no self-block possible
    through the composite key + CHECK constraint.
3. Modified Views
- `public_profiles` — re-created with the SAME columns as before (user_id, display_name,
  avatar_url, bio, created_at, cover_url) PLUS `is_private` appended LAST. The view's
  existing column names/order must be preserved, which is why is_private goes at the end.
4. Security
- RLS enabled on `blocked_users`.
- Policies (all scoped TO authenticated, owner = auth.uid()):
  - SELECT: a user sees the blocks THEY made (needed to render their blocked list).
  - INSERT: a user can block anyone except themselves, blocker_id must be auth.uid().
  - DELETE: a user can unblock only blocks THEY made.
- Grants: SELECT/DELETE on blocked_users TO authenticated (whole row, ownership via
  blocker_id); INSERT restricted to the two insertable columns. SELECT on the view
  TO anon, authenticated (as before).
5. Important Notes
- Enforcing video visibility for private accounts server-side (RLS on `videos`) is a
  follow-up; this migration only stores the preference and the block graph.
- Idempotent: uses ADD COLUMN IF NOT EXISTS, CREATE TABLE IF NOT EXISTS, and
  DROP POLICY IF EXISTS before CREATE POLICY.
*/

ALTER TABLE public.noortok_users
  ADD COLUMN IF NOT EXISTS is_private boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.blocked_users (
  blocker_id uuid NOT NULL DEFAULT auth.uid(),
  blocked_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT blocked_users_no_self_block CHECK (blocker_id <> blocked_id),
  PRIMARY KEY (blocker_id, blocked_id)
);

ALTER TABLE public.blocked_users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "blocked_select_own" ON public.blocked_users;
CREATE POLICY "blocked_select_own" ON public.blocked_users
FOR SELECT TO authenticated
USING (blocker_id = auth.uid());

DROP POLICY IF EXISTS "blocked_insert_own" ON public.blocked_users;
CREATE POLICY "blocked_insert_own" ON public.blocked_users
FOR INSERT TO authenticated
WITH CHECK (blocker_id = auth.uid() AND blocked_id <> auth.uid());

DROP POLICY IF EXISTS "blocked_delete_own" ON public.blocked_users;
CREATE POLICY "blocked_delete_own" ON public.blocked_users
FOR DELETE TO authenticated
USING (blocker_id = auth.uid());

GRANT SELECT, DELETE ON public.blocked_users TO authenticated;
GRANT INSERT (blocker_id, blocked_id) ON public.blocked_users TO authenticated;

CREATE OR REPLACE VIEW public.public_profiles AS
  SELECT user_id, display_name, avatar_url, bio, created_at, cover_url, is_private
  FROM public.noortok_users;

GRANT SELECT ON public.public_profiles TO anon, authenticated;