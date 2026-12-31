/*
# Expose cover_url in public profiles view

1. Modified objects
- View `public_profiles`: adds `cover_url` (appended last so existing column order is unchanged)
  so other users' profile pages can display each user's chosen background image.

2. Security
- Same grants as before; profile backgrounds are public by design, like the avatar.
*/

CREATE OR REPLACE VIEW public_profiles AS
SELECT user_id, display_name, avatar_url, bio, created_at, cover_url
FROM noortok_users;
