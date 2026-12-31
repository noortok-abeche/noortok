/*
# Create ads table with demo ads

1. New Tables
   - `ads`: Stores advertiser ads shown in the video feed.
     - company_name: advertiser company name
     - title: ad headline
     - image_url: ad creative (image or video poster)
     - video_url: optional video URL
     - cta_link: WhatsApp link for "اطلب الآن" button
     - cta_label: button text (default "اطلب الآن")
     - budget_fcfa: total budget in FCFA
     - cost_per_view: cost per view in FCFA (budget / total_views)
     - total_views_purchased: number of views purchased
     - views_count: current views delivered
     - remaining_budget: remaining budget
     - status: 'pending' | 'approved' | 'rejected' | 'paused' | 'completed'
     - payment_method: 'airtel_money' | 'moov_money' | 'cash'
     - payment_status: 'pending' | 'paid'
     - earnings_total: total earnings generated for viewers

2. Security
   - RLS enabled. Since app uses both auth and local user, policies use TO anon, authenticated.

3. Demo Data
   - Two sample ads: "متجر أبشي للأحذية" and "مطعم الخرطوم"
*/

CREATE TABLE IF NOT EXISTS ads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_name text NOT NULL,
  title text NOT NULL,
  image_url text NOT NULL,
  video_url text,
  cta_link text NOT NULL DEFAULT '',
  cta_label text NOT NULL DEFAULT 'اطلب الآن',
  budget_fcfa integer NOT NULL DEFAULT 0,
  cost_per_view integer NOT NULL DEFAULT 5,
  total_views_purchased integer NOT NULL DEFAULT 0,
  views_count integer NOT NULL DEFAULT 0,
  remaining_budget integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending',
  payment_method text NOT NULL DEFAULT 'airtel_money',
  payment_status text NOT NULL DEFAULT 'pending',
  earnings_total integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE ads ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_ads" ON ads;
CREATE POLICY "anon_select_ads" ON ads FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_ads" ON ads;
CREATE POLICY "anon_insert_ads" ON ads FOR INSERT
  TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_ads" ON ads;
CREATE POLICY "anon_update_ads" ON ads FOR UPDATE
  TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_delete_ads" ON ads;
CREATE POLICY "anon_delete_ads" ON ads FOR DELETE
  TO anon, authenticated USING (true);

-- Demo ads
INSERT INTO ads (company_name, title, image_url, cta_link, cta_label, budget_fcfa, cost_per_view, total_views_purchased, views_count, remaining_budget, status, payment_method, payment_status, earnings_total)
VALUES
  ('متجر أبشي للأحذية', 'أحذية رجالية فاخرة - توصيل لكل أبيشي', 'https://images.pexels.com/photos/2589653/pexels-photo-2589653.jpeg?auto=compress&cs=tinysrgb&h=1200&w=800', 'https://wa.me/23566000000', 'اطلب الآن', 5000, 5, 1200, 340, 3300, 'approved', 'airtel_money', 'paid', 1700),
  ('مطعم الخرطوم', 'ألذ الأكلات الشادية - اطلب الآن عبر واتساب', 'https://images.pexels.com/photos/958545/pexels-photo-958545.jpeg?auto=compress&cs=tinysrgb&h=1200&w=800', 'https://wa.me/23567000000', 'اطلب الآن', 10000, 5, 3000, 1250, 3750, 'approved', 'airtel_money', 'paid', 6250)
ON CONFLICT DO NOTHING;
