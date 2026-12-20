/*
# Process ad revenue with 50/50 split and creator qualification check

1. New Functions
- `process_ad_revenue(p_viewer_id, p_ad_id)` — SECURITY DEFINER function that:
  1. Checks if the viewer has at least one published video (qualification check).
  2. If qualified, calculates 50% of the ad's cost_per_view as creator revenue.
  3. Credits the creator's wallet with that amount via add_wallet_funds.
  4. Records a transaction with type='earnings'.
  5. Returns the credited amount (integer) or 0 if not qualified.
  6. The remaining 50% stays as app revenue (tracked in ads.earnings_total).

2. Security
- SECURITY DEFINER so it can read videos, ads, and write to wallets/wallet_transactions
  without being blocked by RLS.
- Granted EXECUTE to authenticated role.

3. Notes
- Revenue is always integer FCFA (rounded down for odd cost_per_view values).
- A viewer without published videos gets 0 — no wallet credit, no transaction.
- The function is idempotent per ad per user via a check on existing transactions
  to prevent double-crediting if called multiple times for the same ad+viewer pair.
*/

CREATE OR REPLACE FUNCTION process_ad_revenue(p_viewer_id uuid, p_ad_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cost_per_view integer;
  v_creator_share integer;
  v_has_videos boolean;
  v_already_credited boolean;
BEGIN
  -- Get ad cost_per_view
  SELECT cost_per_view INTO v_cost_per_view FROM ads WHERE id = p_ad_id;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  -- Check if viewer already earned from this ad (prevent double credit)
  SELECT EXISTS(
    SELECT 1 FROM wallet_transactions
    WHERE user_id = p_viewer_id
      AND type = 'earnings'
      AND description LIKE '%' || p_ad_id::text || '%'
  ) INTO v_already_credited;

  IF v_already_credited THEN
    RETURN 0;
  END IF;

  -- Qualification check: viewer must have at least one published video
  SELECT EXISTS(
    SELECT 1 FROM videos WHERE user_id = p_viewer_id AND status = 'approved'
  ) INTO v_has_videos;

  IF NOT v_has_videos THEN
    RETURN 0;
  END IF;

  -- Calculate 50% creator share (rounded down)
  v_creator_share := FLOOR(v_cost_per_view / 2.0);

  IF v_creator_share <= 0 THEN
    RETURN 0;
  END IF;

  -- Credit the viewer's wallet
  PERFORM add_wallet_funds(p_viewer_id, v_creator_share);

  -- Record as earnings transaction with ad_id reference for dedup
  INSERT INTO wallet_transactions (user_id, type, amount, description)
  VALUES (p_viewer_id, 'earnings', v_creator_share, 'Ad earnings ' || p_ad_id::text);

  RETURN v_creator_share;
END;
$$;

GRANT EXECUTE ON FUNCTION process_ad_revenue(uuid, uuid) TO authenticated;
