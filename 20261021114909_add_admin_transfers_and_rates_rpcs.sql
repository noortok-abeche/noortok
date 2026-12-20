/*
# Admin transfers log + exchange rate management RPCs

1. Overview
Adds two SECURITY DEFINER functions for the admin dashboard's new
"Transfers & Exchange Rates" tab:
  - admin_list_transfers: returns all P2P transfer records with sender
    and recipient display names, ordered by most recent first.
  - admin_update_exchange_rate: inserts or updates a single exchange
    rate row. Only admins can call it.

2. New Functions
- admin_list_transfers(p_limit int DEFAULT 100, p_offset int DEFAULT 0)
  Returns: id, created_at, sender_id, sender_name, recipient_id,
  recipient_name, amount_sent, currency_sent, amount_received,
  currency_received, exchange_rate, recipient_country, note, status.
  Joins transfers → noortok_users for both sender and recipient names.
  SECURITY DEFINER, EXECUTE TO authenticated (admin check inside body).

- admin_update_exchange_rate(p_base text, p_quote text, p_rate numeric)
  Upserts a row in exchange_rates (base_currency, quote_currency, rate).
  Sets source = 'admin'. Returns the updated row as JSON.
  SECURITY DEFINER, EXECUTE TO authenticated (admin check inside body).

3. Security
- Both functions check is_admin() internally and return an error
  JSON if the caller is not an admin.
- admin_update_exchange_rate is the ONLY way for an authenticated
  client to modify exchange_rates (the table itself has no
  INSERT/UPDATE policies — only SELECT for authenticated).

4. Idempotency
- CREATE OR REPLACE FUNCTION is inherently idempotent.
- GRANT/REVOKE are repeated safely.
*/

-- ---------------------------------------------------------------------------
-- admin_list_transfers
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION admin_list_transfers(
  p_limit int DEFAULT 100,
  p_offset int DEFAULT 0
) RETURNS TABLE (
  id uuid,
  created_at timestamptz,
  sender_id uuid,
  sender_name text,
  recipient_id uuid,
  recipient_name text,
  amount_sent numeric,
  currency_sent text,
  amount_received numeric,
  currency_received text,
  exchange_rate numeric,
  recipient_country text,
  note text,
  status text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_admin boolean;
BEGIN
  SELECT is_admin() INTO v_is_admin;
  IF NOT v_is_admin THEN
    RAISE EXCEPTION 'not_admin';
  END IF;

  RETURN QUERY
  SELECT
    t.id,
    t.created_at,
    t.sender_id,
    COALESCE(s.display_name, 'مستخدم') AS sender_name,
    t.recipient_id,
    COALESCE(r.display_name, 'مستخدم') AS recipient_name,
    t.amount_sent,
    t.currency_sent,
    t.amount_received,
    t.currency_received,
    t.exchange_rate,
    t.recipient_country,
    t.note,
    t.status
  FROM transfers t
  LEFT JOIN noortok_users s ON s.user_id = t.sender_id
  LEFT JOIN noortok_users r ON r.user_id = t.recipient_id
  ORDER BY t.created_at DESC
  LIMIT p_limit OFFSET p_offset;
END;
$$;

GRANT EXECUTE ON FUNCTION admin_list_transfers TO authenticated;
REVOKE EXECUTE ON FUNCTION admin_list_transfers FROM anon;

-- ---------------------------------------------------------------------------
-- admin_update_exchange_rate
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION admin_update_exchange_rate(
  p_base text,
  p_quote text,
  p_rate numeric
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_admin boolean;
BEGIN
  SELECT is_admin() INTO v_is_admin;
  IF NOT v_is_admin THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_admin');
  END IF;

  IF p_rate <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_rate');
  END IF;

  IF p_base IS NULL OR length(p_base) <> 3 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_base');
  END IF;

  IF p_quote IS NULL OR length(p_quote) <> 3 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_quote');
  END IF;

  INSERT INTO exchange_rates (base_currency, quote_currency, rate, source)
  VALUES (upper(p_base), upper(p_quote), p_rate, 'admin')
  ON CONFLICT (base_currency, quote_currency)
  DO UPDATE SET rate = EXCLUDED.rate, source = 'admin', updated_at = now();

  RETURN jsonb_build_object(
    'success', true,
    'base_currency', upper(p_base),
    'quote_currency', upper(p_quote),
    'rate', p_rate
  );
END;
$$;

GRANT EXECUTE ON FUNCTION admin_update_exchange_rate TO authenticated;
REVOKE EXECUTE ON FUNCTION admin_update_exchange_rate FROM anon;