import { useEffect, useRef, useState } from 'react';
import { X, Search, Play, Pause, Check, Music, Upload, Loader2 } from 'lucide-react';
import { listSounds, uploadSound, type Sound } from '@/lib/sounds';

const RED = '#FE2C55';

interface SoundPickerProps {
  userId: string;
  selectedId: string | null;
  onSelect: (sound: Sound | null) => void;
  onClose: () => void;
}

export function SoundPicker({ userId, selectedId, onSelect, onClose }: SoundPickerProps) {
  const [tab, setTab] = useState<'library' | 'add'>('library');
  const [query, setQuery] = useState('');
  const [sounds, setSounds] = useState<Sound[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const t = setTimeout(() => {
      listSounds(query)
        .then((rows) => { if (!cancelled) { setSounds(rows); setLoadError(false); } })
        .catch((e) => { console.error('sounds load failed', e); if (!cancelled) setLoadError(true); })
        .finally(() => { if (!cancelled) setLoading(false); });
    }, 250);
    return () => { cancelled = true; clearTimeout(t); };
  }, [query]);

  useEffect(() => () => { audioRef.current?.pause(); }, []);

  const togglePreview = (sound: Sound) => {
    if (playingId === sound.id) {
      audioRef.current?.pause();
      setPlayingId(null);
      return;
    }
    audioRef.current?.pause();
    const audio = new Audio(sound.audio_url);
    audio.onended = () => setPlayingId(null);
    audio.play().catch(() => setPlayingId(null));
    audioRef.current = audio;
    setPlayingId(sound.id);
  };

  const choose = (sound: Sound | null) => {
    audioRef.current?.pause();
    onSelect(sound);
  };

  const handleUpload = async () => {
    if (!file || !title.trim() || uploading) return;
    setUploading(true);
    setUploadError(null);
    try {
      const sound = await uploadSound(file, title, userId);
      choose(sound);
    } catch (e) {
      console.error('sound upload failed', e);
      const msg = e instanceof Error ? e.message : '';
      setUploadError(
        msg === 'too-large' ? 'الملف كبير جدًا (الحد 20 ميغابايت).'
        : msg === 'invalid-type' ? 'اختر ملفًا صوتيًا (MP3، M4A...).'
        : 'تعذر رفع الصوت. حاول مرة أخرى.',
      );
    }
    setUploading(false);
  };

  return (
    <div className="fixed inset-0 z-[10002] flex items-end justify-center bg-black/60 animate-fade-in" dir="rtl" onClick={onClose}>
      <div
        className="w-full max-w-md h-[78vh] bg-neutral-950 rounded-t-3xl flex flex-col overflow-hidden animate-slide-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 pt-4 pb-3">
          <div className="w-8" />
          <h2 className="text-white font-bold text-base">الأصوات</h2>
          <button onClick={onClose} className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center active:scale-90 transition-transform">
            <X className="w-4 h-4 text-white" />
          </button>
        </div>

        <div className="flex gap-6 px-4 border-b border-white/10">
          {([['library', 'المكتبة'], ['add', 'أضف صوتك']] as const).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`pb-2.5 text-sm font-bold border-b-2 transition-colors ${tab === id ? 'text-white border-white' : 'text-white/50 border-transparent'}`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'library' ? (
          <>
            <div className="px-4 py-3">
              <div className="flex items-center gap-2 bg-white/10 rounded-xl px-3 py-2.5">
                <Search className="w-4 h-4 text-white/50" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="ابحث عن تلاوة، نشيد، صوت..."
                  className="flex-1 bg-transparent text-white text-sm outline-none placeholder:text-white/40"
                />
              </div>
              {selectedId && (
                <button onClick={() => choose(null)} className="mt-3 text-xs font-semibold text-white/70 underline underline-offset-4">
                  إزالة الصوت المختار
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto px-2 pb-6">
              {loading ? (
                <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 text-white/50 animate-spin" /></div>
              ) : loadError ? (
                <p className="text-center text-white/60 text-sm py-12">تعذر تحميل الأصوات.</p>
              ) : sounds.length === 0 ? (
                <div className="text-center py-12 px-6">
                  <Music className="w-10 h-10 text-white/30 mx-auto mb-3" />
                  <p className="text-white/70 text-sm mb-1">لا توجد أصوات بعد</p>
                  <p className="text-white/40 text-xs">أضف تلاوة أو نشيدًا من تبويب "أضف صوتك".</p>
                </div>
              ) : (
                sounds.map((s) => {
                  const selected = s.id === selectedId;
                  const playing = s.id === playingId;
                  return (
                    <div key={s.id} className={`flex items-center gap-3 px-2 py-2.5 rounded-xl transition-colors ${selected ? 'bg-white/10' : 'hover:bg-white/5'}`}>
                      <button
                        onClick={() => togglePreview(s)}
                        className="w-12 h-12 shrink-0 rounded-lg bg-gradient-to-br from-[#25F4EE]/40 to-[#FE2C55]/40 flex items-center justify-center active:scale-90 transition-transform"
                      >
                        {playing ? <Pause className="w-5 h-5 text-white fill-white" /> : <Play className="w-5 h-5 text-white fill-white" />}
                      </button>
                      <div className="flex-1 min-w-0">
                        <p className="text-white text-sm font-semibold truncate">{s.title}</p>
                        <p className="text-white/45 text-xs">{s.uses_count} فيديو</p>
                      </div>
                      <button
                        onClick={() => choose(s)}
                        className="shrink-0 h-8 px-4 rounded-full text-xs font-bold text-white flex items-center gap-1 active:scale-95 transition-transform"
                        style={{ backgroundColor: selected ? '#16a34a' : RED }}
                      >
                        {selected ? <><Check className="w-3.5 h-3.5" /> مختار</> : 'استخدم'}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </>
        ) : (
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            <label className="flex flex-col items-center justify-center gap-2 h-32 rounded-2xl border-2 border-dashed border-white/20 cursor-pointer hover:border-white/40 transition-colors">
              <Upload className="w-6 h-6 text-white/60" />
              <span className="text-white/80 text-sm font-semibold truncate max-w-[85%]">{file ? file.name : 'اختر ملفًا صوتيًا'}</span>
              <span className="text-white/40 text-xs">MP3، M4A، WAV — حتى 20 ميغابايت</span>
              <input
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  setFile(f);
                  if (f && !title) setTitle(f.name.replace(/\.[^.]+$/, '').slice(0, 80));
                }}
              />
            </label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value.slice(0, 80))}
              placeholder="اسم الصوت (مثال: سورة الرحمن - تلاوة)"
              className="w-full bg-white/10 rounded-xl px-4 py-3 text-white text-sm outline-none placeholder:text-white/40 focus:ring-2 focus:ring-white/20"
            />
            <p className="text-white/40 text-xs leading-relaxed">أضف فقط أصواتًا حلالًا تملك حق نشرها: تلاوات، أناشيد بدون موسيقى، أو صوتك.</p>
            {uploadError && <p className="text-red-400 text-xs">{uploadError}</p>}
            <button
              onClick={handleUpload}
              disabled={!file || !title.trim() || uploading}
              className="w-full h-12 rounded-full text-white font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-40 active:scale-[0.98] transition-transform"
              style={{ backgroundColor: RED }}
            >
              {uploading && <Loader2 className="w-4 h-4 animate-spin" />}
              {uploading ? 'جاري الرفع...' : 'رفع واستخدام'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
