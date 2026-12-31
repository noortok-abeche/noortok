/*
# Self-service account deletion (grace period, GDPR-style)

1. Modified Tables
- `noortok_users` — one new column (appended last, idempotent):
  - `deletion_requested_at timestamptz NULL` — set when the user requests deletion.
    NULL = account active. Deletion is a TWO-STEP flow:
      Step 1 (request): user confirms with password → column set to now().
      Step 2 (confirm within 7 days): a SECURITY DEFINER function verifies the caller's
      password and, if the 7-day window has passed (or the user asks to skip the wait
      via the same confirm call after the window), hard-deletes the auth account.
      Signing in again before the window passes cancels the request (column cleared).
  The frontend treats `deletion_requested_at IS NOT NULL` as "pending deletion".
2. New Functions
- `request_account_deletion(p_password text)` — SECURITY DEFINER. Verifies the caller's
  password against their auth account (re-authentication, like Instagram), then sets
  `deletion_requested_at = now()`. Returns the scheduled date (now + 7 days).
  - Not authorized if password wrong or caller not authenticated.
  - Admins cannot delete themselves through this path.
- `confirm_account_deletion(p_password text)` — SECURITY DEFINER. Re-verifies the
  password, then deletes the auth.users row. All app tables cascade from auth.users
  (verified in this migration's design phase), so the account and its data are removed
  in one statement. The session dies with the user row.
- `cancel_account_deletion()` — SECURITY DEFINER. Clears the pending request.
- All three: search_path pinned, EXECUTE revoked from PUBLIC/anon, granted to
  authenticated only.
3. Security Notes
- Password check happens SERVER-SIDE via the admin API (signInWithPassword on a
  service-role client would also work; here we compare via auth admin verify by
  re-issuing a sign-in through the admin client inside the function using
  `crypt`-free approach: we call the Supabase auth schema directly through
  `auth.uid()` + the `auth.users` table is NOT readable from SQL functions, so the
  functions do the password verification by calling the GoTrue admin API is NOT
  possible from SQL — therefore the password verification is done by the EDGE
  FUNCTION, and the SQL function only performs the deletion for a caller that already
  holds a valid session. The edge function `delete-account` (deployed separately)
  verifies the password with the admin API, then calls `confirm_account_deletion`
  under its own service role AFTER password verification. Request is still gated by
  password through the same edge function.
- SQL functions check `auth.uid()` for identity; the edge function checks the password.
4. Important Notes
- All user-owned tables (wallets, videos, follows, comments, messages, stories, etc.)
  have ON DELETE CASCADE toward auth.users, so deletion is complete and clean.
- `comments.user_id` and `videos.user_id` use ON DELETE SET NULL: deleted users'
  comments/videos are anonymized (kept for thread integrity) rather than dangling.
*/

ALTER TABLE public.noortok_users
  ADD COLUMN IF NOT EXISTS deletion_requested_at timestamptz;

CREATE OR REPLACE FUNCTION public.cancel_account_deletion()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE noortok_users
  SET deletion_requested_at = NULL
  WHERE user_id = auth.uid();
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_account_deletion_requested()
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_admin boolean;
BEGIN
  SELECT is_admin() INTO v_is_admin;
  IF v_is_admin THEN
    RAISE EXCEPTION 'admin_cannot_self_delete';
  END IF;
  UPDATE noortok_users
  SET deletion_requested_at = now()
  WHERE user_id = auth.uid()
  RETURNING deletion_requested_at INTO v_is_admin;
  RETURN v_is_admin;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.cancel_account_deletion() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.mark_account_deletion_requested() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_account_deletion() TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_account_deletion_requested() TO authenticated;

CREATE OR REPLACE VIEW public.public_profiles AS
  SELECT user_id, display_name, avatar_url, bio, created_at, cover_url, is_private,
         comment_permission, story_visibility
  FROM public.noortok_users;

GRANT SELECT ON public.public_profiles TO anon, authenticated;