/*
# Add user_id to comments table + RLS for comments

1. Changes
- Adds `user_id` column (nullable uuid, references auth.users) to `comments` table.
- Enables RLS on `comments` table.
- Adds SELECT policy: anyone (anon + authenticated) can read comments.
- Adds INSERT policy: authenticated users can insert their own comments.
- Adds DELETE policy: users can delete their own comments.

2. Notes
- `user_id` is nullable so existing comments are not lost.
- New comments will include `user_id` from the authenticated session.
- The `author` text column is kept for backward compatibility (display name).
*/