/*
# Create exec_sql function for admin copilot

1. Purpose
The admin AI copilot edge function needs to run arbitrary read-only SQL
queries to analyze platform data. This SECURITY DEFINER function executes
a query and returns the result as JSON. It is restricted to admin users
(is_admin = true) and only allows SELECT / WITH (CTE) queries.

2. Security
- SECURITY DEFINER with fixed search_path = public
- Checks is_admin() before executing — returns error JSON if not admin
- Uses pg_get_querydef is not available, so we rely on the edge function
  to pre-validate the query starts with SELECT or WITH. This function
  additionally strips dangerous keywords as a second layer of defense.
- EXECUTE granted to authenticated only (not anon)
- Returns results as JSON array via json_agg
*/

CREATE OR REPLACE FUNCTION exec_sql(query text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_admin boolean;
  v_normalized text;
  v_result jsonb;
BEGIN
  SELECT is_admin() INTO v_is_admin;
  IF NOT v_is_admin THEN
    RETURN jsonb_build_object('error', 'not_admin');
  END IF;

  v_normalized := lower(regexp_replace(query, '--.*$', '', 'g'));

  -- Reject non-SELECT queries
  IF NOT (v_normalized ~ '^\s*(select|with)') THEN
    RETURN jsonb_build_object('error', 'only_select_allowed');
  END IF;

  -- Reject dangerous keywords
  IF v_normalized ~ '(insert\s+into|update\s+\w|delete\s+from|drop\s+|alter\s+|truncate\s+|create\s+|grant\s+|revoke\s+|copy\s+|pg_read_file|pg_ls_dir|lo_export|lo_import)' THEN
    RETURN jsonb_build_object('error', 'dangerous_keyword_detected');
  END IF;

  -- Execute the query and return results as JSON
  EXECUTE 'SELECT COALESCE(jsonb_agg(row_to_json(t)), ''[]''::jsonb) FROM (' || query || ') t' INTO v_result;

  RETURN v_result;
END;
$$;

GRANT EXECUTE ON FUNCTION exec_sql TO authenticated;
REVOKE EXECUTE ON FUNCTION exec_sql FROM anon;
