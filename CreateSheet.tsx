import { useRef, useState } from 'react';
import { Camera, ImageUp, X } from 'lucide-react';

const MAX_UPLOAD_BYTES = 500 * 1024 * 1024;

export function validateUploadFile(file: File): string | null {
  if (!file.type.startsWith('video/') && !file.type.startsWith('image/')) return 'يرجى اختيار فيديو أو صورة.';
  if (file.size > MAX_UPLOAD_BYTES) return 'الملف كبير جدًا. الحد الأقصى 500 ميغابايت.';
  return null;
}

interface CreateSheetProps {
  onClose: () => void;
  onRecord: () => void;
  onFile: (file: File) => void;
}

export function CreateSheet({ onClose, onRecord, onFile }: CreateSheetProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const problem = validateUploadFile(file);
    if (problem) {
      setError(problem);
      return;
    }
    onFile(file);
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center" dir="rtl">
      <button aria-label="إغلاق" onClick={onClose} className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
      <div className="relative w-full max-w-md rounded-t-3xl bg-neutral-900 border-t border-white/10 px-6 pt-4 pb-8 shadow-2xl">
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-white/20" />
        <div className="flex items-center justify-between mb-6">
          <h3 className="text-white text-lg font-bold">إنشاء منشور</h3>
          <button onClick={onClose} aria-label="إغلاق" className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center text-white/80 hover:bg-white/20 transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <button
            onClick={onRecord}
            className="group flex flex-col items-center gap-3 rounded-2xl bg-white/5 border border-white/10 py-6 hover:bg-white/10 active:scale-95 transition-all"
          >
            <span className="w-14 h-14 rounded-full bg-[#FE2C55] flex items-center justify-center shadow-lg shadow-[#FE2C55]/30 group-hover:scale-105 transition-transform">
              <Camera className="w-7 h-7 text-white" />
            </span>
            <span className="text-white font-bold text-sm">تصوير</span>
            <span className="text-white/50 text-xs">بالكاميرا أو بث مباشر</span>
          </button>

          <button
            onClick={() => { setError(null); inputRef.current?.click(); }}
            className="group flex flex-col items-center gap-3 rounded-2xl bg-white/5 border border-white/10 py-6 hover:bg-white/10 active:scale-95 transition-all"
          >
            <span className="w-14 h-14 rounded-full bg-gradient-to-br from-orange-400 to-red-500 flex items-center justify-center shadow-lg shadow-orange-500/30 group-hover:scale-105 transition-transform">
              <ImageUp className="w-7 h-7 text-white" />
            </span>
            <span className="text-white font-bold text-sm">رفع من الجوال</span>
            <span className="text-white/50 text-xs">فيديو أو صورة محفوظة</span>
          </button>
        </div>

        {error && <p className="mt-4 text-center text-red-400 text-sm">{error}</p>}

        <input ref={inputRef} type="file" accept="video/*,image/*" className="hidden" onChange={handleChange} />
      </div>
    </div>
  );
}
