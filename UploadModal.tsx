import { useState, useRef, useCallback, useEffect } from 'react';
import { X, Upload, Image as ImageIcon, Camera, FolderOpen, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { notifyFollowersOfNewVideo } from '@/lib/follow';
import { BANNED_MESSAGE, FLAGGED_MESSAGE, isCurrentUserBanned, isPermissionError, scanPublishedVideo } from '@/lib/moderation';

interface UploadModalProps {
  onClose: () => void;
  onUploaded: () => void;
  preselectedFile?: File | null;
}

const CATEGORIES = ['طبيعة', 'طبخ', 'فن', 'سفر', 'رياضة', 'معمار', 'علم', 'تقنية', 'عام'];

export function UploadModal({ onClose, onUploaded, preselectedFile }: UploadModalProps) {
  const { session, profile } = useAuth();
  const [title, setTitle] = useState('');
  const [creator, setCreator] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const [fileToUpload, setFileToUpload] = useState<File | null>(null);
  const [category, setCategory] = useState('عام');
  const [submitting, setSubmitting] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState('');
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  const displayName = profile?.display_name ?? String(session?.user.user_metadata?.display_name ?? 'مستخدم');

  useEffect(() => {
    if (!creator && displayName) setCreator(displayName);
  }, [creator, displayName]);

  // If a file was passed from the camera screen, use it
  useEffect(() => {
    if (preselectedFile) {
      setFileToUpload(preselectedFile);
      const url = URL.createObjectURL(preselectedFile);
      setPreviewUrl(url);
      if (!title.trim()) {
        const nameWithoutExt = preselectedFile.name.replace(/\.[^.]+$/, '');
        setTitle(nameWithoutExt);
      }
    }
  }, [preselectedFile, title]);

  const handleFileSelected = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileToUpload(file);
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    if (!title.trim()) {
      const nameWithoutExt = file.name.replace(/\.[^.]+$/, '');
      setTitle(nameWithoutExt);
    }
  }, [title]);

  const handleSubmit = async () => {
    if (!title.trim() || !creator.trim()) {
      setError('يرجى ملء جميع الحقول');
      return;
    }
    if (!fileToUpload && !previewUrl) {
      setError('يرجى اختيار صورة أو فيديو من المعرض أو الكاميرا');
      return;
    }

    setSubmitting(true);
    setError('');

    if (await isCurrentUserBanned()) {
      setError(BANNED_MESSAGE);
      setSubmitting(false);
      return;
    }

    let finalImageUrl = previewUrl;
    let finalVideoUrl: string | null = null;
    let isVideoFile = false;

    if (fileToUpload) {
      isVideoFile = fileToUpload.type.startsWith('video/');
      const ext = fileToUpload.name.split('.').pop() ?? (isVideoFile ? 'webm' : 'jpg');
      const fileName = `videos/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from('videos')
        .upload(fileName, fileToUpload, {
          contentType: fileToUpload.type || (isVideoFile ? 'video/webm' : 'image/jpeg'),
          cacheControl: '3600',
        });

      if (uploadError) {
        setError('حدث خطأ أثناء رفع الملف. حاول مرة أخرى.');
        setSubmitting(false);
        return;
      }

      const { data: pubData } = supabase.storage.from('videos').getPublicUrl(fileName);
      if (isVideoFile) {
        finalVideoUrl = pubData.publicUrl;
        finalImageUrl = pubData.publicUrl;
      } else {
        finalImageUrl = pubData.publicUrl;
      }
    }

    const { data: insertedRow, error: insertError } = await supabase.from('videos').insert({
      title: title.trim(),
      creator: creator.trim(),
      image_url: finalImageUrl,
      video_url: finalVideoUrl,
      poster_url: isVideoFile ? finalImageUrl : null,
      category,
      status: 'approved',
      user_id: session?.user.id ?? null,
      likes_count: 0,
      comments_count: 0,
      views_count: 0,
      reports_count: 0,
    }).select('id, status').maybeSingle();

    if (insertError) {
      setSubmitting(false);
      setError(isPermissionError(insertError) ? BANNED_MESSAGE : 'حدث خطأ أثناء الرفع. حاول مرة أخرى.');
      return;
    }

    let flagged = insertedRow?.status === 'hidden';
    if (!flagged && insertedRow?.id && fileToUpload) {
      setScanning(true);
      flagged = (await scanPublishedVideo(insertedRow.id, fileToUpload)) === 'hidden';
      setScanning(false);
    }
    setSubmitting(false);

    if (flagged) {
      onUploaded();
      setError(FLAGGED_MESSAGE);
      return;
    }

    if (insertedRow && session) {
      void notifyFollowersOfNewVideo(session.user.id, insertedRow.id);
    }

    onUploaded();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm" onClick={onClose}>
      <div
        className="w-full sm:max-w-md bg-neutral-900 rounded-t-3xl sm:rounded-3xl p-6 border border-neutral-800 max-h-[90vh] overflow-y-auto no-scrollbar"
        onClick={(e) => e.stopPropagation()}
        dir="rtl"
      >
        <div className="flex items-center justify-between mb-5">
          <h3 className="text-white text-xl font-bold flex items-center gap-2">
            <Upload className="w-5 h-5 text-emerald-400" />
            رفع فيديو جديد
          </h3>
          <button onClick={onClose} className="text-white/60 hover:text-white transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-4">
          {/* Preview */}
          {previewUrl ? (
            <div className="relative w-full aspect-[9/16] max-h-48 rounded-2xl overflow-hidden bg-neutral-800 mx-auto" style={{ maxWidth: '180px' }}>
              {fileToUpload?.type.startsWith('video/') ? (
                <video src={previewUrl} className="w-full h-full object-cover" muted playsInline />
              ) : (
                <img src={previewUrl} alt="معاينة" className="w-full h-full object-cover" />
              )}
              <div className="absolute inset-0 ring-1 ring-inset ring-white/10 rounded-2xl" />
            </div>
          ) : (
            <div className="w-full aspect-[9/16] max-h-48 rounded-2xl bg-neutral-800 flex items-center justify-center mx-auto border border-dashed border-neutral-700" style={{ maxWidth: '180px' }}>
              <ImageIcon className="w-8 h-8 text-white/20" />
            </div>
          )}

          {/* Camera + Gallery buttons */}
          <div className="flex gap-3">
            <button
              onClick={() => cameraInputRef.current?.click()}
              className="flex-1 flex flex-col items-center gap-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 transition-colors py-4"
            >
              <Camera className="w-7 h-7" style={{ color: '#FFD700' }} />
              <span className="text-white text-sm font-semibold">الكاميرا</span>
            </button>
            <button
              onClick={() => galleryInputRef.current?.click()}
              className="flex-1 flex flex-col items-center gap-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 transition-colors py-4"
            >
              <FolderOpen className="w-7 h-7" style={{ color: '#FFD700' }} />
              <span className="text-white text-sm font-semibold">المعرض</span>
            </button>
          </div>

          {/* Hidden file inputs */}
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*,video/*"
            capture="environment"
            className="hidden"
            onChange={handleFileSelected}
          />
          <input
            ref={galleryInputRef}
            type="file"
            accept="image/*,video/*"
            className="hidden"
            onChange={handleFileSelected}
          />

          <div>
            <label className="text-white/70 text-sm font-semibold mb-1.5 block">العنوان</label>
            <input
              type="text"
              placeholder="عنوان الفيديو"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full bg-neutral-800 text-white rounded-xl px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-emerald-500 placeholder:text-white/30"
            />
          </div>

          <div>
            <label className="text-white/70 text-sm font-semibold mb-1.5 block">اسم الناشر</label>
            <input
              type="text"
              placeholder="اسمك"
              value={creator}
              onChange={(e) => setCreator(e.target.value)}
              className="w-full bg-neutral-800 text-white rounded-xl px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-emerald-500 placeholder:text-white/30"
            />
          </div>

          <div>
            <label className="text-white/70 text-sm font-semibold mb-1.5 block">التصنيف</label>
            <div className="flex flex-wrap gap-2">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setCategory(cat)}
                  className={`px-3 py-1.5 rounded-full text-sm font-medium transition-all ${
                    category === cat
                      ? 'bg-emerald-500 text-white'
                      : 'bg-neutral-800 text-white/60 hover:bg-neutral-700'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <p className="text-red-400 text-sm text-center">{error}</p>
          )}

          <div className="flex gap-3 pt-2">
            <button
              onClick={onClose}
              className="flex-1 py-3 rounded-xl bg-neutral-800 text-white font-semibold text-sm hover:bg-neutral-700 transition-colors"
            >
              إلغاء
            </button>
            <button
              onClick={handleSubmit}
              disabled={submitting}
              className="flex-1 py-3 rounded-xl bg-emerald-500 text-white font-semibold text-sm hover:bg-emerald-600 transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  {scanning ? 'جاري فحص المحتوى...' : 'جاري الرفع...'}
                </>
              ) : (
                'رفع'
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
