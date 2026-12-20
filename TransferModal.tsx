import { useState, useEffect, useCallback } from 'react';
import {
  ArrowLeft, Search, Check, Loader2, AlertCircle, Send, Globe,
  ChevronDown, Users, ArrowRight, X,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { countries } from '@/lib/countries';
import { CURRENCIES, currencyForCountry, currencyInfo, formatCurrency, TRANSFER_DESTINATION_COUNTRIES } from '@/lib/currencies';

interface TransferModalProps {
  onClose: () => void;
  onTransferred: () => void;
}

type Step = 'recipient' | 'amount' | 'review' | 'success';

interface Recipient {
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  phone: string | null;
}

interface ExchangeRate {
  base_currency: string;
  quote_currency: string;
  rate: number;
}

const TRANSFER_ERRORS: Record<string, string> = {
  auth_required: 'يجب تسجيل الدخول أولاً.',
  self_transfer: 'لا يمكنك التحويل إلى حسابك.',
  invalid_amount: 'المبلغ غير صالح.',
  insufficient_balance: 'رصيدك لا يكفي لإتمام التحويل.',
  banned: 'حسابك موقوف ولا يمكنه إجراء تحويلات.',
  sender_wallet_missing: 'محفظتك غير موجودة.',
  recipient_wallet_missing: 'محفظة المستلم غير موجودة.',
  no_exchange_rate: 'لا يوجد سعر صرف متاح لهذه العملة حالياً.',
};

export function TransferModal({ onClose, onTransferred }: TransferModalProps) {
  const { session, wallet } = useAuth();
  const [step, setStep] = useState<Step>('recipient');
  const [searchTerm, setSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState<Recipient[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedRecipient, setSelectedRecipient] = useState<Recipient | null>(null);
  const [countryCode, setCountryCode] = useState('TD');
  const [targetCurrency, setTargetCurrency] = useState('XAF');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [rate, setRate] = useState<number | null>(null);
  const [rateLoading, setRateLoading] = useState(false);
  const [rateError, setRateError] = useState('');
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ amountSent: number; currencySent: string; amountReceived: number; currencyReceived: string; rate: number } | null>(null);

  const senderCurrency = 'XAF';
  const balance = wallet?.balance ?? 0;

  const destinationCountries = TRANSFER_DESTINATION_COUNTRIES.map((code) => {
    const c = countries.find((c) => c.code === code);
    return c ? { code: c.code, name: c.name, nameAr: c.nameAr, flag: c.flag } : null;
  }).filter((c): c is { code: string; name: string; nameAr: string; flag: string } => c !== null);

  const searchUsers = useCallback(async (term: string) => {
    if (!term.trim() || term.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    setSearching(true);
    const { data, error: rpcError } = await supabase.rpc('admin_list_users', { p_search: term.trim() });
    if (rpcError) {
      console.error('user search failed', rpcError);
      setSearchResults([]);
    } else if (Array.isArray(data)) {
      const filtered = (data as Recipient[]).filter((u) => u.user_id !== session?.user.id).slice(0, 10);
      setSearchResults(filtered);
    }
    setSearching(false);
  }, [session?.user.id]);

  useEffect(() => {
    const t = setTimeout(() => searchUsers(searchTerm), 350);
    return () => clearTimeout(t);
  }, [searchTerm, searchUsers]);

  // Update target currency when country changes
  useEffect(() => {
    const c = currencyForCountry(countryCode);
    setTargetCurrency(c);
  }, [countryCode]);

  // Fetch exchange rate when amount or currency changes
  useEffect(() => {
    if (step !== 'amount' && step !== 'review') return;
    const amt = parseFloat(amount) || 0;
    if (amt <= 0 || targetCurrency === senderCurrency) {
      setRate(targetCurrency === senderCurrency ? 1 : null);
      setRateError('');
      return;
    }
    setRateLoading(true);
    setRateError('');
    supabase
      .from('exchange_rates')
      .select('base_currency, quote_currency, rate')
      .eq('base_currency', senderCurrency)
      .eq('quote_currency', targetCurrency)
      .maybeSingle()
      .then(({ data, error: err }) => {
        setRateLoading(false);
        if (err || !data) {
          setRate(null);
          setRateError('لا يوجد سعر صرف متاح لهذه العملة.');
        } else {
          setRate((data as ExchangeRate).rate);
        }
      });
  }, [amount, targetCurrency, senderCurrency, step]);

  const numericAmount = parseFloat(amount) || 0;
  const estimatedReceived = rate ? numericAmount * rate : 0;

  const handleTransfer = async () => {
    if (!selectedRecipient || !session) return;
    setProcessing(true);
    setError('');
    const { data, error: rpcError } = await supabase.rpc('transfer_wallet', {
      p_recipient_id: selectedRecipient.user_id,
      p_amount: numericAmount,
      p_recipient_country: countryCode,
      p_note: note.trim() || null,
    });
    setProcessing(false);
    if (rpcError) {
      console.error('transfer failed', rpcError);
      setError('تعذر إتمام التحويل. حاول مرة أخرى.');
      return;
    }
    const res = data as { success?: boolean; error?: string; amount_sent?: number; currency_sent?: string; amount_received?: number; currency_received?: string; exchange_rate?: number };
    if (!res?.success) {
      setError((res?.error && TRANSFER_ERRORS[res.error]) || 'تعذر إتمام التحويل. حاول مرة أخرى.');
      return;
    }
    setResult({
      amountSent: res.amount_sent ?? numericAmount,
      currencySent: res.currency_sent ?? senderCurrency,
      amountReceived: res.amount_received ?? estimatedReceived,
      currencyReceived: res.currency_received ?? targetCurrency,
      rate: res.exchange_rate ?? rate ?? 1,
    });
    setStep('success');
    onTransferred();
  };

  const canProceedAmount = numericAmount > 0 && numericAmount <= balance && (rate !== null || targetCurrency === senderCurrency);

  const inputCls = 'w-full bg-neutral-800 text-white rounded-xl px-4 py-3.5 text-sm outline-none focus:ring-2 focus:ring-emerald-500 placeholder:text-white/30';

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm" dir="rtl" onClick={() => !processing && onClose()}>
      <div className="w-full sm:max-w-md bg-neutral-900 rounded-t-3xl sm:rounded-3xl border border-neutral-800 max-h-[88vh] overflow-y-auto no-scrollbar" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-center justify-between mb-5 sticky top-0 bg-neutral-900 z-10 px-6 pt-6 pb-3 border-b border-neutral-800">
          {step !== 'recipient' && step !== 'success' ? (
            <button
              onClick={() => setStep(step === 'review' ? 'amount' : 'recipient')}
              disabled={processing}
              className="w-8 h-8 rounded-full bg-neutral-800 flex items-center justify-center active:scale-90 transition-transform disabled:opacity-50"
            >
              <ArrowLeft className="w-4 h-4 text-white rotate-180" />
            </button>
          ) : <div className="w-8" />}
          <h3 className="text-white text-lg font-bold flex items-center gap-2">
            <Send className="w-5 h-5 text-emerald-400" />
            تحويل دولي
          </h3>
          <button onClick={() => !processing && onClose()} disabled={processing} className="w-8 h-8 rounded-full bg-neutral-800 flex items-center justify-center active:scale-90 transition-transform disabled:opacity-50">
            <X className="w-4 h-4 text-white/60" />
          </button>
        </div>

        <div className="px-6 pb-6">
          {/* Step indicator */}
          {step !== 'success' && (
            <div className="flex items-center justify-center gap-1.5 mb-5">
              {(['recipient', 'amount', 'review'] as Step[]).map((s, i) => {
                const currentIdx = (['recipient', 'amount', 'review'] as Step[]).indexOf(step);
                return (
                  <div key={s} className="flex items-center gap-1.5">
                    <div className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold transition-all ${
                      i < currentIdx ? 'bg-emerald-500 text-white' : i === currentIdx ? 'bg-emerald-500 text-white' : 'bg-neutral-700 text-white/40'
                    }`}>
                      {i < currentIdx ? <Check className="w-3 h-3" /> : i + 1}
                    </div>
                    {i < 2 && <div className={`w-8 h-0.5 ${i < currentIdx ? 'bg-emerald-500' : 'bg-neutral-700'}`} />}
                  </div>
                );
              })}
            </div>
          )}

          {/* Step: Recipient search */}
          {step === 'recipient' && (
            <div className="space-y-4">
              <p className="text-white/50 text-sm">ابحث عن المستلم بالاسم أو رقم الهاتف</p>
              <div className="relative">
                <Search className="w-4 h-4 text-white/40 absolute right-4 top-1/2 -translate-y-1/2" />
                <input
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="اسم أو رقم الهاتف"
                  className={`${inputCls} pr-11`}
                  autoFocus
                />
              </div>

              {searching && (
                <div className="flex justify-center py-4"><Loader2 className="w-6 h-6 text-emerald-400 animate-spin" /></div>
              )}

              {!searching && searchTerm.length >= 2 && searchResults.length === 0 && (
                <p className="text-white/40 text-sm text-center py-4">لا توجد نتائج</p>
              )}

              {!searching && searchResults.length > 0 && (
                <div className="space-y-2">
                  {searchResults.map((u) => (
                    <button
                      key={u.user_id}
                      onClick={() => { setSelectedRecipient(u); setStep('amount'); }}
                      className="w-full flex items-center gap-3 bg-neutral-800 hover:bg-neutral-750 border border-neutral-700 rounded-2xl p-3 text-right transition-all active:scale-[0.98]"
                    >
                      <div className="w-11 h-11 rounded-full bg-neutral-700 overflow-hidden shrink-0 flex items-center justify-center text-white/60 font-bold">
                        {u.avatar_url ? <img src={u.avatar_url} alt="" className="w-full h-full object-cover" /> : (u.display_name || '?').charAt(0)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-sm text-white truncate">{u.display_name}</p>
                        {u.phone && <p className="text-white/40 text-xs font-mono mt-0.5" dir="ltr">{u.phone}</p>}
                      </div>
                      <ArrowLeft className="w-4 h-4 text-white/30 shrink-0 rotate-180" />
                    </button>
                  ))}
                </div>
              )}

              {!searching && searchTerm.length < 2 && (
                <div className="bg-neutral-800/50 rounded-xl px-4 py-6 text-center">
                  <Users className="w-8 h-8 text-white/20 mx-auto mb-2" />
                  <p className="text-white/40 text-xs">اكتب اسم المستلم أو رقم هاتفه للبحث</p>
                </div>
              )}
            </div>
          )}

          {/* Step: Amount + country/currency */}
          {step === 'amount' && selectedRecipient && (
            <div className="space-y-4">
              {/* Recipient summary */}
              <div className="flex items-center gap-3 bg-neutral-800 rounded-xl p-3">
                <div className="w-10 h-10 rounded-full bg-neutral-700 overflow-hidden shrink-0 flex items-center justify-center text-white/60 font-bold">
                  {selectedRecipient.avatar_url ? <img src={selectedRecipient.avatar_url} alt="" className="w-full h-full object-cover" /> : (selectedRecipient.display_name || '?').charAt(0)}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-sm text-white truncate">{selectedRecipient.display_name}</p>
                  {selectedRecipient.phone && <p className="text-white/40 text-xs font-mono" dir="ltr">{selectedRecipient.phone}</p>}
                </div>
                <button onClick={() => setStep('recipient')} className="text-emerald-400 text-xs font-bold">تغيير</button>
              </div>

              {/* Country selection */}
              <div>
                <label className="block text-xs font-semibold text-white/50 mb-1.5 flex items-center gap-1">
                  <Globe className="w-3.5 h-3.5" /> بلد المستلم
                </label>
                <div className="relative">
                  <select
                    value={countryCode}
                    onChange={(e) => setCountryCode(e.target.value)}
                    className={`${inputCls} appearance-none pr-4 pl-10 cursor-pointer`}
                  >
                    {destinationCountries.map((c) => (
                      <option key={c.code} value={c.code}>{c.flag} {c.nameAr} ({c.code})</option>
                    ))}
                  </select>
                  <ChevronDown className="w-4 h-4 text-white/40 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              {/* Target currency (auto-derived, shown as info) */}
              <div className="bg-neutral-800/50 rounded-xl px-4 py-3 flex items-center justify-between">
                <span className="text-white/50 text-xs">عملة الاستلام</span>
                <span className="text-white font-bold text-sm">
                  {CURRENCIES[targetCurrency]?.symbol ?? targetCurrency} {targetCurrency} — {currencyInfo(targetCurrency).nameAr}
                </span>
              </div>

              {/* Amount input */}
              <div>
                <label className="block text-xs font-semibold text-white/50 mb-1.5">مبلغ التحويل</label>
                <div className="relative">
                  <input
                    type="number"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0"
                    className={`${inputCls} text-center text-2xl font-bold`}
                    dir="ltr"
                    autoFocus
                  />
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-white/40 text-sm">{currencyInfo(senderCurrency).symbol}</span>
                </div>
                <p className="text-white/40 text-xs mt-1.5">رصيدك المتاح: {formatCurrency(balance, senderCurrency)}</p>
              </div>

              {/* Live conversion preview */}
              {numericAmount > 0 && (
                <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-xl px-4 py-3">
                  {rateLoading ? (
                    <div className="flex items-center gap-2 text-white/50 text-xs">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> جاري حساب سعر الصرف...
                    </div>
                  ) : rateError ? (
                    <p className="text-red-400 text-xs">{rateError}</p>
                  ) : rate !== null ? (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-white/50">يستلم</span>
                        <span className="text-emerald-400 font-bold">{formatCurrency(estimatedReceived, targetCurrency)}</span>
                      </div>
                      {targetCurrency !== senderCurrency && (
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-white/40">سعر الصرف</span>
                          <span className="text-white/50 font-mono" dir="ltr">1 {senderCurrency} = {rate.toFixed(6)} {targetCurrency}</span>
                        </div>
                      )}
                    </div>
                  ) : null}
                </div>
              )}

              {/* Note */}
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={300}
                placeholder="ملاحظة (اختياري)"
                className={inputCls}
              />

              {error && (
                <div className="flex items-center gap-2 rounded-xl bg-red-500/10 border border-red-500/20 px-3 py-2 text-red-400 text-xs font-semibold">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <button
                onClick={() => { setError(''); setStep('review'); }}
                disabled={!canProceedAmount}
                className="w-full py-3.5 rounded-xl bg-emerald-500 text-white font-semibold text-sm hover:bg-emerald-600 transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                مراجعة التحويل
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Step: Review */}
          {step === 'review' && selectedRecipient && (
            <div className="space-y-4">
              <div className="bg-neutral-800 rounded-2xl p-5 space-y-3">
                <div className="text-center pb-3 border-b border-neutral-700">
                  <p className="text-white/40 text-xs mb-1">المستلم</p>
                  <p className="text-white font-bold">{selectedRecipient.display_name}</p>
                  {selectedRecipient.phone && <p className="text-white/40 text-xs font-mono mt-0.5" dir="ltr">{selectedRecipient.phone}</p>}
                  <p className="text-white/50 text-xs mt-1">
                    {countries.find((c) => c.code === countryCode)?.flag} {countries.find((c) => c.code === countryCode)?.nameAr}
                  </p>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-white/50 text-sm">المبلغ المخصوم منك</span>
                  <span className="text-white font-bold">{formatCurrency(numericAmount, senderCurrency)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-white/50 text-sm">المبلغ المستلم</span>
                  <span className="text-emerald-400 font-bold text-lg">{formatCurrency(estimatedReceived, targetCurrency)}</span>
                </div>
                {targetCurrency !== senderCurrency && rate && (
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-white/40">سعر الصرف</span>
                    <span className="text-white/50 font-mono" dir="ltr">1 {senderCurrency} = {rate.toFixed(6)} {targetCurrency}</span>
                  </div>
                )}
                {note.trim() && (
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-white/40">ملاحظة</span>
                    <span className="text-white/60">{note.trim()}</span>
                  </div>
                )}
              </div>

              <div className="bg-amber-500/10 border border-amber-500/20 rounded-xl px-4 py-3 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <p className="text-amber-400/80 text-[11px] leading-relaxed">
                  سيتم خصف المبلغ فوراً من محفظتك وإضافته إلى محفظة المستلم بالعملة المحددة. لا يمكن التراجع عن التحويل بعد التأكيد.
                </p>
              </div>

              {error && (
                <div className="flex items-center gap-2 rounded-xl bg-red-500/10 border border-red-500/20 px-3 py-2 text-red-400 text-xs font-semibold">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <button
                onClick={handleTransfer}
                disabled={processing}
                className="w-full py-4 rounded-xl bg-emerald-500 text-white font-bold text-sm hover:bg-emerald-600 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {processing ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    جاري التحويل...
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    تأكيد التحويل — {formatCurrency(numericAmount, senderCurrency)}
                  </>
                )}
              </button>
            </div>
          )}

          {/* Step: Success */}
          {step === 'success' && result && (
            <div className="text-center py-8">
              <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-emerald-500/20 flex items-center justify-center">
                <Check className="w-8 h-8 text-emerald-400" strokeWidth={2.5} />
              </div>
              <p className="text-white text-lg font-bold mb-2">تم التحويل بنجاح!</p>
              <div className="bg-neutral-800 rounded-2xl p-4 space-y-2 text-sm mt-4">
                <div className="flex items-center justify-between">
                  <span className="text-white/50">تم خصم</span>
                  <span className="text-white font-bold">{formatCurrency(result.amountSent, result.currencySent)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-white/50">وصل إلى المستلم</span>
                  <span className="text-emerald-400 font-bold">{formatCurrency(result.amountReceived, result.currencyReceived)}</span>
                </div>
                {result.currencySent !== result.currencyReceived && (
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-white/40">بسعر صرف</span>
                    <span className="text-white/50 font-mono" dir="ltr">1 {result.currencySent} = {result.rate.toFixed(6)} {result.currencyReceived}</span>
                  </div>
                )}
              </div>
              <button onClick={onClose} className="mt-6 px-8 py-3 rounded-full bg-emerald-500 text-white text-sm font-bold hover:bg-emerald-600 transition-colors">
                تم
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
