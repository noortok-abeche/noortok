import { useState, useRef, useEffect, useCallback } from 'react';
import {
  X, Send, Loader2, CheckCircle2, Music, Type, Wand2, Scissors,
  Sparkles, ChevronRight, Plus, Hash, AtSign, Globe, Settings, Share2, Bookmark, ShieldAlert,
} from 'lucide-react';
import { BANNED_MESSAGE, FLAGGED_MESSAGE, isCurrentUserBanned, isPermissionError, scanPublishedVideo } from '@/lib/moderation';
import { supabase } from '@/lib/supabase';
import { FILTERS } from '@/lib/filters';
import { publishStory } from '@/lib/stories';

interface PostPreviewProps {
  file: File;
  creatorName: string;
  userId: string;
  onClose: () => void;
  onPublished: () => void;
  onStoryPublished: () => void;
  soundId?: string | null;
  remix?: { of: string; type: 'duet' | 'stitch' } | null;
}

const CATEGORIES = ['طبيعة', 'طبخ', 'فن', 'سفر', 'رياضة', 'معمار', 'علم', 'تقنية', 'عام'];

const TEXT_COLORS = ['#ffffff', '#FE2C55', '#FFD700', '#25F4EE', '#000000'];

function generateVideoPoster(videoUrl: string, filterCss?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.crossOrigin = 'anonymous';
    video.src = videoUrl;
    video.muted = true;
    video.playsInline = true;
    video.preload = 'metadata';

    video.addEventListener('loadeddata', () => {
      video.currentTime = Math.min(0.1, video.duration / 2 || 0.1);
    });

    video.addEventListener('seeked', () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth || 720;
        canvas.height = video.videoHeight || 1280;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('no canvas context'));
          return;
        }
        if (filterCss && filterCss !== 'none') {
          ctx.filter = filterCss;
        }
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error('failed to create blob'));
              return;
            }
            const posterUrl = URL.createObjectURL(blob);
            resolve(posterUrl);
          },
          'image/jpeg',
          0.8,
        );
      } catch (err) {
        reject(err);
      }
    });

    video.addEventListener('error', () => reject(new Error('video load error')));
  });
}

async function uploadFile(file: File | Blob, ext: string, contentType: string): Promise<string> {
  const storagePath = `videos/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
  const { error } = await supabase.storage.from('videos').upload(storagePath, file, {
    contentType,
    cacheControl: '3600',
  });
  if (error) throw error;
  const { data } = supabase.storage.from('videos').getPublicUrl(storagePath);
  return data.publicUrl;
}

export function PostPreview({ file, creatorName, userId, onClose, onPublished, onStoryPublished, soundId = null, remix = null }: PostPreviewProps) {
  const [previewUrl, setPreviewUrl] = useState('');
  const [posterUrl, setPosterUrl] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('عام');
  const [allowRemix, setAllowRemix] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<false | 'video' | 'story' | 'flagged'>(false);
  const [storyPublishing, setStoryPublishing] = useState(false);
  const [storyError, setStoryError] = useState('');
  const [stage, setStage] = useState<'edit' | 'post'>('edit');
  const [activeTool, setActiveTool] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<string>('none');
  const [textOverlay, setTextOverlay] = useState<string>('');
  const [textColor, setTextColor] = useState<string>('#ffffff');
  const [textSize, setTextSize] = useState<number>(24);
  const objectUrlRef = useRef<string>('');
  const posterBlobRef = useRef<Blob | null>(null);

  const isVideo = file.type.startsWith('video/');

  useEffect(() => {
    const url = URL.createObjectURL(file);
    objectUrlRef.current = url;
    setPreviewUrl(url);

    if (isVideo) {
      generateVideoPoster(url)
        .then((pUrl) => {
          setPosterUrl(pUrl);
          fetch(pUrl)
            .then((r) => r.blob())
            .then((blob) => {
              posterBlobRef.current = blob;
            })
            .catch(() => {});
        })
        .catch(() => {});
    } else {
      setPosterUrl(url);
    }

    return () => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    };
  }, [file, isVideo]);

  // Regenerate poster when filter changes (for video only)
  useEffect(() => {
    if (!isVideo || !objectUrlRef.current || activeFilter === 'none') return;
    const filterCss = FILTERS.find((f) => f.id === activeFilter)?.css;
    if (!filterCss) return;
    generateVideoPoster(objectUrlRef.current, filterCss)
      .then((pUrl) => {
        setPosterUrl(pUrl);
        fetch(pUrl)
          .then((r) => r.blob())
          .then((blob) => { posterBlobRef.current = blob; })
          .catch(() => {});
      })
      .catch(() => {});
  }, [activeFilter, isVideo]);

  const handlePublish = useCallback(async () => {
    if (!title.trim()) {
      setError('يرجى إدخال عنوان للفيديو');
      return;
    }

    setPublishing(true);
    setError('');

    try {
      if (await isCurrentUserBanned()) {
        setError(BANNED_MESSAGE);
        setPublishing(false);
        return;
      }

      let videoUrl: string | null = null;
      let imageUrl: string = previewUrl;

      if (isVideo) {
        const ext = file.name.split('.').pop() ?? 'webm';
        videoUrl = await uploadFile(file, ext, file.type || 'video/webm');

        if (posterBlobRef.current) {
          const posterPubUrl = await uploadFile(posterBlobRef.current, 'jpg', 'image/jpeg');
          imageUrl = posterPubUrl;
        } else {
          imageUrl = videoUrl;
        }
      } else {
        const ext = file.name.split('.').pop() ?? 'jpg';
        imageUrl = await uploadFile(file, ext, file.type || 'image/jpeg');
      }

      const { data: inserted, error: insertError } = await supabase.from('videos').insert({
        title: title.trim(),
        creator: creatorName,
        image_url: imageUrl,
        video_url: videoUrl,
        poster_url: isVideo ? imageUrl : null,
        category,
        status: 'approved',
        user_id: userId,
        sound_id: soundId,
        remix_of: remix?.of ?? null,
        remix_type: remix?.type ?? null,
        allow_remix: allowRemix,
        likes_count: 0,
        comments_count: 0,
        views_count: 0,
        reports_count: 0,
      }).select('id, status').maybeSingle();

      if (insertError) {
        setError(insertError.message.includes('remix_not_allowed')
          ? 'صاحب الفيديو الأصلي أوقف الديو والستيتش على فيديوه.'
          : isPermissionError(insertError) ? BANNED_MESSAGE : 'تعذر نشر الفيديو. حاول مرة أخرى.');
        setPublishing(false);
        return;
      }

      let flagged = inserted?.status === 'hidden';
      if (!flagged && inserted?.id) {
        setScanning(true);
        flagged = (await scanPublishedVideo(inserted.id, file)) === 'hidden';
        setScanning(false);
      }
      setDone(flagged ? 'flagged' : 'video');
      setPublishing(false);
      setTimeout(() => {
        onPublished();
      }, flagged ? 3500 : 1200);
    } catch {
      setError('حدث خطأ غير متوقع. حاول مرة أخرى.');
      setPublishing(false);
    }
  }, [title, isVideo, file, previewUrl, creatorName, userId, category, onPublished]);

  const handlePublishStory = async () => {
    if (storyPublishing) return;
    setStoryPublishing(true);
    setStoryError('');
    try {
      if (await isCurrentUserBanned()) {
        setStoryError(BANNED_MESSAGE);
        return;
      }
      await publishStory({ file, caption: textOverlay, captionColor: textColor, filterId: activeFilter, userId });
      setDone('story');
      setTimeout(onStoryPublished, 1200);
    } catch {
      setStoryError('تعذر نشر القصة. حاول مرة أخرى.');
    } finally {
      setStoryPublishing(false);
    }
  };

  if (done === 'flagged') {
    return (
      <div className="fixed inset-0 z-[10000] bg-black flex items-center justify-center px-8" dir="rtl">
        <div className="flex flex-col items-center text-center max-w-xs">
          <div className="w-20 h-20 rounded-full bg-amber-500/15 flex items-center justify-center mb-4 animate-fade-in">
            <ShieldAlert className="w-11 h-11 text-amber-400" />
          </div>
          <h2 className="text-white text-xl font-bold mb-2">المنشور قيد المراجعة</h2>
          <p className="text-white/60 text-sm leading-relaxed">{FLAGGED_MESSAGE}</p>
        </div>
      </div>
    );
  }

  if (done) {
    return (
      <div className="fixed inset-0 z-[10000] bg-black flex items-center justify-center" dir="rtl">
        <div className="flex flex-col items-center">
          <div className="w-20 h-20 rounded-full bg-emerald-500/20 flex items-center justify-center mb-4 animate-fade-in">
            <CheckCircle2 className="w-12 h-12 text-emerald-400" />
          </div>
          <h2 className="text-white text-xl font-bold mb-1">{done === 'story' ? 'تم نشر قصتك!' : 'تم النشر بنجاح!'}</h2>
          <p className="text-white/50 text-sm">{done === 'story' ? 'ستبقى ظاهرة لمدة 24 ساعة' : 'فيديوك الآن متاح للجميع'}</p>
        </div>
      </div>
    );
  }

  // ─── Stage 1: Edit & Preview (TikTok-style full screen) ───
  if (stage === 'edit') {
    const editTools = [
      { id: 'music', label: 'صوت', icon: Music },
      { id: 'text', label: 'نص', icon: Type },
      { id: 'filter', label: 'فلاتر', icon: Wand2 },
      { id: 'trim', label: 'قص', icon: Scissors },
      { id: 'effects', label: 'مؤثرات', icon: Sparkles },
    ];

    const filterCss = FILTERS.find((f) => f.id === activeFilter)?.css ?? 'none';

    return (
      <div className="fixed inset-0 z-[10000] bg-black overflow-hidden" dir="ltr" style={{ height: '100vh' }}>
        {/* Full-screen video background */}
        {isVideo ? (
          <video
            src={previewUrl}
            poster={posterUrl || undefined}
            autoPlay
            loop
            playsInline
            muted
            className="absolute inset-0 h-full w-full object-cover"
            style={{ filter: filterCss }}
          />
        ) : (
          <img
            src={previewUrl}
            alt="preview"
            className="absolute inset-0 h-full w-full object-cover"
            style={{ filter: filterCss }}
          />
        )}

        {/* Text overlay */}
        {textOverlay && (
          <div
            className="absolute inset-0 flex items-center justify-center z-15 pointer-events-none"
            dir="rtl"
          >
            <span
              className="font-bold text-center px-6"
              style={{
                color: textColor,
                fontSize: `${textSize}px`,
                textShadow: '2px 2px 8px rgba(0,0,0,0.8)',
              }}
            >
              {textOverlay}
            </span>
          </div>
        )}

        {/* Top bar */}
        <div className="absolute top-0 left-0 right-0 z-20 flex items-center justify-between px-4 pt-6 pb-3 bg-gradient-to-b from-black/60 to-transparent">
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white/15 backdrop-blur-sm flex items-center justify-center active:scale-90 transition-transform"
          >
            <X className="w-5 h-5 text-white" />
          </button>
          <h2 className="text-white text-base font-bold">معاينة وتعديل</h2>
          <div className="w-9 h-9" />
        </div>

        {/* Right sidebar - edit tools */}
        <div className="absolute right-3 top-1/2 -translate-y-1/2 z-20 flex flex-col items-center gap-5">
          {editTools.map((tool) => {
            const Icon = tool.icon;
            const active = activeTool === tool.id;
            return (
              <button
                key={tool.id}
                onClick={() => setActiveTool(active ? null : tool.id)}
                className="flex flex-col items-center gap-1 active:scale-90 transition-transform"
              >
                <div
                  className={`w-10 h-10 rounded-full backdrop-blur-md flex items-center justify-center transition-all ${
                    active ? 'bg-white' : 'bg-white/15'
                  }`}
                >
                  <Icon
                    className="w-5 h-5"
                    strokeWidth={1.8}
                    style={active ? { color: '#000' } : { color: '#fff' }}
                  />
                </div>
                <span className="text-white text-[10px] font-semibold drop-shadow-lg">
                  {tool.label}
                </span>
              </button>
            );
          })}
        </div>

        {/* Tool panel - filters */}
        {activeTool === 'filter' && (
          <div className="absolute bottom-24 left-0 right-0 z-20 px-4 pb-2" dir="rtl">
            <div className="bg-black/60 backdrop-blur-md rounded-2xl p-3">
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                {FILTERS.map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setActiveFilter(f.id)}
                    className={`shrink-0 flex flex-col items-center gap-1.5 ${activeFilter === f.id ? 'opacity-100' : 'opacity-60'}`}
                  >
                    <div
                      className={`w-14 h-14 rounded-xl overflow-hidden border-2 ${activeFilter === f.id ? 'border-white' : 'border-transparent'}`}
                    >
                      <img
                        src={posterUrl || previewUrl}
                        alt={f.label}
                        className="w-full h-full object-cover"
                        style={{ filter: f.css === 'none' ? undefined : f.css }}
                      />
                    </div>
                    <span className="text-white text-[10px] font-semibold">{f.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Tool panel - text overlay */}
        {activeTool === 'text' && (
          <div className="absolute bottom-24 left-0 right-0 z-20 px-4 pb-2" dir="rtl">
            <div className="bg-black/60 backdrop-blur-md rounded-2xl p-3 space-y-3">
              <input
                type="text"
                value={textOverlay}
                onChange={(e) => setTextOverlay(e.target.value)}
                placeholder="اكتب نصاً..."
                maxLength={50}
                className="w-full bg-white/10 text-white text-sm rounded-lg px-3 py-2 outline-none placeholder:text-white/40"
                dir="rtl"
              />
              {textOverlay && (
                <>
                  <div className="flex items-center gap-2">
                    {TEXT_COLORS.map((c) => (
                      <button
                        key={c}
                        onClick={() => setTextColor(c)}
                        className={`w-7 h-7 rounded-full border-2 ${textColor === c ? 'border-white' : 'border-transparent'}`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-white/60 text-xs">الحجم</span>
                    <input
                      type="range"
                      min="16"
                      max="48"
                      value={textSize}
                      onChange={(e) => setTextSize(Number(e.target.value))}
                      className="flex-1"
                    />
                    <button
                      onClick={() => { setTextOverlay(''); setActiveTool(null); }}
                      className="text-white/60 text-xs"
                    >
                      مسح
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* Bottom buttons */}
        <div className="absolute bottom-0 left-0 right-0 z-20 pb-6 px-4 pt-4 bg-gradient-to-t from-black/70 to-transparent">
          {storyError && <p className="text-center text-red-400 text-xs mb-2" dir="rtl">{storyError}</p>}
          <div className="flex items-center justify-center gap-3">
            <button
              onClick={handlePublishStory}
              disabled={storyPublishing}
              className="px-6 py-3 rounded-full bg-white text-black font-bold text-sm active:scale-95 transition-transform flex items-center gap-1.5 disabled:opacity-60"
            >
              {storyPublishing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              قصتك
            </button>

            {/* Red "Suivant" button */}
            <button
              onClick={() => setStage('post')}
              className="px-10 py-3 rounded-full text-white font-black text-base active:scale-95 transition-transform shadow-lg shadow-red-500/30"
              style={{ backgroundColor: '#FE2C55' }}
            >
              التالي
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ─── Stage 2: Posting screen (TikTok-style) ───
  return (
    <div className="fixed inset-0 z-[10000] bg-white dark:bg-neutral-950 flex flex-col" dir="rtl">
      {/* Top bar */}
      <div className="flex items-center justify-between px-4 pt-5 pb-3 shrink-0 border-b border-gray-100 dark:border-neutral-800">
        <button
          onClick={() => setStage('edit')}
          className="w-9 h-9 rounded-full bg-gray-100 dark:bg-neutral-800 flex items-center justify-center active:scale-90 transition-transform"
        >
          <ChevronRight className="w-5 h-5 text-gray-700 dark:text-neutral-300 rotate-180" />
        </button>
        <h2 className="text-gray-900 dark:text-white text-base font-bold">نشر</h2>
        <button
          onClick={onClose}
          className="w-9 h-9 rounded-full bg-gray-100 dark:bg-neutral-800 flex items-center justify-center active:scale-90 transition-transform"
        >
          <X className="w-5 h-5 text-gray-700 dark:text-neutral-300" />
        </button>
      </div>

      {/* Scrollable content */}
      <div className="flex-1 overflow-y-auto">
        {/* Top section: thumbnail + description side by side */}
        <div className="flex gap-3 px-4 pt-4 pb-3">
          {/* Video thumbnail card with "Modifier la couverture" */}
          <div className="shrink-0">
            <div className="relative overflow-hidden rounded-xl bg-gray-200 dark:bg-neutral-800" style={{ aspectRatio: '9/16', height: '120px' }}>
              {isVideo ? (
                <video
                  src={previewUrl}
                  poster={posterUrl || undefined}
                  loop
                  playsInline
                  muted
                  className="absolute inset-0 h-full w-full object-cover"
                  style={{ filter: FILTERS.find((f) => f.id === activeFilter)?.css ?? 'none' }}
                />
              ) : (
                <img
                  src={previewUrl}
                  alt="cover"
                  className="absolute inset-0 h-full w-full object-cover"
                  style={{ filter: FILTERS.find((f) => f.id === activeFilter)?.css ?? 'none' }}
                />
              )}
            </div>
            <button className="mt-1.5 text-[11px] font-semibold text-gray-500 dark:text-neutral-400 active:scale-95 transition-transform">
              تعديل الغلاف
            </button>
          </div>

          {/* Description input */}
          <div className="flex-1 flex flex-col">
            <textarea
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="إضافة وصف..."
              maxLength={150}
              rows={5}
              className="flex-1 w-full bg-transparent text-gray-900 dark:text-white text-sm outline-none placeholder:text-gray-400 dark:placeholder:text-neutral-500 resize-none leading-relaxed"
              dir="rtl"
              autoFocus
            />
            <span className="text-[11px] text-gray-400 dark:text-neutral-500 text-left mt-1">
              {title.length}/150
            </span>
          </div>
        </div>

        {/* Hashtag & Mention buttons */}
        <div className="flex items-center gap-2 px-4 pb-3">
          <button className="flex items-center gap-1 px-3 py-2 rounded-lg bg-gray-100 dark:bg-neutral-800 text-gray-700 dark:text-neutral-300 text-sm font-medium active:scale-95 transition-transform">
            <Hash className="w-4 h-4" />
            الوسوم
          </button>
          <button className="flex items-center gap-1 px-3 py-2 rounded-lg bg-gray-100 dark:bg-neutral-800 text-gray-700 dark:text-neutral-300 text-sm font-medium active:scale-95 transition-transform">
            <AtSign className="w-4 h-4" />
            الإشارة
          </button>
        </div>

        {file.type.startsWith('video/') && (
          <div className="px-4 pb-3">
            <button
              type="button"
              onClick={() => setAllowRemix((v) => !v)}
              className="w-full flex items-center justify-between gap-3 rounded-xl bg-gray-100 dark:bg-neutral-800 px-4 py-3 active:scale-[0.99] transition-transform"
              dir="rtl"
              role="switch"
              aria-checked={allowRemix}
            >
              <span className="text-right">
                <span className="block text-sm font-semibold text-gray-900 dark:text-white">السماح بالديو والستيتش</span>
                <span className="block text-xs text-gray-500 dark:text-neutral-400 mt-0.5">يمكن للآخرين التسجيل مع فيديوك</span>
              </span>
              <span className={`relative w-11 h-6 shrink-0 rounded-full transition-colors ${allowRemix ? 'bg-[#FE2C55]' : 'bg-gray-300 dark:bg-neutral-600'}`}>
                <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${allowRemix ? 'right-0.5' : 'right-[22px]'}`} />
              </span>
            </button>
          </div>
        )}

        {/* Category chips */}
        <div className="px-4 pb-3">
          <p className="text-xs font-semibold text-gray-500 dark:text-neutral-400 mb-2">التصنيف</p>
          <div className="flex flex-wrap gap-2">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                onClick={() => setCategory(cat)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all ${
                  category === cat
                    ? 'bg-[#FE2C55] text-white'
                    : 'bg-gray-100 dark:bg-neutral-800 text-gray-600 dark:text-neutral-400'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Settings list */}
        <div className="mt-2 border-t border-gray-100 dark:border-neutral-800">
          {/* Visibility */}
          <button className="w-full flex items-center justify-between px-4 py-3.5 active:bg-gray-50 dark:active:bg-neutral-900 transition-colors">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-gray-100 dark:bg-neutral-800 flex items-center justify-center">
                <Globe className="w-4 h-4 text-gray-600 dark:text-neutral-400" />
              </div>
              <div className="text-right">
                <p className="text-sm font-semibold text-gray-900 dark:text-white">يمكن للجميع مشاهدة هذا المنشور</p>
                <p className="text-xs text-gray-400 dark:text-neutral-500">الخصوصية</p>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-gray-300 dark:text-neutral-600 rotate-180" />
          </button>

          {/* More options */}
          <button className="w-full flex items-center justify-between px-4 py-3.5 active:bg-gray-50 dark:active:bg-neutral-900 transition-colors border-t border-gray-100 dark:border-neutral-800">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-gray-100 dark:bg-neutral-800 flex items-center justify-center">
                <Settings className="w-4 h-4 text-gray-600 dark:text-neutral-400" />
              </div>
              <p className="text-sm font-semibold text-gray-900 dark:text-white">خيارات إضافية</p>
            </div>
            <ChevronRight className="w-5 h-5 text-gray-300 dark:text-neutral-600 rotate-180" />
          </button>

          {/* Share on */}
          <button className="w-full flex items-center justify-between px-4 py-3.5 active:bg-gray-50 dark:active:bg-neutral-900 transition-colors border-t border-gray-100 dark:border-neutral-800">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-gray-100 dark:bg-neutral-800 flex items-center justify-center">
                <Share2 className="w-4 h-4 text-gray-600 dark:text-neutral-400" />
              </div>
              <p className="text-sm font-semibold text-gray-900 dark:text-white">مشاركة على</p>
            </div>
            <ChevronRight className="w-5 h-5 text-gray-300 dark:text-neutral-600 rotate-180" />
          </button>
        </div>

        {error && (
          <p className="text-red-500 text-sm text-center px-4 py-3">{error}</p>
        )}
      </div>

      {/* Bottom bar: Drafts + Publish */}
      <div className="shrink-0 px-4 pb-6 pt-3 border-t border-gray-100 dark:border-neutral-800 bg-white dark:bg-neutral-950">
        <div className="flex items-center gap-3">
          {/* Drafts button */}
          <button
            onClick={onClose}
            className="flex-1 py-3.5 rounded-full bg-gray-100 dark:bg-neutral-800 text-gray-700 dark:text-neutral-300 font-bold text-sm active:scale-95 transition-transform flex items-center justify-center gap-2"
          >
            <Bookmark className="w-4 h-4" />
            المسودات
          </button>

          {/* Publish button */}
          <button
            onClick={handlePublish}
            disabled={publishing}
            className="flex-[2] py-3.5 rounded-full text-white font-black text-base active:scale-95 transition-transform disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            style={{ backgroundColor: '#FE2C55' }}
          >
            {publishing ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                {scanning ? 'جاري فحص المحتوى...' : 'جاري النشر...'}
              </>
            ) : (
              <>
                <Send className="w-5 h-5" />
                نشر
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
