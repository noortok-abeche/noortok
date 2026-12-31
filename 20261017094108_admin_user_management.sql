/*
# Admin user management

1. New Functions (admin only, checked server-side via is_admin())
- `admin_list_users(p_search)`: every user with name, phone, photo, bio, join date,
  admin/ban status, wallet balance, video count and follower count.
- `admin_update_user_profile(p_user_id, p_display_name, p_bio, p_remove_avatar)`:
  edit a user's public name/bio or remove their photo.
- `admin_set_user_admin(p_user_id, p_make_admin)`: grant or revoke admin rights
  (an admin cannot change their own role).
- `admin_adjust_balance(p_user_id, p_delta, p_note)`: add or deduct wallet funds;
  balance can never go below zero; every change is logged.

2. Modified Tables
- `wallet_transactions`: allowed `type` values now also include `admin_adjust`
  so manual balance changes appear in the user's history. No data changes.

3. Security
- All functions are SECURITY DEFINER with a fixed search_path and raise
  'Not authorized' for non-admins.
- EXECUTE revoked from PUBLIC/anon; granted only to authenticated.
*/

DO $$
DECLARE c text;
BEGIN
  SELECT conname INTO c FROM pg_constraint
  WHERE conrelid = 'public.wallet_transactions'::regclass AND contype = 'c'
    AND pg_get_constraintdef(oid) ILIKE '%type%';
  IF c IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.wallet_transactions DROP CONSTRAINT %I', c);
  END IF;
  ALTER TABLE public.wallet_transactions ADD CONSTRAINT wallet_transactions_type_check
    CHECK (type IN ('topup','withdraw','earnings','reward','admin_adjust'));
END $$;

CREATE OR REPLACE FUNCTION public.admin_list_users(p_search text DEFAULT NULL)
RETURNS TABLE (
  user_id uuid, display_name text, phone text, avatar_url text, bio text,
  created_at timestamptz, is_admin boolean, is_banned boolean, ban_reason text,
  balance integer, videos_count bigint, followers_count bigint
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE q text := nullif(btrim(coalesce(p_search, '')), '');
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Not authorized'; END IF;
  RETURN QUERY
  SELECT n.user_id, n.display_name, coalesce(n.phone, p.phone), n.avatar_url, n.bio,
         n.created_at, coalesce(p.is_admin, false), coalesce(p.is_banned, false), p.ban_reason,
         coalesce(w.balance, 0),
         (SELECT count(*) FROM videos v WHERE v.user_id = n.user_id),
         (SELECT count(*) FROM follows f WHERE f.following_id = n.user_id)
  FROM noortok_users n
  LEFT JOIN profiles p ON p.user_id = n.user_id
  LEFT JOIN wallets w ON w.user_id = n.user_id
  WHERE q IS NULL OR n.display_name ILIKE '%' || q || '%' OR coalesce(n.phone, p.phone, '') ILIKE '%' || q || '%'
  ORDER BY n.created_at DESC
  LIMIT 500;
END $$;

CREATE OR REPLACE FUNCTION public.admin_update_user_profile(
  p_user_id uuid, p_display_name text, p_bio text, p_remove_avatar boolean DEFAULT false
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_name text := left(btrim(coalesce(p_display_name, '')), 50);
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Not authorized'; END IF;
  IF v_name = '' THEN RETURN jsonb_build_object('success', false, 'error', 'name_required'); END IF;
  UPDATE noortok_users
  SET display_name = v_name,
      bio = nullif(left(btrim(coalesce(p_bio, '')), 300), ''),
      avatar_url = CASE WHEN p_remove_avatar THEN NULL ELSE avatar_url END
  WHERE user_id = p_user_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  UPDATE profiles SET display_name = v_name WHERE user_id = p_user_id;
  RETURN jsonb_build_object('success', true);
END $$;

CREATE OR REPLACE FUNCTION public.admin_set_user_admin(p_user_id uuid, p_make_admin boolean)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Not authorized'; END IF;
  IF p_user_id IS NULL OR p_user_id = auth.uid() THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_target');
  END IF;
  IF p_make_admin AND EXISTS (SELECT 1 FROM profiles WHERE user_id = p_user_id AND is_banned) THEN
    RETURN jsonb_build_object('success', false, 'error', 'target_is_banned');
  END IF;
  UPDATE profiles SET is_admin = p_make_admin WHERE user_id = p_user_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  UPDATE noortok_users SET is_admin = p_make_admin WHERE user_id = p_user_id;
  RETURN jsonb_build_object('success', true);
END $$;

CREATE OR REPLACE FUNCTION public.admin_adjust_balance(p_user_id uuid, p_delta integer, p_note text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_balance integer;
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Not authorized'; END IF;
  IF p_delta IS NULL OR p_delta = 0 OR abs(p_delta) > 100000000 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_amount');
  END IF;
  SELECT balance INTO v_balance FROM wallets WHERE user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  IF v_balance + p_delta < 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'insufficient_balance');
  END IF;
  UPDATE wallets SET balance = balance + p_delta, updated_at = now()
  WHERE user_id = p_user_id RETURNING balance INTO v_balance;
  INSERT INTO wallet_transactions (user_id, type, amount, description)
  VALUES (p_user_id, 'admin_adjust', p_delta,
          coalesce(nullif(left(btrim(coalesce(p_note, '')), 200), ''), 'تعديل من الإدارة'));
  RETURN jsonb_build_object('success', true, 'balance', v_balance);
END $$;

REVOKE ALL ON FUNCTION public.admin_list_users(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_update_user_profile(uuid, text, text, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_set_user_admin(uuid, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_adjust_balance(uuid, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_users(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_user_profile(uuid, text, text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_user_admin(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_adjust_balance(uuid, integer, text) TO authenticated;
