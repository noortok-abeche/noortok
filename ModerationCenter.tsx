import { useState, useEffect, useCallback } from 'react';
import { Flag, ShieldAlert, UserX, Check, Trash2, Ban, Loader2, RotateCcw, Play, X } from 'lucide-react';
import type { Video, Report } from '@/lib/types';
import { supabase } from '@/lib/supabase';
import { adminRemoveVideo, adminUnbanUser, MODERATION_NOTE_LABELS } from '@/lib/moderation';

type SubTab = 'reports' | 'flagged' | 'banned';

interface BannedUser {
  user_id: string;
  display_name: string | null;
  phone: string | null;
  banned_at: string | null;
  ban_reason: string | null;
}

interface ReportGroup {
  video: Video;
  reports: Report[];
}

interface ModerationCenterProps {
  onPendingReportsChange: (count: number) => void;
}

const DEFAULT_BAN_REASON = 'نشر محتوى مخالف للآداب العامة';

function formatDate(iso: string | null) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('ar', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function ModerationCenter({ onPendingReportsChange }: ModerationCenterProps) {
  const [sub, setSub] = useState<SubTab>('reports');
  const [groups, setGroups] = useState<ReportGroup[]>([]);
  const [flagged, setFlagged] = useState<Video[]>([]);
  const [banned, setBanned] = useState<BannedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');
  const [banTarget, setBanTarget] = useState<Video | null>(null);
  const [banReason, setBanReason] = useState(DEFAULT_BAN_REASON);
  const [preview, setPreview] = useState<Video | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    const [rep, flg, ban] = await Promise.all([
      supabase.from('reports').select('*, video:videos(*)').eq('status', 'pending').order('created_at', { ascending: false }),
      supabase.from('videos').select('*').eq('status', 'hidden').not('moderation_note', 'is', null).order('moderated_at', { ascending: false }),
      supabase.from('profiles').select('user_id, display_name, phone, banned_at, ban_reason').eq('is_banned', true).order('banned_at', { ascending: false }),
    ]);
    if (rep.error || flg.error || ban.error) {
      console.error('moderation load failed', rep.error ?? flg.error ?? ban.error);
      setLoadError('تعذر تحميل بيانات الإشراف. حاول مرة أخرى.');
      setLoading(false);
      return;
    }
    const map = new Map<string, ReportGroup>();
    for (const r of (rep.data ?? []) as Report[]) {
      if (!r.video) continue;
      const g = map.get(r.video.id) ?? { video: r.video, reports: [] };
      g.reports.push(r);
      map.set(r.video.id, g);
    }
    const list = [...map.values()].sort((a, b) => b.reports.length - a.reports.length);
    setGroups(list);
    setFlagged((flg.data ?? []) as Video[]);
    setBanned((ban.data ?? []) as BannedUser[]);
    onPendingReportsChange((rep.data ?? []).length);
    setLoading(false);
  }, [onPendingReportsChange]);

  useEffect(() => { void load(); }, [load]);

  const run = async (id: string, action: () => Promise<boolean>) => {
    setBusyId(id);
    setActionError('');
    const ok = await action();
    setBusyId(null);
    if (!ok) {
      setActionError('تعذر تنفيذ الإجراء. حاول مرة أخرى.');
      return;
    }
    await load();
  };

  const keepVideo = (video: Video) => run(video.id, async () => {
    const { error: rErr } = await supabase.from('reports').update({ status: 'resolved' }).eq('video_id', video.id).eq('status', 'pending');
    const { error: vErr } = await supabase.from('videos')
      .update({ status: 'approved', moderation_note: null, moderated_at: new Date().toISOString(), reports_count: 0 })
      .eq('id', video.id);
    if (rErr || vErr) console.error('keep video failed', rErr ?? vErr);
    return !rErr && !vErr;
  });

  const removeVideo = (video: Video) => run(video.id, async () => (await adminRemoveVideo(video.id, false)).success);

  const confirmBan = () => {
    if (!banTarget) return;
    const target = banTarget;
    setBanTarget(null);
    void run(target.id, async () => (await adminRemoveVideo(target.id, true, banReason.trim() || DEFAULT_BAN_REASON)).success);
  };

  const unban = (u: BannedUser) => run(u.user_id, async () => (await adminUnbanUser(u.user_id)).success);

  const subTabs: { key: SubTab; label: string; icon: typeof Flag; count: number }[] = [
    { key: 'reports', label: 'البلاغات', icon: Flag, count: groups.length },
    { key: 'flagged', label: 'محجوب تلقائياً', icon: ShieldAlert, count: flagged.length },
    { key: 'banned', label: 'المحظورون', icon: UserX, count: banned.length },
  ];

  const renderVideoCard = (video: Video, extra: React.ReactNode) => {
    const busy = busyId === video.id;
    return (
      <div key={video.id} className="bg-neutral-900 rounded-2xl border border-neutral-800 p-4 flex gap-4">
        <button onClick={() => setPreview(video)} className="relative w-20 h-28 rounded-xl overflow-hidden shrink-0 group bg-neutral-800">
          <img src={video.poster_url || video.image_url} alt="" className="w-full h-full object-cover blur-md group-hover:blur-none transition" />
          <span className="absolute inset-0 flex items-center justify-center bg-black/30">
            <Play className="w-6 h-6 text-white" />
          </span>
        </button>
        <div className="flex-1 min-w-0 flex flex-col">
          <p className="font-semibold text-sm truncate">{video.title}</p>
          <p className="text-white/40 text-xs mb-2">{video.creator} · {formatDate(video.created_at)}</p>
          {video.moderation_note && (
            <span className="self-start mb-2 px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 text-[11px] font-semibold">
              {MODERATION_NOTE_LABELS[video.moderation_note] ?? video.moderation_note}
            </span>
          )}
          {extra}
          <div className="flex flex-wrap gap-2 mt-auto pt-2">
            <button
              onClick={() => keepVideo(video)}
              disabled={busy}
              className="px-3 py-1.5 rounded-lg bg-neutral-800 text-white text-xs font-semibold hover:bg-neutral-700 transition-colors flex items-center gap-1 disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" /> {video.status === 'hidden' ? 'استعادة' : 'إبقاء'}
            </button>
            <button
              onClick={() => removeVideo(video)}
              disabled={busy}
              className="px-3 py-1.5 rounded-lg bg-red-500/15 text-red-400 text-xs font-semibold hover:bg-red-500 hover:text-white transition-colors flex items-center gap-1 disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" /> حذف
            </button>
            {video.user_id && (
              <button
                onClick={() => { setBanTarget(video); setBanReason(DEFAULT_BAN_REASON); }}
                disabled={busy}
                className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 transition-colors flex items-center gap-1 disabled:opacity-50"
              >
                <Ban className="w-3.5 h-3.5" /> حذف وحظر الناشر
              </button>
            )}
            {busy && <Loader2 className="w-4 h-4 animate-spin text-white/50 self-center" />}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold">مركز الإشراف</h2>
        <p className="text-white/40 text-sm mt-1">الفيديوهات تُنشر فوراً. يُحجب أي فيديو تلقائياً عند وجود كلمات مخالفة أو بعد 3 بلاغات من أشخاص مختلفين.</p>
      </div>

      <div className="flex gap-2 overflow-x-auto no-scrollbar">
        {subTabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setSub(t.key)}
            className={`shrink-0 flex items-center gap-2 px-4 py-2 rounded-full text-sm font-semibold transition-colors ${sub === t.key ? 'bg-white text-black' : 'bg-neutral-900 text-white/70 hover:bg-neutral-800'}`}
          >
            <t.icon className="w-4 h-4" />
            {t.label}
            {t.count > 0 && (
              <span className={`px-1.5 rounded-full text-[11px] ${sub === t.key ? 'bg-black/10' : 'bg-red-500 text-white'}`}>{t.count}</span>
            )}
          </button>
        ))}
      </div>

      {actionError && <p className="text-red-400 text-sm">{actionError}</p>}

      {loading ? (
        <div className="flex justify-center py-16"><Loader2 className="w-8 h-8 animate-spin text-white/40" /></div>
      ) : loadError ? (
        <div className="text-center py-12">
          <p className="text-red-400 text-sm mb-3">{loadError}</p>
          <button onClick={() => void load()} className="px-4 py-2 rounded-lg bg-neutral-800 text-sm">إعادة المحاولة</button>
        </div>
      ) : (
        <>
          {sub === 'reports' && (
            groups.length === 0 ? <EmptyState text="لا توجد بلاغات بانتظار المراجعة" /> : (
              <div className="space-y-3">
                {groups.map(({ video, reports }) => renderVideoCard(video, (
                  <div className="space-y-1 mb-1">
                    <p className="text-red-400 text-xs font-bold">{reports.length} بلاغ</p>
                    {reports.slice(0, 3).map((r) => (
                      <p key={r.id} className="text-white/70 text-xs truncate">"{r.reason}" <span className="text-white/30">— {r.reporter}</span></p>
                    ))}
                  </div>
                )))}
              </div>
            )
          )}

          {sub === 'flagged' && (
            flagged.length === 0 ? <EmptyState text="لا يوجد محتوى محجوب" /> : (
              <div className="space-y-3">{flagged.map((v) => renderVideoCard(v, null))}</div>
            )
          )}

          {sub === 'banned' && (
            banned.length === 0 ? <EmptyState text="لا يوجد مستخدمون محظورون" /> : (
              <div className="space-y-3">
                {banned.map((u) => (
                  <div key={u.user_id} className="bg-neutral-900 rounded-2xl border border-neutral-800 p-4 flex items-center gap-4">
                    <div className="w-11 h-11 rounded-full bg-red-500/15 flex items-center justify-center shrink-0">
                      <UserX className="w-5 h-5 text-red-400" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-sm truncate">{u.display_name || 'مستخدم'}</p>
                      <p className="text-white/40 text-xs" dir="ltr">{u.phone}</p>
                      <p className="text-white/50 text-xs mt-0.5 truncate">{u.ban_reason} · {formatDate(u.banned_at)}</p>
                    </div>
                    <button
                      onClick={() => unban(u)}
                      disabled={busyId === u.user_id}
                      className="px-3 py-1.5 rounded-lg bg-neutral-800 text-white text-xs font-semibold hover:bg-neutral-700 flex items-center gap-1 disabled:opacity-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> رفع الحظر
                    </button>
                  </div>
                ))}
              </div>
            )
          )}
        </>
      )}

      {banTarget && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center" onClick={() => setBanTarget(null)}>
          <div className="w-full sm:max-w-md bg-neutral-900 rounded-t-3xl sm:rounded-3xl p-6 border border-neutral-800" onClick={(e) => e.stopPropagation()}>
            <div className="w-12 h-12 rounded-full bg-red-500/15 flex items-center justify-center mb-4">
              <Ban className="w-6 h-6 text-red-400" />
            </div>
            <h3 className="text-lg font-bold mb-1">حذف الفيديو وحظر الناشر؟</h3>
            <p className="text-white/50 text-sm mb-4">سيُحذف هذا الفيديو نهائياً، وتُخفى كل فيديوهات "{banTarget.creator}"، ولن يتمكن من نشر أي محتوى أو تعليق أو بث حتى ترفع الحظر.</p>
            <label className="block text-xs text-white/60 mb-1.5">سبب الحظر</label>
            <input
              value={banReason}
              onChange={(e) => setBanReason(e.target.value)}
              maxLength={300}
              className="w-full bg-neutral-800 rounded-xl px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-red-500 mb-5"
            />
            <div className="flex gap-3">
              <button onClick={() => setBanTarget(null)} className="flex-1 py-3 rounded-xl bg-neutral-800 font-semibold text-sm hover:bg-neutral-700">إلغاء</button>
              <button onClick={confirmBan} className="flex-1 py-3 rounded-xl bg-red-600 font-semibold text-sm hover:bg-red-700">تأكيد الحظر</button>
            </div>
          </div>
        </div>
      )}

      {preview && (
        <div className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4" onClick={() => setPreview(null)}>
          <button className="absolute top-4 left-4 w-10 h-10 rounded-full bg-white/10 flex items-center justify-center" onClick={() => setPreview(null)}>
            <X className="w-5 h-5" />
          </button>
          <div className="max-w-sm w-full max-h-[85vh]" onClick={(e) => e.stopPropagation()}>
            {preview.video_url ? (
              <video src={preview.video_url} controls autoPlay playsInline className="w-full max-h-[85vh] rounded-2xl bg-black" />
            ) : (
              <img src={preview.image_url} alt="" className="w-full max-h-[85vh] object-contain rounded-2xl" />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="text-center py-16">
      <div className="w-14 h-14 rounded-full bg-emerald-500/10 flex items-center justify-center mx-auto mb-3">
        <Check className="w-7 h-7 text-emerald-400" />
      </div>
      <p className="text-white/50 text-sm">{text}</p>
    </div>
  );
}
