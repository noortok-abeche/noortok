/*
# Direct messages (private 1-to-1 chat)

1. New Tables
- `conversations`: one row per pair of users
  - `id` uuid pk
  - `user_a`, `user_b` uuid (auth.users) - stored ordered (user_a < user_b) so a pair is unique
  - `last_message` text, `last_message_at` timestamptz, `last_sender_id` uuid - maintained by trigger
  - `created_at`
- `messages`
  - `id` uuid pk
  - `conversation_id` uuid fk -> conversations
  - `sender_id` uuid default auth.uid()
  - `body` text (1..2000 chars)
  - `read_at` timestamptz null
  - `created_at`

2. Security
- RLS on both tables; only the two participants can read a conversation or its messages.
- Users can only send messages as themselves, into conversations they belong to.
- Only the recipient can mark a message read; column privilege restricts client updates to `read_at`.
- Senders can delete their own messages. Participants can delete a conversation.
- Conversation summary columns are written only by a SECURITY DEFINER trigger (client UPDATE revoked).

3. Notes
1. `messages` added to realtime publication for live chat.
*/

CREATE TABLE IF NOT EXISTS conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_a uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  user_b uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  last_message text,
  last_message_at timestamptz DEFAULT now(),
  last_sender_id uuid,
  created_at timestamptz DEFAULT now(),
  CONSTRAINT conversations_ordered CHECK (user_a < user_b),
  CONSTRAINT conversations_pair_unique UNIQUE (user_a, user_b)
);

CREATE INDEX IF NOT EXISTS conversations_user_a_idx ON conversations(user_a, last_message_at DESC);
CREATE INDEX IF NOT EXISTS conversations_user_b_idx ON conversations(user_b, last_message_at DESC);

CREATE TABLE IF NOT EXISTS messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  read_at timestamptz,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS messages_conversation_idx ON messages(conversation_id, created_at);
CREATE INDEX IF NOT EXISTS messages_unread_idx ON messages(conversation_id) WHERE read_at IS NULL;

ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_conversations" ON conversations;
CREATE POLICY "select_own_conversations" ON conversations FOR SELECT
  TO authenticated USING (auth.uid() = user_a OR auth.uid() = user_b);

DROP POLICY IF EXISTS "insert_own_conversations" ON conversations;
CREATE POLICY "insert_own_conversations" ON conversations FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = user_a OR auth.uid() = user_b);

DROP POLICY IF EXISTS "delete_own_conversations" ON conversations;
CREATE POLICY "delete_own_conversations" ON conversations FOR DELETE
  TO authenticated USING (auth.uid() = user_a OR auth.uid() = user_b);

REVOKE UPDATE ON conversations FROM anon, authenticated;

DROP POLICY IF EXISTS "select_conversation_messages" ON messages;
CREATE POLICY "select_conversation_messages" ON messages FOR SELECT
  TO authenticated USING (
    EXISTS (SELECT 1 FROM conversations c WHERE c.id = messages.conversation_id
      AND (c.user_a = auth.uid() OR c.user_b = auth.uid()))
  );

DROP POLICY IF EXISTS "insert_own_messages" ON messages;
CREATE POLICY "insert_own_messages" ON messages FOR INSERT
  TO authenticated WITH CHECK (
    sender_id = auth.uid() AND read_at IS NULL AND
    EXISTS (SELECT 1 FROM conversations c WHERE c.id = messages.conversation_id
      AND (c.user_a = auth.uid() OR c.user_b = auth.uid()))
  );

DROP POLICY IF EXISTS "recipient_marks_read" ON messages;
CREATE POLICY "recipient_marks_read" ON messages FOR UPDATE
  TO authenticated
  USING (
    sender_id <> auth.uid() AND
    EXISTS (SELECT 1 FROM conversations c WHERE c.id = messages.conversation_id
      AND (c.user_a = auth.uid() OR c.user_b = auth.uid()))
  )
  WITH CHECK (
    sender_id <> auth.uid() AND
    EXISTS (SELECT 1 FROM conversations c WHERE c.id = messages.conversation_id
      AND (c.user_a = auth.uid() OR c.user_b = auth.uid()))
  );

DROP POLICY IF EXISTS "delete_own_messages" ON messages;
CREATE POLICY "delete_own_messages" ON messages FOR DELETE
  TO authenticated USING (sender_id = auth.uid());

REVOKE UPDATE ON messages FROM anon, authenticated;
GRANT UPDATE (read_at) ON messages TO authenticated;
REVOKE ALL ON conversations, messages FROM anon;

CREATE OR REPLACE FUNCTION update_conversation_on_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE conversations
     SET last_message = left(NEW.body, 200),
         last_message_at = NEW.created_at,
         last_sender_id = NEW.sender_id
   WHERE id = NEW.conversation_id;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION update_conversation_on_message() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS messages_update_conversation ON messages;
CREATE TRIGGER messages_update_conversation
  AFTER INSERT ON messages
  FOR EACH ROW EXECUTE FUNCTION update_conversation_on_message();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'messages'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE messages;
  END IF;
END $$;
