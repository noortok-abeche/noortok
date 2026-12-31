/*
# Add live stream viewer count functions

1. New Functions
- `increment_viewer_count(p_room_id uuid)` — atomically increments viewer_count on live_rooms by 1.
- `decrement_viewer_count(p_room_id uuid)` — atomically decrements viewer_count by 1 (minimum 0).
2. Security
- Callable by `anon, authenticated` — viewers join/leave rooms publicly.
3. Notes
- Fixes the issue where viewer count never updated when viewers joined or left a live stream.
*/

CREATE OR REPLACE FUNCTION increment_viewer_count(p_room_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  UPDATE live_rooms SET viewer_count = viewer_count + 1 WHERE id = p_room_id;
END;
$$;

CREATE OR REPLACE FUNCTION decrement_viewer_count(p_room_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  UPDATE live_rooms SET viewer_count = GREATEST(0, viewer_count - 1) WHERE id = p_room_id;
END;
$$;

GRANT EXECUTE ON FUNCTION increment_viewer_count(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION decrement_viewer_count(uuid) TO anon, authenticated;
