/*
# Public profile directory

1. New Views
- `public_profiles`: read-only list of every user's public card
  - `user_id`, `display_name`, `avatar_url`, `bio`, `created_at`

2. Why
- `noortok_users` only lets each person read their own row (it also holds the
  private phone number and admin flag). That meant viewers could not see other
  creators' names or profile photos in the feed, search, comments, etc.
- This view exposes ONLY the public columns, so photos and names are visible
  to everyone while phone numbers and admin flags stay private.

3. Security
- The view runs with owner rights on purpose (it is a column whitelist).
- Granted SELECT to anon and authenticated; no write access.
- `noortok_users` policies are unchanged.
*/

CREATE OR REPLACE VIEW public.public_profiles
WITH (security_invoker = false) AS
SELECT user_id, display_name, avatar_url, bio, created_at
FROM public.noortok_users;

REVOKE ALL ON public.public_profiles FROM anon, authenticated;
GRANT SELECT ON public.public_profiles TO anon, authenticated;
