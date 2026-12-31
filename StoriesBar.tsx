import { useEffect, useState, useCallback } from 'react';
import { Plus } from 'lucide-react';
import { Avatar } from '@/components/ChatScreen';
import { StoryViewer } from '@/components/StoryViewer';
import { loadStoryGroups, loadSeenIds, type StoryGroup } from '@/lib/stories';
import type { ChatPartner } from '@/lib/messages';

interface StoriesBarProps {
  me: ChatPartner;
  onAddStory: () => void;
}

export function StoriesBar({ me, onAddStory }: StoriesBarProps) {
  const [groups, setGroups] = useState<StoryGroup[]>([]);
  const [seenIds, setSeenIds] = useState<Set<string>>(new Set());
  const [openIdx, setOpenIdx] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const g = await loadStoryGroups(me.user_id);
      const seen = await loadSeenIds(me.user_id, g.flatMap((x) => x.stories.map((s) => s.id)));
      setGroups(g);
      setSeenIds(seen);
    } catch {
      setGroups([]);
    } finally {
      setLoaded(true);
    }
  }, [me.user_id]);

  useEffect(() => { refresh(); }, [refresh]);

  const mine = groups.find((g) => g.isMine);
  const others = groups.filter((g) => !g.isMine);

  const ring = (seen: boolean) =>
    seen ? 'bg-neutral-700' : 'bg-gradient-to-tr from-amber-400 via-[#FE2C55] to-[#25F4EE]';

  return (
    <>
      <div className="flex gap-4 overflow-x-auto px-4 py-3 border-b border-neutral-800 shrink-0 [scrollbar-width:none]">
        <div className="flex flex-col items-center gap-1.5 shrink-0 w-[64px]">
          <div className="relative">
            <button
              onClick={() => (mine ? setOpenIdx(groups.indexOf(mine)) : onAddStory())}
              className={`p-[2.5px] rounded-full ${mine ? ring(false) : 'bg-transparent'} active:scale-95 transition-transform`}
              aria-label="قصتك"
            >
              <div className="p-[2px] rounded-full bg-neutral-950">
                <Avatar partner={me} size={56} />
              </div>
            </button>
            <button
              onClick={onAddStory}
              aria-label="إضافة قصة"
              className="absolute -bottom-0.5 -left-0.5 w-6 h-6 rounded-full bg-[#FE2C55] border-2 border-neutral-950 flex items-center justify-center active:scale-90 transition-transform"
            >
              <Plus className="w-3.5 h-3.5 text-white" strokeWidth={3} />
            </button>
          </div>
          <span className="text-white/70 text-[11px] font-medium truncate w-full text-center">قصتك</span>
        </div>

        {others.map((g) => {
          const seen = g.stories.every((s) => seenIds.has(s.id));
          return (
            <button
              key={g.author.user_id}
              onClick={() => setOpenIdx(groups.indexOf(g))}
              className="flex flex-col items-center gap-1.5 shrink-0 w-[64px] animate-fade-in"
            >
              <div className={`p-[2.5px] rounded-full ${ring(seen)} active:scale-95 transition-transform`}>
                <div className="p-[2px] rounded-full bg-neutral-950">
                  <Avatar partner={g.author} size={56} />
                </div>
              </div>
              <span className={`text-[11px] truncate w-full text-center ${seen ? 'text-white/45' : 'text-white font-semibold'}`}>
                {g.author.display_name}
              </span>
            </button>
          );
        })}

        {loaded && others.length === 0 && (
          <p className="self-center text-white/35 text-xs leading-relaxed max-w-[180px]">
            تابع أشخاصًا لتشاهد قصصهم هنا
          </p>
        )}
      </div>

      {openIdx !== null && groups[openIdx] && (
        <StoryViewer
          groups={groups}
          startGroup={openIdx}
          seenIds={seenIds}
          me={me.user_id}
          onSeen={(id) => setSeenIds((prev) => new Set(prev).add(id))}
          onDeleted={(id) => setGroups((prev) => prev
            .map((g) => ({ ...g, stories: g.stories.filter((s) => s.id !== id) }))
            .filter((g) => g.stories.length > 0))}
          onClose={() => { setOpenIdx(null); refresh(); }}
        />
      )}
    </>
  );
}
