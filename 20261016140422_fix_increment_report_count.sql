/*
# Add atomic report counter function

1. New Functions
- `increment_report_count(p_video_id uuid)` — atomically increments the `reports_count` column on the videos table by 1 using a row-level lock. Returns the new count.
2. Security
- Callable by `anon, authenticated` (anyone who can report a video).
3. Notes
- Replaces the non-atomic read-then-write pattern in the frontend that caused race conditions under concurrent reports.
*/

CREATE OR REPLACE FUNCTION increment_report_count(p_video_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  new_count integer;
BEGIN
  UPDATE videos SET reports_count = reports_count + 1 WHERE id = p_video_id RETURNING reports_count INTO new_count;
  RETURN new_count;
END;
$$;

GRANT EXECUTE ON FUNCTION increment_report_count(uuid) TO anon, authenticated;
