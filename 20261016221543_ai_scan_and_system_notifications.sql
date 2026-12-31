/*
# AI video scanning fields + automatic system notifications

1. Modified tables
- `videos`
  - `ai_scanned_at` (timestamptz): when the AI content scan claimed this video. A video is scanned at most once.
  - `ai_scan_categories` (text[]): the categories the AI flagged (empty when clean).
  - A BEFORE INSERT trigger clears both fields, so a publisher can never pre-mark a video as "already scanned".
- `notifications`
  - Clients may now only update the `read` column.
  - A RESTRICTIVE insert policy blocks clients from creating system-type notifications
    (topup/withdrawal results, moderation, bans) so nobody can forge them.

2. New triggers (server-side notifications)
- `topup_requests`: when status changes from pending to approved/rejected the owner is notified.
- `withdrawal_requests`: same for withdrawal requests.
- `videos`: when a video becomes hidden with a moderation note, the owner is notified.
- `profiles`: when an account is banned or unbanned, the user is notified.

3. Security
- Trigger functions are SECURITY DEFINER with a fixed search_path; EXECUTE is revoked from client roles.
*/

ALTER TABLE public.videos ADD COLUMN IF NOT EXISTS ai_scanned_at timestamptz;
ALTER TABLE public.videos ADD COLUMN IF NOT EXISTS ai_scan_categories text[];

CREATE OR REPLACE FUNCTION public.reset_video_ai_fields()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.ai_scanned_at := NULL;
  NEW.ai_scan_categories := NULL;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS reset_video_ai_fields_trg ON public.videos;
CREATE TRIGGER reset_video_ai_fields_trg BEFORE INSERT ON public.videos
FOR EACH ROW EXECUTE FUNCTION public.reset_video_ai_fields();

-- Notifications: clients only toggle read; system types are server-only
REVOKE UPDATE ON public.notifications FROM anon, authenticated;
GRANT UPDATE (read) ON public.notifications TO authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.notifications FROM anon;

DROP POLICY IF EXISTS "block_client_system_notifications" ON public.notifications;
CREATE POLICY "block_client_system_notifications" ON public.notifications
AS RESTRICTIVE FOR INSERT TO authenticated
WITH CHECK (
  type NOT IN ('system','topup_approved','topup_rejected','withdrawal_approved','withdrawal_rejected','video_hidden','account_banned','account_unbanned')
);

CREATE OR REPLACE FUNCTION public.notify_topup_result()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF OLD.status = 'pending' AND NEW.status = 'approved' THEN
    INSERT INTO notifications (user_id, type, text, read)
    VALUES (NEW.user_id, 'topup_approved', 'تم قبول طلب شحن رصيدك بمبلغ ' || NEW.amount || ' فرنك، وأضيف المبلغ إلى محفظتك.', false);
  ELSIF OLD.status = 'pending' AND NEW.status = 'rejected' THEN
    INSERT INTO notifications (user_id, type, text, read)
    VALUES (NEW.user_id, 'topup_rejected', 'تم رفض طلب شحن رصيدك بمبلغ ' || NEW.amount || ' فرنك'
      || COALESCE('. السبب: ' || NULLIF(left(NEW.reject_reason, 300), ''), '.'), false);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS notify_topup_result_trg ON public.topup_requests;
CREATE TRIGGER notify_topup_result_trg AFTER UPDATE OF status ON public.topup_requests
FOR EACH ROW EXECUTE FUNCTION public.notify_topup_result();

CREATE OR REPLACE FUNCTION public.notify_withdrawal_result()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF OLD.status = 'pending' AND NEW.status = 'approved' THEN
    INSERT INTO notifications (user_id, type, text, read)
    VALUES (NEW.user_id, 'withdrawal_approved', 'تم قبول طلب السحب بمبلغ ' || NEW.amount || ' فرنك وسيصلك على رقمك قريباً.', false);
  ELSIF OLD.status = 'pending' AND NEW.status = 'rejected' THEN
    INSERT INTO notifications (user_id, type, text, read)
    VALUES (NEW.user_id, 'withdrawal_rejected', 'تم رفض طلب السحب بمبلغ ' || NEW.amount || ' فرنك وأعيد المبلغ إلى محفظتك'
      || COALESCE('. السبب: ' || NULLIF(left(NEW.reject_reason, 300), ''), '.'), false);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS notify_withdrawal_result_trg ON public.withdrawal_requests;
CREATE TRIGGER notify_withdrawal_result_trg AFTER UPDATE OF status ON public.withdrawal_requests
FOR EACH ROW EXECUTE FUNCTION public.notify_withdrawal_result();

CREATE OR REPLACE FUNCTION public.notify_video_hidden()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.user_id IS NOT NULL AND NEW.status = 'hidden' AND NEW.moderation_note IS NOT NULL
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'hidden' OR OLD.moderation_note IS DISTINCT FROM NEW.moderation_note)
     AND NEW.moderation_note <> 'owner_banned' THEN
    INSERT INTO notifications (user_id, type, video_id, text, read)
    VALUES (NEW.user_id, 'video_hidden', NEW.id,
      'تم إخفاء فيديوك "' || left(COALESCE(NEW.title, ''), 60) || '" مؤقتاً لمراجعته لاحتمال مخالفته لإرشادات المجتمع.', false);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS notify_video_hidden_trg ON public.videos;
CREATE TRIGGER notify_video_hidden_trg AFTER INSERT OR UPDATE OF status, moderation_note ON public.videos
FOR EACH ROW EXECUTE FUNCTION public.notify_video_hidden();

CREATE OR REPLACE FUNCTION public.notify_ban_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF COALESCE(OLD.is_banned, false) = false AND NEW.is_banned = true THEN
    INSERT INTO notifications (user_id, type, text, read)
    VALUES (NEW.user_id, 'account_banned', 'تم إيقاف حسابك عن النشر'
      || COALESCE('. السبب: ' || NULLIF(left(NEW.ban_reason, 300), ''), '.'), false);
  ELSIF OLD.is_banned = true AND COALESCE(NEW.is_banned, false) = false THEN
    INSERT INTO notifications (user_id, type, text, read)
    VALUES (NEW.user_id, 'account_unbanned', 'تم رفع الإيقاف عن حسابك، يمكنك النشر مجدداً.', false);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS notify_ban_change_trg ON public.profiles;
CREATE TRIGGER notify_ban_change_trg AFTER UPDATE OF is_banned ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.notify_ban_change();

REVOKE EXECUTE ON FUNCTION public.notify_topup_result() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.notify_withdrawal_result() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.notify_video_hidden() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.notify_ban_change() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.reset_video_ai_fields() FROM PUBLIC, anon, authenticated;
