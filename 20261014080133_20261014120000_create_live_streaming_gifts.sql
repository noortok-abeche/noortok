/*
# Create live streaming rooms and secure visual gifts

1. New Tables
- `live_rooms` stores active and ended live broadcasts, including the authenticated host, public title, Agora channel name, and lifecycle status.
- `live_gifts` stores the server-owned gift catalog. The initial lion gift costs 100 FCFA and points to the local temporary Lottie animation.
- `live_gift_transactions` records each gift sent during a live room, including sender, recipient host, gift, quantity, and total price.

2. Security
- RLS is enabled on all three tables.
- Authenticated users can read active live rooms and the public gift catalog.
- Hosts can create, update, and end only their own rooms.
- Gift transactions are readable by the sender, recipient host, and room participants through the live room relationship.
- Gift sending is not allowed through direct inserts. The `send_live_gift` SECURITY DEFINER function validates the room, gift, quantity, and balance, then deducts the sender wallet and inserts an immutable transaction atomically.

3. Important Notes
- Wallet balance remains server-controlled; the browser never writes balances.
- All prices are integer FCFA.
- The Agora App ID is a public client identifier. Token generation is handled separately by the `agora-token` Edge Function.
*/

CREATE TABLE IF NOT EXISTS live_rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  host_user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT 'بث مباشر جديد',
  channel_name text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'live' CHECK (status IN ('live', 'ended')),
  viewer_count integer NOT NULL DEFAULT 0 CHECK (viewer_count >= 0),
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz
);

CREATE TABLE IF NOT EXISTS live_gifts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  price_fcfa integer NOT NULL CHECK (price_fcfa > 0),
  animation_url text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS live_gift_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES live_rooms(id) ON DELETE CASCADE,
  gift_id uuid NOT NULL REFERENCES live_gifts(id),
  sender_user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  recipient_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  quantity integer NOT NULL CHECK (quantity > 0 AND quantity <= 20),
  total_price_fcfa integer NOT NULL CHECK (total_price_fcfa > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_live_rooms_status_started ON live_rooms(status, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_live_gift_transactions_room ON live_gift_transactions(room_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_live_gift_transactions_sender ON live_gift_transactions(sender_user_id, created_at DESC);

ALTER TABLE live_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE live_gifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE live_gift_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "read_live_rooms" ON live_rooms;
CREATE POLICY "read_live_rooms" ON live_rooms FOR SELECT TO authenticated USING (status = 'live' OR auth.uid() = host_user_id);
DROP POLICY IF EXISTS "create_own_live_rooms" ON live_rooms;
CREATE POLICY "create_own_live_rooms" ON live_rooms FOR INSERT TO authenticated WITH CHECK (auth.uid() = host_user_id);
DROP POLICY IF EXISTS "update_own_live_rooms" ON live_rooms;
CREATE POLICY "update_own_live_rooms" ON live_rooms FOR UPDATE TO authenticated USING (auth.uid() = host_user_id) WITH CHECK (auth.uid() = host_user_id);
DROP POLICY IF EXISTS "delete_own_live_rooms" ON live_rooms;
CREATE POLICY "delete_own_live_rooms" ON live_rooms FOR DELETE TO authenticated USING (auth.uid() = host_user_id);

DROP POLICY IF EXISTS "read_active_live_gifts" ON live_gifts;
CREATE POLICY "read_active_live_gifts" ON live_gifts FOR SELECT TO authenticated USING (is_active = true);
DROP POLICY IF EXISTS "read_room_gift_transactions" ON live_gift_transactions;
CREATE POLICY "read_room_gift_transactions" ON live_gift_transactions FOR SELECT TO authenticated USING (
  auth.uid() = sender_user_id OR auth.uid() = recipient_user_id OR EXISTS (
    SELECT 1 FROM live_rooms WHERE live_rooms.id = live_gift_transactions.room_id AND live_rooms.status = 'live'
  )
);

INSERT INTO live_gifts (slug, name, price_fcfa, animation_url)
VALUES ('lion', 'الأسد', 100, '/lottie/lion-gift.json')
ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, price_fcfa = EXCLUDED.price_fcfa, animation_url = EXCLUDED.animation_url;

CREATE OR REPLACE FUNCTION send_live_gift(p_room_id uuid, p_gift_id uuid, p_quantity integer DEFAULT 1)
RETURNS live_gift_transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room live_rooms;
  v_gift live_gifts;
  v_transaction live_gift_transactions;
  v_total integer;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_quantity IS NULL OR p_quantity < 1 OR p_quantity > 20 THEN RAISE EXCEPTION 'Invalid quantity'; END IF;

  SELECT * INTO v_room FROM live_rooms WHERE id = p_room_id AND status = 'live';
  IF NOT FOUND THEN RAISE EXCEPTION 'Live room unavailable'; END IF;
  SELECT * INTO v_gift FROM live_gifts WHERE id = p_gift_id AND is_active = true;
  IF NOT FOUND THEN RAISE EXCEPTION 'Gift unavailable'; END IF;
  v_total := v_gift.price_fcfa * p_quantity;

  UPDATE wallets SET balance = balance - v_total, updated_at = now()
  WHERE user_id = auth.uid() AND balance >= v_total;
  IF NOT FOUND THEN RAISE EXCEPTION 'Insufficient balance'; END IF;

  INSERT INTO wallet_transactions (user_id, type, amount, description)
  VALUES (auth.uid(), 'reward', -v_total, 'إرسال هدية الأسد في البث المباشر');

  INSERT INTO live_gift_transactions (room_id, gift_id, sender_user_id, recipient_user_id, quantity, total_price_fcfa)
  VALUES (v_room.id, v_gift.id, auth.uid(), v_room.host_user_id, p_quantity, v_total)
  RETURNING * INTO v_transaction;

  RETURN v_transaction;
END;
$$;

REVOKE ALL ON FUNCTION send_live_gift(uuid, uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION send_live_gift(uuid, uuid, integer) TO authenticated;
