/*
# Add bio and avatar_url columns to noortok_users

1. Changes
- Add `bio` (text, nullable) to `noortok_users` — user biography/description shown on profile
- Add `avatar_url` (text, nullable) to `noortok_users` — profile picture URL
2. Security
- No RLS changes needed; existing policies on noortok_users remain unchanged
*/

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'noortok_users' AND column_name = 'bio') THEN
    ALTER TABLE noortok_users ADD COLUMN bio text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'noortok_users' AND column_name = 'avatar_url') THEN
    ALTER TABLE noortok_users ADD COLUMN avatar_url text;
  END IF;
END $$;