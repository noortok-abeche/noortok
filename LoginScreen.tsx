import { useState, useEffect, useMemo, useRef } from 'react';
import { ChevronDown, Mail, X, HelpCircle, Loader2, AlertCircle, Check, KeyRound, Search } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { countries, type Country } from '@/lib/countries';
import { detectCountry } from '@/lib/detect-country';

const pink = '#FE2C55';

type LoginScreenProps = {
  onAuthenticated: () => void;
};

export function LoginScreen({ onAuthenticated }: LoginScreenProps) {
  const { signInWithPhone, signUpWithPhone, signInWithEmail, signUpWithEmail } = useAuth();
  const [isRegistering, setIsRegistering] = useState(true);
  const [mode, setMode] = useState<'phone' | 'email'>('phone');
  const [email, setEmail] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showForgot, setShowForgot] = useState(false);
  const [showCountryPicker, setShowCountryPicker] = useState(false);
  const [selectedCountry, setSelectedCountry] = useState<Country>(() => detectCountry());

  useEffect(() => {
    localStorage.removeItem('noortok_user');
  }, []);

  const fullPhone = `${selectedCountry.dialCode}${phoneNumber.trim().replace(/\D/g, '')}`;

  const validatePhone = (digits: string): boolean => {
    if (!digits) return false;
    if (digits.length < 6 || digits.length > 15) return false;
    return true;
  };

  const handleContinue = async () => {
    setError('');
    const digits = phoneNumber.trim().replace(/\D/g, '');

    if (!digits) {
      setError('يرجى إدخال رقم الهاتف');
      return;
    }
    if (!validatePhone(digits)) {
      setError('رقم الهاتف غير صحيح');
      return;
    }
    if (!password.trim() || password.length < 6) {
      setError('كلمة المرور يجب أن تكون 6 أحرف على الأقل');
      return;
    }
    if (isRegistering && !displayName.trim()) {
      setError('يرجى إدخال اسم العرض');
      return;
    }

    setLoading(true);

    const result = isRegistering
      ? await signUpWithPhone(fullPhone, displayName.trim(), password)
      : await signInWithPhone(fullPhone, password);

    setLoading(false);

    if (result.error) {
      setError(result.error);
      return;
    }

    window.history.pushState({}, '', '/home');
    onAuthenticated();
  };

  const handleEmailSubmit = async () => {
    setError('');
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Adresse e-mail invalide');
      return;
    }
    if (!password.trim() || password.length < 6) {
      setError('Le mot de passe doit contenir au moins 6 caractères');
      return;
    }
    if (isRegistering && !displayName.trim()) {
      setError('Veuillez indiquer un nom d\'affichage');
      return;
    }

    setLoading(true);
    const result = isRegistering
      ? await signUpWithEmail(email.trim(), displayName.trim(), password)
      : await signInWithEmail(email.trim(), password);
    setLoading(false);

    if (result.error) {
      setError(result.error);
      return;
    }

    window.history.pushState({}, '', '/home');
    onAuthenticated();
  };

  const handleSubmit = () => (mode === 'email' ? handleEmailSubmit() : handleContinue());

  return (
    <main className="min-h-screen bg-white text-[#161616]" dir="ltr" style={{ fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif' }}>
      <div className="mx-auto flex min-h-screen w-full max-w-[720px] flex-col px-6 sm:px-12">
        <header className="flex items-center justify-between pb-2 pt-7">
          <button type="button" aria-label="Aide" className="text-[#111] transition-transform active:scale-90">
            <HelpCircle className="h-8 w-8" strokeWidth={2.6} />
          </button>
          <button type="button" aria-label="Fermer" className="text-[#111] transition-transform active:scale-90">
            <X className="h-9 w-9" strokeWidth={2.2} />
          </button>
        </header>

        <section className="flex flex-1 flex-col pt-[74px] sm:pt-[92px]">
          <h1 className="text-center text-[40px] font-black leading-[1.08] tracking-[-1.8px] sm:text-[48px]">
            {isRegistering ? 'Inscription à NoorTok' : 'Se connecter à NoorTok'}
          </h1>

          {error && (
            <div className="mt-6 flex items-center gap-2 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-red-600 text-sm font-semibold">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="mt-14 space-y-5 sm:mt-16">
            {mode === 'phone' ? (
              <>
                {/* Phone with auto-detected country code */}
                <div className="flex h-[78px] items-center rounded-[15px] bg-[#F1F1F2] px-7">
              <button
                type="button"
                onClick={() => setShowCountryPicker(true)}
                className="flex items-center gap-1.5 shrink-0 text-[19px] font-extrabold transition-colors hover:text-[#555]"
              >
                <span className="text-2xl leading-none">{selectedCountry.flag}</span>
                <span dir="ltr">{selectedCountry.dialCode}</span>
                <ChevronDown className="h-4 w-4 shrink-0 text-[#707070]" strokeWidth={3} />
              </button>
              <span className="mx-3 h-7 w-px bg-[#bdbdbf]" />
              <input
                type="tel"
                inputMode="tel"
                value={phoneNumber}
                onChange={(event) => setPhoneNumber(event.target.value)}
                placeholder={selectedCountry.code === 'TD' ? '6x xxx xxx ou 9x xxx xxx' : 'Numéro de téléphone'}
                className="min-w-0 flex-1 bg-transparent text-[19px] font-semibold outline-none placeholder:text-[#b9b9bc]"
              />
            </div>

            {isRegistering && (
              <input
                type="text"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                placeholder="Nom d'affichage"
                className="h-[62px] w-full rounded-[15px] bg-[#F1F1F2] px-7 text-[17px] font-semibold outline-none placeholder:text-[#b9b9bc]"
              />
            )}
              </>
            ) : (
              <input
                type="email"
                inputMode="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="Adresse e-mail"
                className="h-[78px] w-full rounded-[15px] bg-[#F1F1F2] px-7 text-[19px] font-semibold outline-none placeholder:text-[#b9b9bc]"
                autoComplete="email"
              />
            )}

            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              onKeyDown={(event) => event.key === 'Enter' && handleSubmit()}
              placeholder="Mot de passe (min 6 caractères)"
              className="h-[62px] w-full rounded-[15px] bg-[#F1F1F2] px-7 text-[17px] font-semibold outline-none placeholder:text-[#b9b9bc]"
            />

            <button
              type="button"
              onClick={handleSubmit}
              disabled={loading}
              className="h-[78px] w-full rounded-full text-[25px] font-black text-white transition-all hover:brightness-95 active:scale-[0.99] disabled:opacity-50 flex items-center justify-center gap-3"
              style={{ backgroundColor: pink }}
            >
              {loading ? (
                <>
                  <Loader2 className="w-7 h-7 animate-spin" />
                  Chargement...
                </>
              ) : (
                'Continuer'
              )}
            </button>
          </div>

          <div className="my-10 flex items-center gap-6 text-[19px] font-bold text-[#707070]">
            <span className="h-px flex-1 bg-[#d8d8d8]" />
            <span>ou</span>
            <span className="h-px flex-1 bg-[#d8d8d8]" />
          </div>

          <div className="space-y-5">
            <button
              type="button"
              onClick={() => { setMode(mode === 'email' ? 'phone' : 'email'); setError(''); }}
              className="relative flex h-[62px] w-full items-center justify-center rounded-[14px] bg-[#F8F8F8] text-[17px] font-extrabold text-[#161616] transition-all hover:bg-[#f0f0f0] active:scale-[0.99]"
            >
              <span className="absolute left-6 flex h-7 w-7 items-center justify-center">
                <Mail className="h-7 w-7 text-black" strokeWidth={2.5} />
              </span>
              {mode === 'email' ? 'Continuer avec le téléphone' : "Continuer avec l'e-mail"}
            </button>
          </div>

          <p className="mt-auto px-2 pt-16 text-center text-[15px] font-semibold leading-[1.45] text-[#858585]">
            En continuant avec un compte basé dans le pays suivant :{' '}
            <a href="#country" className="text-[#2563b9]">{selectedCountry.name}</a>, tu acceptes nos{' '}
            <a href="#terms" className="text-[#2563b9]" onClick={(e) => { e.preventDefault(); window.dispatchEvent(new CustomEvent('noortok:show-terms')); }}>Conditions d'utilisation</a> et reconnais avoir lu notre{' '}
            <a href="#privacy" className="text-[#2563b9]" onClick={(e) => { e.preventDefault(); window.dispatchEvent(new CustomEvent('noortok:show-privacy')); }}>politique de confidentialité</a>.
          </p>
        </section>

        <footer className="-mx-6 mt-8 border-t border-[#f2f2f2] bg-[#fafafa] px-6 py-8 text-center sm:-mx-12 sm:px-12">
          <button
            type="button"
            onClick={() => { setIsRegistering(!isRegistering); setError(''); }}
            className="text-[20px] font-extrabold text-[#858585]"
          >
            {isRegistering ? 'Tu as déjà un compte ? ' : "Tu n'as pas de compte ? "}
            <span style={{ color: pink }}>{isRegistering ? 'Se connecter' : "S'inscrire"}</span>
          </button>
        </footer>
      </div>

      {showCountryPicker && (
        <CountryPicker
          selected={selectedCountry}
          onSelect={(c) => { setSelectedCountry(c); setShowCountryPicker(false); }}
          onClose={() => setShowCountryPicker(false)}
        />
      )}

      {showForgot && (
        <ForgotPasswordDialog onClose={() => setShowForgot(false)} defaultCountry={selectedCountry} />
      )}
    </main>
  );
}

function CountryPicker({ selected, onSelect, onClose }: { selected: Country; onSelect: (c: Country) => void; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const listRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return countries;
    return countries.filter((c) =>
      c.name.toLowerCase().includes(q) ||
      c.nameAr.includes(q) ||
      c.code.toLowerCase().includes(q) ||
      c.dialCode.includes(q)
    );
  }, [query]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-white" dir="ltr">
      <div className="flex items-center gap-3 px-5 py-4 border-b border-[#f0f0f0]">
        <button onClick={onClose} className="text-[#707070] active:scale-90 transition-transform shrink-0">
          <X className="w-6 h-6" />
        </button>
        <h2 className="text-lg font-extrabold flex-1">Choisir le pays</h2>
      </div>
      <div className="px-5 py-3 border-b border-[#f0f0f0]">
        <div className="flex items-center gap-2 bg-[#F1F1F2] rounded-xl px-4 py-3">
          <Search className="w-5 h-5 text-[#b9b9bc] shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher un pays"
            className="flex-1 bg-transparent text-[15px] font-semibold outline-none placeholder:text-[#b9b9bc]"
            autoFocus
          />
        </div>
      </div>
      <div ref={listRef} className="flex-1 overflow-y-auto">
        {filtered.length === 0 ? (
          <p className="text-center py-12 text-[#b9b9bc] text-sm font-semibold">Aucun pays trouvé</p>
        ) : (
          filtered.map((c) => (
            <button
              key={c.code}
              onClick={() => onSelect(c)}
              className={`flex w-full items-center gap-3 px-5 py-3.5 transition-colors active:bg-[#F8F8F8] ${
                selected.code === c.code ? 'bg-[#FFF0F3]' : 'hover:bg-[#F8F8F8]'
              }`}
            >
              <span className="text-3xl leading-none shrink-0">{c.flag}</span>
              <div className="flex-1 text-left min-w-0">
                <p className="text-[15px] font-bold truncate">{c.name}</p>
                <p className="text-[13px] text-[#858585] font-medium" dir="rtl">{c.nameAr}</p>
              </div>
              <span className="text-[15px] font-bold text-[#161616] shrink-0" dir="ltr">{c.dialCode}</span>
              {selected.code === c.code && (
                <Check className="w-5 h-5 shrink-0" style={{ color: pink }} strokeWidth={2.5} />
              )}
            </button>
          ))
        )}
      </div>
    </div>
  );
}

function ForgotPasswordDialog({ onClose, defaultCountry }: { onClose: () => void; defaultCountry: Country }) {
  const [step, setStep] = useState<'phone' | 'code' | 'done'>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [errMsg, setErrMsg] = useState('');
  const [devCode, setDevCode] = useState<string | null>(null);
  const [country, setCountry] = useState<Country>(defaultCountry);
  const [showCountryPicker, setShowCountryPicker] = useState(false);

  const fullPhone = () => `${country.dialCode}${phone.trim().replace(/\D/g, '')}`;

  const handleSendCode = async () => {
    setErrMsg('');
    const digits = phone.trim().replace(/\D/g, '');
    if (!digits || digits.length < 6 || digits.length > 15) {
      setErrMsg('Numéro invalide.');
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('reset-password', {
        body: { action: 'request', phone: fullPhone() },
      });
      if (error) {
        setErrMsg(error.message?.includes('rate') ? 'Trop de tentatives. Réessaie dans une minute.' : 'Échec de l\'envoi. Réessaie.');
        setLoading(false);
        return;
      }
      if (data?.error === 'rate_limited') {
        setErrMsg('Trop de tentatives. Réessaie dans une minute.');
        setLoading(false);
        return;
      }
      if (data?.error) {
        setErrMsg('Échec de l\'envoi. Réessaie.');
        setLoading(false);
        return;
      }
      if (data?.dev_code) setDevCode(data.dev_code);
      setStep('code');
    } catch {
      setErrMsg('Échec de l\'envoi. Réessaie.');
    }
    setLoading(false);
  };

  const handleVerify = async () => {
    setErrMsg('');
    if (code.trim().length !== 6) {
      setErrMsg('Saisis le code à 6 chiffres.');
      return;
    }
    if (newPassword.length < 6) {
      setErrMsg('Le nouveau mot de passe doit contenir au moins 6 caractères.');
      return;
    }
    if (newPassword !== confirm) {
      setErrMsg('Les mots de passe ne correspondent pas.');
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('reset-password', {
        body: { action: 'verify', phone: fullPhone(), code: code.trim(), password: newPassword },
      });
      if (error) {
        if (error.message?.includes('rate')) {
          setErrMsg('Trop de tentatives. Réessaie dans une minute.');
        } else {
          setErrMsg('Échec de la vérification. Réessaie.');
        }
        setLoading(false);
        return;
      }
      if (data?.error) {
        const map: Record<string, string> = {
          invalid_code: 'Code incorrect. Vérifie et réessaie.',
          code_expired: 'Le code a expiré. Demande un nouveau code.',
          code_used: 'Ce code a déjà été utilisé. Demande un nouveau code.',
          no_code: 'Aucun code actif. Demande un nouveau code.',
          too_many_attempts: 'Trop de tentatives. Demande un nouveau code.',
          account_not_found: 'Aucun compte associé à ce numéro.',
          weak_password: 'Le mot de passe doit contenir au moins 6 caractères.',
          rate_limited: 'Trop de tentatives. Réessaie dans une minute.',
          update_failed: 'Échec de la mise à jour. Réessaie.',
        };
        setErrMsg(map[data.error] ?? 'Échec de la vérification. Réessaie.');
        setLoading(false);
        return;
      }
      setStep('done');
      setTimeout(onClose, 1800);
    } catch {
      setErrMsg('Échec de la vérification. Réessaie.');
    }
    setLoading(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm px-6" dir="ltr">
      <div className="w-full max-w-sm bg-white rounded-3xl p-7 shadow-2xl">
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ backgroundColor: pink }}>
              <KeyRound className="w-5 h-5 text-white" strokeWidth={2.5} />
            </div>
            <h2 className="text-xl font-black">Mot de passe oublié</h2>
          </div>
          <button onClick={onClose} aria-label="Fermer" className="text-[#707070] active:scale-90 transition-transform">
            <X className="w-6 h-6" />
          </button>
        </div>

        {step === 'done' ? (
          <div className="flex flex-col items-center text-center py-4">
            <div className="w-14 h-14 rounded-full bg-emerald-100 flex items-center justify-center mb-3">
              <Check className="w-7 h-7 text-emerald-600" strokeWidth={2.5} />
            </div>
            <p className="text-[15px] font-semibold text-[#161616]">
              Mot de passe mis à jour ! Tu peux te connecter avec ton nouveau mot de passe.
            </p>
          </div>
        ) : step === 'phone' ? (
          <>
            <p className="text-[#707070] text-sm font-semibold leading-relaxed mb-4">
              Saisis ton numéro de téléphone. Tu recevras un code à 6 chiffres par SMS pour réinitialiser ton mot de passe.
            </p>
            <div className="flex h-[62px] items-center rounded-[15px] bg-[#F1F1F2] px-5 mb-4">
              <button
                type="button"
                onClick={() => setShowCountryPicker(true)}
                className="flex items-center gap-1.5 shrink-0 text-[17px] font-extrabold"
              >
                <span className="text-xl leading-none">{country.flag}</span>
                <span dir="ltr">{country.dialCode}</span>
                <ChevronDown className="h-4 w-4 text-[#707070]" strokeWidth={3} />
              </button>
              <span className="mx-2 h-6 w-px bg-[#bdbdbf]" />
              <input
                type="tel"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSendCode()}
                placeholder="Numéro de téléphone"
                className="min-w-0 flex-1 bg-transparent text-[17px] font-semibold outline-none placeholder:text-[#b9b9bc]"
                dir="ltr"
              />
            </div>
            {errMsg && (
              <div className="mb-3 flex items-center gap-2 rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-red-600 text-xs font-semibold">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errMsg}</span>
              </div>
            )}
            <button
              type="button"
              onClick={handleSendCode}
              disabled={loading}
              className="h-[60px] w-full rounded-full text-[19px] font-black text-white transition-all hover:brightness-95 active:scale-[0.99] disabled:opacity-50 flex items-center justify-center gap-2"
              style={{ backgroundColor: pink }}
            >
              {loading ? (
                <>
                  <Loader2 className="w-6 h-6 animate-spin" />
                  Envoi...
                </>
              ) : (
                'Envoyer le code'
              )}
            </button>
          </>
        ) : (
          <>
            <p className="text-[#707070] text-sm font-semibold leading-relaxed mb-2">
              Code envoyé au <span dir="ltr" className="font-bold text-[#161616]">{fullPhone()}</span>.
            </p>
            {devCode && (
              <div className="mb-3 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-amber-700 text-xs font-semibold">
                Code de test : <span dir="ltr" className="font-mono font-bold">{devCode}</span> (SMS non configuré)
              </div>
            )}
            <input
              type="text"
              inputMode="numeric"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="Code à 6 chiffres"
              className="h-[54px] w-full rounded-[15px] bg-[#F1F1F2] px-5 text-[17px] font-bold tracking-[0.3em] outline-none placeholder:text-[#b9b9bc] placeholder:tracking-normal mb-3 text-center"
              dir="ltr"
            />
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Nouveau mot de passe (min 6)"
              className="h-[54px] w-full rounded-[15px] bg-[#F1F1F2] px-5 text-[16px] font-semibold outline-none placeholder:text-[#b9b9bc] mb-3"
              dir="ltr"
            />
            <input
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleVerify()}
              placeholder="Confirmer le mot de passe"
              className="h-[54px] w-full rounded-[15px] bg-[#F1F1F2] px-5 text-[16px] font-semibold outline-none placeholder:text-[#b9b9bc] mb-3"
              dir="ltr"
            />
            {errMsg && (
              <div className="mb-3 flex items-center gap-2 rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-red-600 text-xs font-semibold">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errMsg}</span>
              </div>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => { setStep('phone'); setErrMsg(''); setCode(''); }}
                className="px-4 py-3 rounded-full bg-[#F1F1F2] text-[#707070] text-sm font-bold active:scale-95 transition-transform"
              >
                Retour
              </button>
              <button
                type="button"
                onClick={handleVerify}
                disabled={loading}
                className="flex-1 h-[54px] rounded-full text-[17px] font-black text-white transition-all hover:brightness-95 active:scale-[0.99] disabled:opacity-50 flex items-center justify-center gap-2"
                style={{ backgroundColor: pink }}
              >
                {loading ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    Vérification...
                  </>
                ) : (
                  'Confirmer'
                )}
              </button>
            </div>
          </>
        )}
      </div>

      {showCountryPicker && (
        <CountryPicker
          selected={country}
          onSelect={(c) => { setCountry(c); setShowCountryPicker(false); }}
          onClose={() => setShowCountryPicker(false)}
        />
      )}
    </div>
  );
}
