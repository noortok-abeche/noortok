/*
# Ad Monetization System - 100% Owner Revenue

## Purpose
Creates the database infrastructure for ad monetization where ALL revenue goes to the platform owner.
No creator fund, no revenue sharing. Users get non-monetary rewards (badges, filters, priority) instead.

## New Tables (creation order matters for FK/policy references)

1. `owner_config` (created FIRST - other tables' policies reference it)
   - Single-row table for owner settings
   - `id` (int PK, always 1)
   - `owner_user_id` (uuid, FK auth.users) — the platform owner
   - `admob_email` (text, nullable)
   - `admin_password` (text) — password for admin dashboard
   - `updated_at` (timestamptz)
   - RLS: Only owner can read/write

2. `ad_revenue`
   - Tracks all ad revenue — accessible ONLY by the owner
   - `id` (uuid PK), `amount` (numeric), `ad_type` (text), `ad_id` (FK ads), `video_id` (FK videos)
   - `impressions` (int), `clicks` (int), `created_at` (timestamptz)
   - RLS: Only owner can access (checks owner_config)

3. `ad_impressions`
   - Tracks individual ad views for analytics and frequency capping
   - `id` (uuid PK), `ad_id` (FK ads), `user_id` (FK auth.users), `slot` (text)
   - `video_id` (FK videos), `clicked` (bool), `created_at` (timestamptz)
   - RLS: Anyone can insert; owner can read all; users can read own

4. `user_rewards`
   - Non-monetary rewards (badges, filters, priority, algorithm boost)
   - `id` (uuid PK), `user_id` (FK auth.users), `reward_type` (text), `reward_value` (text)
   - `granted_at` (timestamptz)
   - RLS: Users can read own; only owner can insert/delete

## Security
- ad_revenue: ONLY owner can access via owner_config subquery
- owner_config: Only owner can read/write (initial insert allowed for setup)
- All use auth.uid() for ownership checks
- No creator_fund table, no revenue splitting
*/

-- 1. owner_config (MUST be first - referenced by other policies)
CREATE TABLE IF NOT EXISTS owner_config (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  owner_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  admob_email text,
  admin_password text DEFAULT 'noortok-admin-2026',
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE owner_config ENABLE ROW LEVEL SECURITY;

-- Allow initial insert by any authenticated user (for first-time setup)
DROP POLICY IF EXISTS "initial_insert_config" ON owner_config;
CREATE POLICY "initial_insert_config" ON owner_config FOR INSERT
  TO authenticated WITH CHECK (true);

-- Only owner can read
DROP POLICY IF EXISTS "owner_select_config" ON owner_config;
CREATE POLICY "owner_select_config" ON owner_config FOR SELECT
  TO authenticated USING (
    EXISTS (SELECT 1 FROM owner_config oc WHERE oc.id = 1 AND oc.owner_user_id = auth.uid())
  );

-- Only owner can update
DROP POLICY IF EXISTS "owner_update_config" ON owner_config;
CREATE POLICY "owner_update_config" ON owner_config FOR UPDATE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM owner_config oc WHERE oc.id = 1 AND oc.owner_user_id = auth.uid())
  ) WITH CHECK (
    EXISTS (SELECT 1 FROM owner_config oc WHERE oc.id = 1 AND oc.owner_user_id = auth.uid())
  );

-- 2. ad_revenue (owner-only)
CREATE TABLE IF NOT EXISTS ad_revenue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  amount numeric NOT NULL DEFAULT 0,
  ad_type text NOT NULL CHECK (ad_type IN ('feed', 'banner', 'interstitial')),
  ad_id uuid REFERENCES ads(id) ON DELETE SET NULL,
  video_id uuid REFERENCES videos(id) ON DELETE SET NULL,
  impressions integer NOT NULL DEFAULT 1,
  clicks integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE ad_revenue ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "owner_select_ad_revenue" ON ad_revenue;
CREATE POLICY "owner_select_ad_revenue" ON ad_revenue FOR SELECT
  TO authenticated USING (
    EXISTS (SELECT 1 FROM owner_config WHERE id = 1 AND owner_user_id = auth.uid())
  );

DROP POLICY IF EXISTS "owner_insert_ad_revenue" ON ad_revenue;
CREATE POLICY "owner_insert_ad_revenue" ON ad_revenue FOR INSERT
  TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM owner_config WHERE id = 1 AND owner_user_id = auth.uid())
  );

DROP POLICY IF EXISTS "owner_update_ad_revenue" ON ad_revenue;
CREATE POLICY "owner_update_ad_revenue" ON ad_revenue FOR UPDATE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM owner_config WHERE id = 1 AND owner_user_id = auth.uid())
  ) WITH CHECK (
    EXISTS (SELECT 1 FROM owner_config WHERE id = 1 AND owner_user_id = auth.uid())
  );

DROP POLICY IF EXISTS "owner_delete_ad_revenue" ON ad_revenue;
CREATE POLICY "owner_delete_ad_revenue" ON ad_revenue FOR DELETE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM owner_config WHERE id = 1 AND owner_user_id = auth.uid())
  );

-- 3. ad_impressions
CREATE TABLE IF NOT EXISTS ad_impressions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ad_id uuid REFERENCES ads(id) ON DELETE CASCADE,
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  slot text NOT NULL CHECK (slot IN ('feed', 'banner', 'interstitial')),
  video_id uuid REFERENCES videos(id) ON DELETE SET NULL,
  clicked boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE ad_impressions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "insert_ad_impressions" ON ad_impressions;
CREATE POLICY "insert_ad_impressions" ON ad_impressions FOR INSERT
  TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "owner_select_ad_impressions" ON ad_impressions;
CREATE POLICY "owner_select_ad_impressions" ON ad_impressions FOR SELECT
  TO authenticated USING (
    EXISTS (SELECT 1 FROM owner_config WHERE id = 1 AND owner_user_id = auth.uid())
  );

DROP POLICY IF EXISTS "user_select_own_impressions" ON ad_impressions;
CREATE POLICY "user_select_own_impressions" ON ad_impressions FOR SELECT
  TO authenticated USING (auth.uid() = user_id);

-- 4. user_rewards
CREATE TABLE IF NOT EXISTS user_rewards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reward_type text NOT NULL CHECK (reward_type IN ('badge_star', 'free_filter', 'live_priority', 'algorithm_boost')),
  reward_value text NOT NULL DEFAULT '',
  granted_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE user_rewards ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_rewards" ON user_rewards;
CREATE POLICY "select_own_rewards" ON user_rewards FOR SELECT
  TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "owner_insert_rewards" ON user_rewards;
CREATE POLICY "owner_insert_rewards" ON user_rewards FOR INSERT
  TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM owner_config WHERE id = 1 AND owner_user_id = auth.uid())
  );

DROP POLICY IF EXISTS "owner_delete_rewards" ON user_rewards;
CREATE POLICY "owner_delete_rewards" ON user_rewards FOR DELETE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM owner_config WHERE id = 1 AND owner_user_id = auth.uid())
  );

-- Indexes
CREATE INDEX IF NOT EXISTS idx_ad_revenue_created ON ad_revenue(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ad_revenue_type ON ad_revenue(ad_type);
CREATE INDEX IF NOT EXISTS idx_ad_impressions_ad ON ad_impressions(ad_id);
CREATE INDEX IF NOT EXISTS idx_ad_impressions_created ON ad_impressions(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_rewards_user ON user_rewards(user_id);
