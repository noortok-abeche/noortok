import { X, UserPlus, LogIn } from 'lucide-react';

const pink = '#FE2C55';

interface GuestAuthPromptProps {
  open: boolean;
  onClose: () => void;
  onSignUp: () => void;
  onSignIn: () => void;
}

export function GuestAuthPrompt({ open, onClose, onSignUp, onSignIn }: GuestAuthPromptProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-md"
      onClick={onClose}
      dir="rtl"
    >
      <div
        className="w-full max-w-sm mx-4 rounded-3xl bg-neutral-900 border border-neutral-800 p-8 text-center animate-fade-in"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          className="absolute top-4 left-4 text-white/40 hover:text-white transition-colors"
        >
          <X className="w-6 h-6" />
        </button>

        <div className="w-20 h-20 mx-auto mb-5 rounded-full flex items-center justify-center" style={{ backgroundColor: `${pink}20` }}>
          <UserPlus className="w-10 h-10" style={{ color: pink }} />
        </div>

        <h2 className="text-white text-xl font-bold mb-2 leading-relaxed">
          افتح حسابك في NoorTok
        </h2>
        <p className="text-white/60 text-sm mb-6 leading-relaxed">
          عشان تتفاعل مع الفيديوهات - تسجيل إعجاب، تعليق، متابعة ورفع فيديوهات
        </p>

        <div className="space-y-3">
          <button
            onClick={onSignUp}
            className="w-full py-4 rounded-2xl text-white font-bold text-base active:scale-95 transition-transform"
            style={{ backgroundColor: pink }}
          >
            inscription / إنشاء حساب
          </button>
          <button
            onClick={onSignIn}
            className="w-full py-4 rounded-2xl bg-neutral-800 text-white font-bold text-base hover:bg-neutral-700 transition-colors active:scale-95 flex items-center justify-center gap-2"
          >
            <LogIn className="w-5 h-5" />
            connexion / تسجيل الدخول
          </button>
        </div>
      </div>
    </div>
  );
}
