import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Search, Users, ShieldCheck, Ban, Wallet as WalletIcon, X, Loader2, Phone,
  Video as VideoIcon, UserCheck, Crown, Pencil, Plus, Minus, RotateCcw, Calendar, KeyRound,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import {
  adminListUsers, adminUpdateUserProfile, adminSetUserAdmin, adminAdjustBalance,
  adminBanUser, adminUnbanUser, type AdminUserRow,
} from '@/lib/moderation';

type Filter = 'all' | 'admins' | 'banned';

const ERROR_LABELS: Record<string, string> = {
  invalid_target: 'لا يمكنك تنفيذ هذا الإجراء على حسابك.',
  target_is_admin: 'لا يمكن حظر مسؤول. أزل صلاحية المسؤول أولاً.',
  target_is_banned: 'لا يمكن ترقية مستخدم محظور.',
  insufficient_balance: 'الرصيد لا يكفي للخصم.',
  invalid_amount: 'أدخل مبلغاً صحيحاً.',
  name_required: 'الاسم مطلوب.',
  not_found: 'المستخدم غير موجود.',
};

function errorText(code?: string) {
  return (code && ERROR_LABELS[code]) || 'تعذر تنفيذ الإجراء. حاول مرة أخرى.';
}

function Avatar({ user, size }: { user: AdminUserRow; size: string }) {
  return (
    <div className={`${size} rounded-full bg-neutral-800 overflow-hidden shrink-0 flex items-center justify-center text-white/60 font-bold`}>
      {user.avatar_url
        ? <img src={user.avatar_url} alt="" className="w-full h-full object-cover" />
        : (user.display_name || '?').charAt(0)}
    </div>
  );
}

export function UsersManager() {
  const { session } = useAuth();
  const myId = session?.user.id;
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const load = useCallback(async (term: string) => {
    setLoading(true);
    setLoadError(false);
    try {
      setUsers(await adminListUsers(term.trim()));
    } catch (e) {
      console.error('admin_list_users failed', e);
      setLoadError(true);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => load(search), 300);
    return () => clearTimeout(t);
  }, [search, load]);

  const counts = useMemo(() => ({
    all: users.length,
    admins: users.filter((u) => u.is_admin).length,
    banned: users.filter((u) => u.is_banned).length,
  }), [users]);

  const visible = users.filter((u) => (filter === 'admins' ? u.is_admin : filter === 'banned' ? u.is_banned : true));
  const selected = users.find((u) => u.user_id === selectedId) ?? null;

  const patchUser = (id: string, patch: Partial<AdminUserRow>) =>
    setUsers((prev) => prev.map((u) => (u.user_id === id ? { ...u, ...patch } : u)));

  const filters: { key: Filter; label: string; icon: typeof Users }[] = [
    { key: 'all', label: 'الكل', icon: Users },
    { key: 'admins', label: 'المسؤولون', icon: Crown },
    { key: 'banned', label: 'المحظورون', icon: Ban },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h2 className="text-2xl font-bold">إدارة المستخدمين</h2>
          <p className="text-white/40 text-sm mt-1">عرض جميع الحسابات والتحكم الكامل بها</p>
        </div>
      </div>

      <div className="relative">
        <Search className="w-4 h-4 text-white/40 absolute right-4 top-1/2 -translate-y-1/2" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="ابحث بالاسم أو رقم الهاتف"
          className="w-full bg-neutral-900 border border-neutral-800 rounded-xl pr-11 pl-4 py-3 text-sm outline-none focus:border-emerald-500 transition-colors placeholder:text-white/30"
        />
      </div>

      <div className="flex gap-2 overflow-x-auto">
        {filters.map((f) => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-semibold whitespace-nowrap transition-colors ${
              filter === f.key ? 'bg-emerald-500 text-white' : 'bg-neutral-900 border border-neutral-800 text-white/60 hover:text-white'
            }`}
          >
            <f.icon className="w-4 h-4" />
            {f.label}
            <span className={`px-1.5 rounded-full text-xs ${filter === f.key ? 'bg-white/20' : 'bg-neutral-800'}`}>{counts[f.key]}</span>
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex justify-center py-16"><Loader2 className="w-8 h-8 text-emerald-400 animate-spin" /></div>
      ) : loadError ? (
        <div className="text-center py-12">
          <p className="text-red-400 text-sm mb-3">تعذر تحميل المستخدمين.</p>
          <button onClick={() => load(search)} className="px-4 py-2 rounded-lg bg-neutral-800 text-sm hover:bg-neutral-700 inline-flex items-center gap-2">
            <RotateCcw className="w-4 h-4" /> إعادة المحاولة
          </button>
        </div>
      ) : visible.length === 0 ? (
        <p className="text-white/40 text-center py-12">لا يوجد مستخدمون</p>
      ) : (
        <div className="space-y-2">
          {visible.map((u) => (
            <button
              key={u.user_id}
              onClick={() => setSelectedId(u.user_id)}
              className="w-full flex items-center gap-3 bg-neutral-900 hover:bg-neutral-800/80 border border-neutral-800 hover:border-neutral-700 rounded-2xl p-3 text-right transition-all"
            >
              <Avatar user={u} size="w-12 h-12" />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <p className="font-semibold text-sm truncate">{u.display_name}</p>
                  {u.is_admin && <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-400">مسؤول</span>}
                  {u.is_banned && <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-500/20 text-red-400">محظور</span>}
                  {u.user_id === myId && <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/20 text-sky-400">أنت</span>}
                </div>
                <p className="text-white/40 text-xs font-mono mt-0.5" dir="ltr">{u.phone || '—'}</p>
              </div>
              <div className="hidden sm:flex items-center gap-4 text-xs text-white/50">
                <span className="flex items-center gap-1"><VideoIcon className="w-3.5 h-3.5" />{u.videos_count}</span>
                <span className="flex items-center gap-1"><UserCheck className="w-3.5 h-3.5" />{u.followers_count}</span>
              </div>
              <div className="text-left shrink-0">
                <p className="text-emerald-400 text-sm font-bold">{u.balance.toLocaleString('fr-FR')}</p>
                <p className="text-white/30 text-[10px]">FCFA</p>
              </div>
            </button>
          ))}
        </div>
      )}

      {selected && (
        <UserDrawer
          key={selected.user_id}
          user={selected}
          isSelf={selected.user_id === myId}
          onClose={() => setSelectedId(null)}
          onChange={(patch) => patchUser(selected.user_id, patch)}
        />
      )}
    </div>
  );
}

function UserDrawer({ user, isSelf, onClose, onChange }: {
  user: AdminUserRow;
  isSelf: boolean;
  onClose: () => void;
  onChange: (patch: Partial<AdminUserRow>) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [name, setName] = useState(user.display_name);
  const [bio, setBio] = useState(user.bio ?? '');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [banReason, setBanReason] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const run = async (key: string, action: () => Promise<{ success: boolean; error?: string; [k: string]: unknown }>, onOk: (res: Record<string, unknown>) => void, okText: string) => {
    setBusy(key);
    setMessage(null);
    const res = await action();
    setBusy(null);
    if (!res.success) {
      setMessage({ ok: false, text: errorText(res.error) });
      return;
    }
    onOk(res);
    setMessage({ ok: true, text: okText });
  };

  const saveProfile = (removeAvatar: boolean) => run(
    removeAvatar ? 'avatar' : 'profile',
    () => adminUpdateUserProfile(user.user_id, name, bio, removeAvatar),
    () => onChange({ display_name: name.trim(), bio: bio.trim() || null, ...(removeAvatar ? { avatar_url: null } : {}) }),
    removeAvatar ? 'تم حذف الصورة.' : 'تم حفظ الملف الشخصي.',
  );

  const adjust = (sign: 1 | -1) => {
    const value = Math.floor(Number(amount));
    if (!value || value <= 0) {
      setMessage({ ok: false, text: errorText('invalid_amount') });
      return;
    }
    run(
      sign > 0 ? 'add' : 'sub',
      () => adminAdjustBalance(user.user_id, sign * value, note),
      (res) => { onChange({ balance: Number(res.balance) }); setAmount(''); setNote(''); },
      sign > 0 ? 'تمت إضافة الرصيد.' : 'تم خصم الرصيد.',
    );
  };

  const toggleAdmin = () => {
    const make = !user.is_admin;
    if (!window.confirm(make ? `منح "${user.display_name}" صلاحيات المسؤول الكاملة؟` : `إزالة صلاحيات المسؤول من "${user.display_name}"؟`)) return;
    run('admin', () => adminSetUserAdmin(user.user_id, make), () => onChange({ is_admin: make }), make ? 'أصبح المستخدم مسؤولاً.' : 'تمت إزالة صلاحيات المسؤول.');
  };

  const toggleBan = () => {
    if (user.is_banned) {
      run('ban', () => adminUnbanUser(user.user_id), () => onChange({ is_banned: false, ban_reason: null }), 'تم رفع الحظر. المحتوى المخفي يبقى مخفياً حتى تعيد اعتماده.');
      return;
    }
    if (!window.confirm(`حظر "${user.display_name}"؟ سيتم إخفاء جميع فيديوهاته وحذف قصصه وإيقاف بثه المباشر.`)) return;
    const reason = banReason.trim() || 'مخالفة شروط الاستخدام';
    run('ban', () => adminBanUser(user.user_id, reason), () => onChange({ is_banned: true, ban_reason: reason }), 'تم حظر المستخدم.');
  };

  const sendPasswordReset = () => {
    if (!window.confirm(`إرسال رمز استعادة كلمة المرور عبر SMS إلى "${user.display_name}"؟ سيصل رمز إلى رقم هاتفه.`)) return;
    run(
      'reset',
      async () => {
        const { data, error } = await supabase.functions.invoke('reset-password', {
          body: { action: 'admin_request', user_id: user.user_id },
        });
        if (error) return { success: false, error: 'request_failed' };
        if (data?.error === 'no_phone') return { success: false, error: 'not_found' };
        if (data?.error) return { success: false, error: 'request_failed' };
        return { success: true, dev_code: data?.dev_code };
      },
      () => {},
      'تم إرسال رمز استعادة كلمة المرور عبر SMS.',
    );
  };

  const inputCls = 'w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2.5 text-sm outline-none focus:border-emerald-500 transition-colors placeholder:text-white/30';

  return (
    <div className="fixed inset-0 z-50 flex justify-start" dir="rtl">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <aside className="relative w-full max-w-md h-full bg-neutral-900 border-l border-neutral-800 overflow-y-auto mr-auto shadow-2xl">
        <div className="sticky top-0 z-10 bg-neutral-900/95 backdrop-blur border-b border-neutral-800 px-5 py-4 flex items-center justify-between">
          <h3 className="font-bold">تفاصيل المستخدم</h3>
          <button onClick={onClose} className="w-9 h-9 rounded-full bg-neutral-800 hover:bg-neutral-700 flex items-center justify-center transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          <div className="flex items-center gap-4">
            <Avatar user={user} size="w-16 h-16 text-xl" />
            <div className="min-w-0">
              <p className="font-bold text-lg truncate">{user.display_name}</p>
              <p className="text-white/50 text-xs flex items-center gap-1 mt-1" dir="ltr"><Phone className="w-3 h-3" />{user.phone || '—'}</p>
              <p className="text-white/40 text-xs flex items-center gap-1 mt-1"><Calendar className="w-3 h-3" />انضم {new Date(user.created_at).toLocaleDateString('ar')}</p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {[
              { label: 'الرصيد', value: user.balance.toLocaleString('fr-FR'), icon: WalletIcon, cls: 'text-emerald-400' },
              { label: 'الفيديوهات', value: user.videos_count, icon: VideoIcon, cls: 'text-sky-400' },
              { label: 'المتابعون', value: user.followers_count, icon: UserCheck, cls: 'text-amber-400' },
            ].map((s) => (
              <div key={s.label} className="bg-neutral-950 rounded-xl border border-neutral-800 p-3 text-center">
                <s.icon className={`w-4 h-4 mx-auto mb-1 ${s.cls}`} />
                <p className="font-bold text-sm">{s.value}</p>
                <p className="text-white/40 text-[10px]">{s.label}</p>
              </div>
            ))}
          </div>

          {user.is_banned && (
            <div className="bg-red-500/10 border border-red-500/20 rounded-xl px-3 py-2 text-xs text-red-300">
              محظور{user.ban_reason ? ` — ${user.ban_reason}` : ''}
            </div>
          )}

          {message && (
            <div className={`rounded-xl px-3 py-2 text-xs ${message.ok ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/20' : 'bg-red-500/10 text-red-300 border border-red-500/20'}`}>
              {message.text}
            </div>
          )}

          <section className="space-y-2">
            <h4 className="text-sm font-semibold text-white/70 flex items-center gap-2"><Pencil className="w-4 h-4" />الملف الشخصي</h4>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={50} placeholder="الاسم" className={inputCls} />
            <textarea value={bio} onChange={(e) => setBio(e.target.value)} maxLength={300} rows={2} placeholder="النبذة" className={inputCls} />
            <div className="flex gap-2">
              <button onClick={() => saveProfile(false)} disabled={!!busy} className="flex-1 px-3 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-semibold disabled:opacity-50 flex items-center justify-center gap-1">
                {busy === 'profile' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}حفظ
              </button>
              {user.avatar_url && (
                <button onClick={() => saveProfile(true)} disabled={!!busy} className="px-3 py-2 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-xs font-semibold disabled:opacity-50">
                  حذف الصورة
                </button>
              )}
            </div>
          </section>

          <section className="space-y-2">
            <h4 className="text-sm font-semibold text-white/70 flex items-center gap-2"><WalletIcon className="w-4 h-4" />تعديل الرصيد</h4>
            <input type="number" min={1} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="المبلغ (FCFA)" className={inputCls} dir="ltr" />
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="السبب (يظهر في سجل المستخدم)" className={inputCls} />
            <div className="flex gap-2">
              <button onClick={() => adjust(1)} disabled={!!busy} className="flex-1 px-3 py-2 rounded-lg bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500 hover:text-white text-xs font-semibold disabled:opacity-50 flex items-center justify-center gap-1 transition-colors">
                {busy === 'add' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}إضافة
              </button>
              <button onClick={() => adjust(-1)} disabled={!!busy} className="flex-1 px-3 py-2 rounded-lg bg-orange-500/20 text-orange-300 hover:bg-orange-500 hover:text-white text-xs font-semibold disabled:opacity-50 flex items-center justify-center gap-1 transition-colors">
                {busy === 'sub' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Minus className="w-3.5 h-3.5" />}خصم
              </button>
            </div>
          </section>

          {isSelf ? (
            <p className="text-white/40 text-xs text-center py-2">لا يمكنك تغيير صلاحياتك أو حظر حسابك.</p>
          ) : (
            <>
              <section className="space-y-2">
                <h4 className="text-sm font-semibold text-white/70 flex items-center gap-2"><KeyRound className="w-4 h-4" />كلمة المرور</h4>
                <button onClick={sendPasswordReset} disabled={!!busy} className="w-full px-3 py-2.5 rounded-lg bg-sky-500/15 text-sky-300 hover:bg-sky-500 hover:text-white text-xs font-semibold disabled:opacity-50 flex items-center justify-center gap-1 transition-colors">
                  {busy === 'reset' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <KeyRound className="w-3.5 h-3.5" />}
                  إرسال رمز استعادة كلمة المرور
                </button>
                <p className="text-white/40 text-[11px]">سيصل رمز إلى 6 أرقام إلى هاتف المستخدم. سيتعين عليه إدخاله مع كلمة مرور جديدة من شاشة تسجيل الدخول.</p>
              </section>

              <section className="space-y-2">
                <h4 className="text-sm font-semibold text-white/70 flex items-center gap-2"><ShieldCheck className="w-4 h-4" />الصلاحيات</h4>
                <button onClick={toggleAdmin} disabled={!!busy} className="w-full px-3 py-2.5 rounded-lg bg-amber-500/15 text-amber-300 hover:bg-amber-500 hover:text-white text-xs font-semibold disabled:opacity-50 flex items-center justify-center gap-1 transition-colors">
                  {busy === 'admin' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Crown className="w-3.5 h-3.5" />}
                  {user.is_admin ? 'إزالة صلاحيات المسؤول' : 'ترقية إلى مسؤول'}
                </button>
              </section>

              <section className="space-y-2">
                <h4 className="text-sm font-semibold text-white/70 flex items-center gap-2"><Ban className="w-4 h-4" />الحظر</h4>
                {!user.is_banned && (
                  <input value={banReason} onChange={(e) => setBanReason(e.target.value)} maxLength={300} placeholder="سبب الحظر" className={inputCls} />
                )}
                <button
                  onClick={toggleBan}
                  disabled={!!busy || (!user.is_banned && user.is_admin)}
                  className={`w-full px-3 py-2.5 rounded-lg text-xs font-semibold disabled:opacity-50 flex items-center justify-center gap-1 transition-colors ${
                    user.is_banned ? 'bg-neutral-800 hover:bg-neutral-700 text-white' : 'bg-red-600 hover:bg-red-700 text-white'
                  }`}
                >
                  {busy === 'ban' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {user.is_banned ? 'رفع الحظر' : 'حظر المستخدم'}
                </button>
                {!user.is_banned && user.is_admin && <p className="text-white/40 text-[11px]">أزل صلاحية المسؤول أولاً لتتمكن من الحظر.</p>}
              </section>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
