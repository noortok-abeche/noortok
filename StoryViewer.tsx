import { useEffect, useRef, useState, useCallback } from 'react';
import { X, Eye, Trash2, Send, Volume2, VolumeX } from 'lucide-react';
import { Avatar } from '@/components/ChatScreen';
import { filterCss } from '@/lib/filters';
import { getOrCreateConversation, sendMessage } from '@/lib/messages';
import {
  markStoryViewed, loadStoryViewers, deleteStory, firstUnseenIndex,
  type StoryGroup, type StoryViewer as Viewer,
} from '@/lib/stories';

interface StoryViewerProps {
  groups: StoryGroup[];
  startGroup: number;
  seenIds: Set<string>;
  me: string;
  onSeen: (storyId: string) => void;
  onDeleted: (storyId: string) => void;
  onClose: () => void;
}

const IMAGE_DURATION = 5000;

function hoursAgo(iso: string) {
  const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return 'الآن';
  if (min < 60) return `${min} د`;
  return `${Math.floor(min / 60)} س`;
}

export function StoryViewer({ groups, startGroup, seenIds, me, onSeen, onDeleted, onClose }: StoryViewerProps) {
  const [groupIdx, setGroupIdx] = useState(startGroup);
  const [storyIdx, setStoryIdx] = useState(() => firstUnseenIndex(groups[startGroup], seenIds));
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [reply, setReply] = useState('');
  const [replyState, setReplyState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [viewers, setViewers] = useState<Viewer[] | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const startRef = useRef(0);
  const elapsedRef = useRef(0);
  const pressRef = useRef(0);

  const group = groups[groupIdx];
  const story = group?.stories[storyIdx];
  const holding = paused || viewers !== null || confirmDelete || reply.length > 0;

  const next = useCallback(() => {
    if (!group) return;
    if (storyIdx < group.stories.length - 1) {
      setStoryIdx((i) => i + 1);
    } else if (groupIdx < groups.length - 1) {
      const ng = groupIdx + 1;
      setGroupIdx(ng);
      setStoryIdx(firstUnseenIndex(groups[ng], seenIds));
    } else {
      onClose();
    }
  }, [group, storyIdx, groupIdx, groups, seenIds, onClose]);

  const prev = useCallback(() => {
    if (storyIdx > 0) setStoryIdx((i) => i - 1);
    else if (groupIdx > 0) {
      setGroupIdx(groupIdx - 1);
      setStoryIdx(0);
    } else {
      elapsedRef.current = 0;
      setProgress(0);
      if (videoRef.current) videoRef.current.currentTime = 0;
    }
  }, [storyIdx, groupIdx]);

  useEffect(() => {
    if (!story) return;
    elapsedRef.current = 0;
    setProgress(0);
    setReplyState('idle');
    if (!group.isMine && !seenIds.has(story.id)) {
      markStoryViewed(story.id);
      onSeen(story.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [story?.id]);

  useEffect(() => {
    if (!story || story.media_type === 'video') return;
    if (holding) return;
    startRef.current = performance.now() - elapsedRef.current;
    let raf = 0;
    const tick = (now: number) => {
      elapsedRef.current = now - startRef.current;
      const p = Math.min(1, elapsedRef.current / IMAGE_DURATION);
      setProgress(p);
      if (p >= 1) next();
      else raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [story, holding, next]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v || story?.media_type !== 'video') return;
    if (holding) v.pause();
    else v.play().catch(() => { v.muted = true; setMuted(true); v.play().catch(() => {}); });
  }, [holding, story]);

  const handleTap = (e: React.MouseEvent<HTMLDivElement>) => {
    if (performance.now() - pressRef.current > 300) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    if (x < rect.width / 3) next();
    else if (x > (rect.width * 2) / 3) prev();
  };

  const openViewers = async () => {
    if (!story) return;
    setViewers([]);
    setViewers(await loadStoryViewers(story.id));
  };

  const handleDelete = async () => {
    if (!story) return;
    const id = story.id;
    if (await deleteStory(id)) {
      setConfirmDelete(false);
      onDeleted(id);
      if (group.stories.length === 1) onClose();
      else if (storyIdx === group.stories.length - 1) setStoryIdx(storyIdx - 1);
    }
  };

  const handleReply = async () => {
    const text = reply.trim();
    if (!text || !story) return;
    setReplyState('sending');
    try {
      const convId = await getOrCreateConversation(me, group.author.user_id);
      await sendMessage(convId, `ردًا على قصتك: ${text}`);
      setReply('');
      setReplyState('sent');
    } catch {
      setReplyState('error');
    }
  };

  if (!group || !story) return null;

  return (
    <div className="fixed inset-0 z-[10001] bg-black flex items-center justify-center animate-fade-in" dir="rtl">
      <div className="relative w-full h-full max-w-md bg-neutral-950 overflow-hidden sm:rounded-3xl sm:h-[calc(100vh-2rem)]">
        <div
          className="absolute inset-0 flex items-center justify-center select-none"
          onClick={handleTap}
          onPointerDown={() => { pressRef.current = performance.now(); setPaused(true); }}
          onPointerUp={() => setPaused(false)}
          onPointerLeave={() => setPaused(false)}
        >
          {story.media_type === 'video' ? (
            <video
              key={story.id}
              ref={videoRef}
              src={story.media_url}
              className="w-full h-full object-contain"
              style={{ filter: filterCss(story.filter_id) }}
              playsInline
              autoPlay
              muted={muted}
              onTimeUpdate={(e) => {
                const v = e.currentTarget;
                if (v.duration) setProgress(v.currentTime / v.duration);
              }}
              onEnded={next}
            />
          ) : (
            <img
              key={story.id}
              src={story.media_url}
              alt=""
              className="w-full h-full object-contain animate-fade-in"
              style={{ filter: filterCss(story.filter_id) }}
              draggable={false}
            />
          )}
          {story.caption && (
            <p
              className="absolute left-6 right-6 top-1/2 -translate-y-1/2 text-center text-2xl font-bold leading-snug pointer-events-none"
              style={{ color: story.caption_color ?? '#ffffff', textShadow: '0 2px 8px rgba(0,0,0,0.6)' }}
            >
              {story.caption}
            </p>
          )}
        </div>

        <div className="absolute top-0 inset-x-0 z-10 bg-gradient-to-b from-black/70 to-transparent pt-3 pb-8 px-3 pointer-events-none">
          <div className="flex gap-1" dir="ltr">
            {group.stories.map((s, i) => (
              <div key={s.id} className="flex-1 h-[3px] rounded-full bg-white/30 overflow-hidden">
                <div
                  className="h-full bg-white"
                  style={{ width: `${i < storyIdx ? 100 : i === storyIdx ? progress * 100 : 0}%` }}
                />
              </div>
            ))}
          </div>
          <div className="flex items-center gap-2.5 mt-3 pointer-events-auto">
            <Avatar partner={group.author} size={34} />
            <p className="text-white text-sm font-bold truncate">{group.isMine ? 'قصتك' : group.author.display_name}</p>
            <span className="text-white/60 text-xs">{hoursAgo(story.created_at)}</span>
            <div className="flex-1" />
            {story.media_type === 'video' && (
              <button onClick={() => setMuted((m) => !m)} aria-label="الصوت" className="p-1.5 text-white">
                {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
              </button>
            )}
            <button onClick={onClose} aria-label="إغلاق" className="p-1.5 text-white">
              <X className="w-6 h-6" />
            </button>
          </div>
        </div>

        <div className="absolute bottom-0 inset-x-0 z-10 bg-gradient-to-t from-black/70 to-transparent px-3 pt-10 pb-[max(16px,env(safe-area-inset-bottom))]">
          {group.isMine ? (
            <div className="flex items-center justify-between">
              <button onClick={openViewers} className="flex items-center gap-2 px-4 py-2 rounded-full bg-white/15 backdrop-blur text-white text-sm font-semibold active:scale-95 transition-transform">
                <Eye className="w-4 h-4" /> المشاهدون
              </button>
              <button onClick={() => setConfirmDelete(true)} aria-label="حذف" className="w-10 h-10 rounded-full bg-white/15 backdrop-blur flex items-center justify-center active:scale-90 transition-transform">
                <Trash2 className="w-4 h-4 text-white" />
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {replyState === 'sent' && <p className="text-center text-xs text-emerald-400 animate-fade-in">تم إرسال ردك في الرسائل</p>}
              {replyState === 'error' && <p className="text-center text-xs text-red-400">تعذر إرسال الرد</p>}
              <div className="flex items-center gap-2">
                <input
                  value={reply}
                  onChange={(e) => setReply(e.target.value.slice(0, 500))}
                  onKeyDown={(e) => e.key === 'Enter' && handleReply()}
                  placeholder={`رد على ${group.author.display_name}...`}
                  className="flex-1 bg-transparent border border-white/40 rounded-full px-4 py-2.5 text-white placeholder-white/60 text-sm outline-none focus:border-white transition-colors"
                />
                <button
                  onClick={handleReply}
                  disabled={!reply.trim() || replyState === 'sending'}
                  aria-label="إرسال"
                  className="w-10 h-10 rounded-full bg-[#FE2C55] flex items-center justify-center disabled:opacity-40 active:scale-90 transition-all"
                >
                  <Send className="w-4 h-4 text-white -scale-x-100" />
                </button>
              </div>
            </div>
          )}
        </div>

        {viewers !== null && (
          <div className="absolute inset-0 z-20 flex flex-col justify-end bg-black/50 animate-fade-in" onClick={() => setViewers(null)}>
            <div className="bg-neutral-900 rounded-t-3xl max-h-[60%] flex flex-col" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between px-4 py-4 border-b border-neutral-800">
                <p className="text-white font-bold flex items-center gap-2"><Eye className="w-4 h-4" /> {viewers.length} مشاهدة</p>
                <button onClick={() => setViewers(null)} aria-label="إغلاق" className="w-8 h-8 rounded-full bg-neutral-800 flex items-center justify-center">
                  <X className="w-4 h-4 text-white" />
                </button>
              </div>
              <div className="overflow-y-auto py-2">
                {viewers.length === 0 ? (
                  <p className="text-center text-white/40 text-sm py-8">لا أحد شاهد هذه القصة بعد</p>
                ) : viewers.map((v) => (
                  <div key={v.viewer.user_id} className="flex items-center gap-3 px-4 py-2.5">
                    <Avatar partner={v.viewer} size={40} />
                    <p className="flex-1 text-white text-sm font-semibold truncate">{v.viewer.display_name}</p>
                    <span className="text-white/40 text-xs">{hoursAgo(v.viewed_at)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {confirmDelete && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/60 px-8 animate-fade-in">
            <div className="bg-neutral-900 rounded-2xl p-5 w-full text-center">
              <p className="text-white font-bold mb-1">حذف هذه القصة؟</p>
              <p className="text-white/50 text-sm mb-5">لن يتمكن أحد من مشاهدتها بعد الآن</p>
              <div className="flex gap-2">
                <button onClick={() => setConfirmDelete(false)} className="flex-1 py-2.5 rounded-xl bg-neutral-800 text-white text-sm font-semibold">إلغاء</button>
                <button onClick={handleDelete} className="flex-1 py-2.5 rounded-xl bg-red-500 text-white text-sm font-bold">حذف</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
