/*
# Enable realtime gift announcements

1. Realtime
- Adds `live_gift_transactions` to the Supabase realtime publication.
- Viewers currently inside an active room can receive new gift events immediately.

2. Security
- This changes delivery only. Existing RLS policies continue to control which authenticated users can read gift transactions.
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_rel pr
    JOIN pg_class c ON c.oid = pr.prrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE pr.prpubid = (SELECT oid FROM pg_publication WHERE pubname = 'supabase_realtime')
      AND n.nspname = 'public'
      AND c.relname = 'live_gift_transactions'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.live_gift_transactions;
  END IF;
END $$;
