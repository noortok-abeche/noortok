/*
# Add profile background (cover) to users

1. Modified tables
- `noortok_users`: new column `cover_url` (text, nullable) — URL of the user's profile background image.
  Nullable on purpose: users without a background keep the default gradient.

2. Security
- RLS is already enabled on `noortok_users` (users can only update their own row).
- Explicit column-level UPDATE grant on `cover_url` for `authenticated` so the Data API accepts writes to this new column.
- `service_role` gets the same column grant (edge functions that mirror profiles).

3. Notes
- Additive change only: no existing data or column is modified.
- The avatar (`avatar_url`) already exists; nothing changes for it.
*/

ALTER TABLE public.noortok_users ADD COLUMN IF NOT EXISTS cover_url text;

GRANT UPDATE (cover_url) ON public.noortok_users TO authenticated;
GRANT UPDATE (cover_url) ON public.noortok_users TO service_role;
