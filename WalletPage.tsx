import { useState, useEffect, useCallback } from 'react';
import {
  ArrowLeft, Plus, Minus, Wallet as WalletIcon, Check,
  ArrowDownCircle, ArrowUpCircle, Gift, TrendingUp, Loader2,
  Copy, Smartphone, ChevronLeft, AlertCircle, Send,
  ImagePlus, X, Clock,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { TransferModal } from '@/components/TransferModal';
import { formatCurrency } from '@/lib/currencies';

interface WalletPageProps {
  onExit: () => void;
}

interface Transaction {
  id: string;
  user_id: string;
  type: 'topup' | 'withdraw' | 'earnings' | 'reward' | 'admin_adjust' | 'transfer' | 'transfer_in';
  amount: number;
  description: string | null;
  created_at: string;
}

interface TopupRequest {
  id: string;
  amount: number;
  payment_method: 'airtel' | 'moov';
  transaction_id: string | null;
  receipt_url: string | null;
  status: 'pending' | 'approved' | 'rejected';
  reject_reason: string | null;
  created_at: string;
}

interface WithdrawalRequest {
  id: string;
  amount: number;
  fee_amount: number;
  net_amount: number;
  payment_method: 'airtel' | 'moov';
  phone_number: string;
  status: 'pending' | 'approved' | 'rejected';
  reject_reason: string | null;
  created_at: string;
}

const MIN_WITHDRAW = 1000;
const WITHDRAW_FEE_RATE = 0.10;
type WithdrawMethod = 'airtel' | 'moov';
type WithdrawStep = 'amount' | 'method' | 'phone';

const WITHDRAW_METHODS: { id: WithdrawMethod; label: string; sub: string; color: string; bgColor: string }[] = [
  { id: 'airtel', label: 'Airtel Money', sub: 'استلام عبر Airtel', color: 'text-red-400', bgColor: 'bg-red-500/15' },
  { id: 'moov', label: 'Moov Money', sub: 'استلام عبر Moov / Tigo', color: 'text-blue-400', bgColor: 'bg-blue-500/15' },
];

const QUICK_AMOUNTS = [500, 1000, 2500, 5000, 10000, 25000];

const TYPE_META: Record<Transaction['type'], { label: string; icon: typeof Plus; color: string }> = {
  topup: { label: 'شحن', icon: ArrowDownCircle, color: 'text-emerald-400' },
  withdraw: { label: 'سحب', icon: ArrowUpCircle, color: 'text-orange-400' },
  earnings: { label: 'أرباح', icon: TrendingUp, color: 'text-blue-400' },
  reward: { label: 'مكافأة', icon: Gift, color: 'text-yellow-400' },
  admin_adjust: { label: 'تعديل من الإدارة', icon: WalletIcon, color: 'text-sky-400' },
  transfer: { label: 'تحويل صادر', icon: Send, color: 'text-pink-400' },
  transfer_in: { label: 'تحويل وارد', icon: ArrowDownCircle, color: 'text-emerald-400' },
};

type PaymentMethod = 'airtel' | 'moov';
type TopupStep = 'amount' | 'method' | 'details';

const PAYMENT_METHODS: { id: PaymentMethod; label: string; sub: string; color: string; bgColor: string }[] = [
  { id: 'airtel', label: 'Airtel Money', sub: 'Airtel - تشاد', color: 'text-red-400', bgColor: 'bg-red-500/15' },
  { id: 'moov', label: 'Moov Money', sub: 'Tigo / Flooz - تشاد', color: 'text-blue-400', bgColor: 'bg-blue-500/15' },
];

const DEPOSIT_NUMBERS: Record<PaymentMethod, string> = {
  airtel: '66639037',
  moov: '95462749',
};

const WITHDRAW_ERRORS: Record<string, string> = {
  insufficient_balance: 'رصيدك لا يكفي لتغطية المبلغ مع الرسوم.',
  invalid_phone: 'رقم الهاتف غير صالح.',
  invalid_amount: 'المبلغ غير صالح.',
  banned: 'حسابك موقوف ولا يمكنه إجراء عمليات سحب.',
  auth_required: 'يجب تسجيل الدخول أولاً.',
};
const GENERIC_WALLET_ERROR = 'تعذر إتمام العملية. حاول مرة أخرى.';

function timeAgoTx(dateStr: string): string {
  const d = new Date(dateStr);
  const now = new Date();
  const diff = now.getTime() - d.getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'الآن';
  if (min < 60) return `قبل ${min} د`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `قبل ${hr} س`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `قبل ${day} يوم`;
  return d.toLocaleDateString('ar');
}

export function WalletPage({ onExit }: WalletPageProps) {
  const { session, wallet, refreshWallet } = useAuth();
  const [showAddMoney, setShowAddMoney] = useState(false);
  const [showWithdraw, setShowWithdraw] = useState(false);
  const [showTransfer, setShowTransfer] = useState(false);
  const [customAmount, setCustomAmount] = useState('');
  const [selectedAmount, setSelectedAmount] = useState<number | null>(null);
  const [processing, setProcessing] = useState(false);
  const [success, setSuccess] = useState(false);
  const [successAmount, setSuccessAmount] = useState(0);
  const [successPending, setSuccessPending] = useState(false);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [topupRequests, setTopupRequests] = useState<TopupRequest[]>([]);
  const [withdrawalRequests, setWithdrawalRequests] = useState<WithdrawalRequest[]>([]);
  const [loadingTx, setLoadingTx] = useState(true);

  // Top-up multi-step state
  const [topupStep, setTopupStep] = useState<TopupStep>('amount');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | null>(null);
  const [transactionId, setTransactionId] = useState('');
  const [walletError, setWalletError] = useState('');
  const [copied, setCopied] = useState(false);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);

  // Withdraw multi-step state
  const [withdrawStep, setWithdrawStep] = useState<WithdrawStep>('amount');
  const [withdrawMethod, setWithdrawMethod] = useState<WithdrawMethod | null>(null);
  const [withdrawPhone, setWithdrawPhone] = useState('');
  const [withdrawSuccess, setWithdrawSuccess] = useState(false);
  const [withdrawSuccessAmount, setWithdrawSuccessAmount] = useState(0);

  useEffect(() => { refreshWallet(); }, [refreshWallet]);

  const loadTransactions = useCallback(async () => {
    if (!session) return;
    setLoadingTx(true);
    const { data } = await supabase
      .from('wallet_transactions')
      .select('*')
      .eq('user_id', session.user.id)
      .order('created_at', { ascending: false })
      .limit(50);
    setTransactions((data as Transaction[]) || []);

    const { data: reqData } = await supabase
      .from('topup_requests')
      .select('*')
      .eq('user_id', session.user.id)
      .order('created_at', { ascending: false })
      .limit(20);
    setTopupRequests((reqData as TopupRequest[]) || []);

    const { data: wdData } = await supabase
      .from('withdrawal_requests')
      .select('*')
      .eq('user_id', session.user.id)
      .order('created_at', { ascending: false })
      .limit(20);
    setWithdrawalRequests((wdData as WithdrawalRequest[]) || []);

    setLoadingTx(false);
  }, [session]);

  useEffect(() => { loadTransactions(); }, [loadTransactions]);

  const resetTopup = () => {
    setShowAddMoney(false);
    setSelectedAmount(null);
    setCustomAmount('');
    setTopupStep('amount');
    setPaymentMethod(null);
    setTransactionId('');
    setWalletError('');
    setCopied(false);
    setReceiptFile(null);
    setReceiptPreview(null);
  };

  const resetWithdraw = () => {
    setShowWithdraw(false);
    setSelectedAmount(null);
    setCustomAmount('');
    setWalletError('');
    setWithdrawStep('amount');
    setWithdrawMethod(null);
    setWithdrawPhone('');
  };

  const handleSuccess = (amount: number, pending = false) => {
    setSuccessAmount(amount);
    setSuccessPending(pending);
    setSuccess(true);
    setTimeout(() => {
      setSuccess(false);
      resetTopup();
      resetWithdraw();
    }, 2200);
  };

  const handleReceiptChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setReceiptFile(file);
    const reader = new FileReader();
    reader.onload = (ev) => setReceiptPreview(ev.target?.result as string);
    reader.readAsDataURL(file);
  };

  const uploadReceipt = async (): Promise<string | null> => {
    if (!receiptFile || !session) return null;
    const rawExt = (receiptFile.name.split('.').pop() || 'jpg').toLowerCase();
    const ext = /^[a-z0-9]{1,5}$/.test(rawExt) ? rawExt : 'jpg';
    const path = `${session.user.id}/${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from('receipts').upload(path, receiptFile, {
      cacheControl: '3600',
      upsert: false,
      contentType: receiptFile.type || 'image/jpeg',
    });
    if (error) {
      console.error('receipt upload failed', error);
      return null;
    }
    return path;
  };

  const handleTopupConfirm = async () => {
    const amount = selectedAmount ?? (parseInt(customAmount, 10) || 0);
    if (!amount || amount <= 0 || !session) return;
    if (!paymentMethod) return;
    setProcessing(true);
    setWalletError('');

    let receiptUrl: string | null = null;
    if (receiptFile) {
      receiptUrl = await uploadReceipt();
      if (!receiptUrl) {
        setWalletError('تعذر رفع الإيصال. تأكد أنه صورة بحجم أقل من 10 ميغابايت وحاول مرة أخرى.');
        setProcessing(false);
        return;
      }
    }
    const { error } = await supabase.from('topup_requests').insert({
      user_id: session.user.id,
      amount,
      payment_method: paymentMethod,
      transaction_id: transactionId.trim().slice(0, 100) || null,
      receipt_url: receiptUrl,
    });
    if (error) {
      console.error('topup request failed', error);
      setWalletError(GENERIC_WALLET_ERROR);
    } else {
      await loadTransactions();
      handleSuccess(amount, true);
    }
    setProcessing(false);
  };

  const handleWithdraw = async () => {
    const amount = selectedAmount ?? (parseInt(customAmount, 10) || 0);
    if (!amount || amount <= 0 || !session || !withdrawMethod) return;
    setProcessing(true);
    setWalletError('');
    const { data, error } = await supabase.rpc('request_withdrawal', {
      p_amount: amount,
      p_method: withdrawMethod,
      p_phone: withdrawPhone.trim(),
    });
    const result = data as { success?: boolean; error?: string } | null;
    if (error || !result?.success) {
      if (error) console.error('withdrawal request failed', error);
      setWalletError((result?.error && WITHDRAW_ERRORS[result.error]) || GENERIC_WALLET_ERROR);
    } else {
      await Promise.all([refreshWallet(), loadTransactions()]);
      setWithdrawSuccessAmount(amount);
      setWithdrawSuccess(true);
      setTimeout(() => {
        setWithdrawSuccess(false);
        resetWithdraw();
      }, 2500);
    }
    setProcessing(false);
  };

  const copyDepositNumber = () => {
    if (!paymentMethod) return;
    navigator.clipboard?.writeText(DEPOSIT_NUMBERS[paymentMethod]);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const balance = wallet?.balance ?? 0;
  const modalAmount = selectedAmount ?? (parseInt(customAmount, 10) || 0);

  const todayEarnings = transactions
    .filter((tx) => tx.type === 'earnings' && new Date(tx.created_at).toDateString() === new Date().toDateString())
    .reduce((sum, tx) => sum + tx.amount, 0);
  const totalEarnings = transactions
    .filter((tx) => tx.type === 'earnings')
    .reduce((sum, tx) => sum + tx.amount, 0);

  const canConfirmTopup = transactionId.trim().length >= 4 || receiptFile !== null;

  const withdrawFee = Math.round(modalAmount * WITHDRAW_FEE_RATE);
  const withdrawTotal = modalAmount + withdrawFee;

  const canConfirmWithdraw = withdrawMethod !== null
    && withdrawPhone.trim().length >= 6
    && modalAmount >= MIN_WITHDRAW
    && withdrawTotal <= balance;

  const renderAmountPicker = () => (
    <>
      <div className="grid grid-cols-3 gap-2.5 mb-4">
        {QUICK_AMOUNTS.map((amt) => (
          <button
            key={amt}
            onClick={() => { setSelectedAmount(amt); setCustomAmount(''); }}
            className={`py-3 rounded-xl font-semibold text-sm transition-all ${
              selectedAmount === amt ? 'bg-emerald-500 text-white scale-105' : 'bg-neutral-800 text-white/70 hover:bg-neutral-700'
            }`}
          >
            {amt.toLocaleString('fr-FR')}
          </button>
        ))}
      </div>
      <div className="relative mb-4">
        <input
          type="number"
          placeholder="مبلغ مخصص"
          value={customAmount}
          onChange={(e) => { setCustomAmount(e.target.value); setSelectedAmount(null); }}
          className="w-full bg-neutral-800 text-white rounded-xl px-4 py-3.5 text-sm outline-none focus:ring-2 focus:ring-emerald-500 placeholder:text-white/30 text-center"
          dir="ltr"
        />
        <span className="absolute left-4 top-1/2 -translate-y-1/2 text-white/30 text-sm">FCFA</span>
      </div>
    </>
  );

  const renderSuccessModal = (isWithdraw: boolean) => (
    <div className="text-center py-8">
      <div className={`w-16 h-16 mx-auto mb-4 rounded-full flex items-center justify-center ${successPending ? 'bg-amber-500/20' : isWithdraw ? 'bg-orange-500/20' : 'bg-emerald-500/20'}`}>
        {successPending ? <Clock className="w-8 h-8 text-amber-400" /> : <Check className={`w-8 h-8 ${isWithdraw ? 'text-orange-400' : 'text-emerald-400'}`} />}
      </div>
      <p className="text-white text-lg font-semibold">
        {successPending ? 'تم إرسال طلب الشحن' : isWithdraw ? 'تم السحب بنجاح' : 'تم الشحن بنجاح'}
      </p>
      <p className="text-white/60 text-sm mt-1">
        {successPending
          ? `${successAmount.toLocaleString('fr-FR')} FCFA — قيد المراجعة`
          : isWithdraw
            ? `تم سحب ${successAmount.toLocaleString('fr-FR')} FCFA`
            : `رصيدك الجديد: ${wallet?.balance.toLocaleString('fr-FR')} FCFA`
        }
      </p>
      {successPending && (
        <p className="text-amber-400/70 text-xs mt-2">سيتم إضافة الرصيد بعد تأكيد العملية</p>
      )}
    </div>
  );

  const renderStepIndicator = () => (
    <div className="flex items-center justify-center gap-1.5 mb-5">
      {(['amount', 'method', 'details'] as TopupStep[]).map((step) => {
        const stepNum = ['amount', 'method', 'details'].indexOf(step);
        const currentNum = ['amount', 'method', 'details'].indexOf(topupStep);
        const isActive = stepNum === currentNum;
        const isDone = stepNum < currentNum;
        return (
          <div key={step} className="flex items-center gap-1.5">
            <div className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold transition-all ${
              isDone ? 'bg-emerald-500 text-white' : isActive ? 'bg-emerald-500 text-white' : 'bg-neutral-700 text-white/40'
            }`}>
              {isDone ? <Check className="w-3 h-3" /> : stepNum + 1}
            </div>
            {stepNum < 2 && <div className={`w-8 h-0.5 ${isDone ? 'bg-emerald-500' : 'bg-neutral-700'}`} />}
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="fixed inset-0 bg-black flex items-center justify-center overflow-hidden" dir="rtl">
      <div className="relative w-full h-full max-w-md mx-auto bg-neutral-950 overflow-hidden sm:my-4 sm:rounded-3xl sm:border sm:border-neutral-800 sm:h-[calc(100vh-2rem)]">
        {/* Header */}
        <div className="sticky top-0 z-30 bg-neutral-900/95 backdrop-blur-lg border-b border-neutral-800 px-4 py-3 flex items-center gap-3">
          <button onClick={onExit} className="w-10 h-10 rounded-full bg-neutral-800 flex items-center justify-center hover:bg-neutral-700 transition-colors active:scale-90">
            <ArrowLeft className="w-5 h-5 text-white" />
          </button>
          <h1 className="text-white font-bold text-lg flex items-center gap-2">
            <WalletIcon className="w-5 h-5 text-emerald-400" />
            المحفظة
          </h1>
        </div>

        <div className="overflow-y-auto no-scrollbar h-[calc(100%-64px)]">
          <div className="p-6 space-y-5">
            {/* Balance card */}
            <div className="bg-gradient-to-br from-emerald-600/20 to-neutral-900/40 rounded-3xl border border-emerald-600/20 p-6 text-center">
              <p className="text-white/50 text-sm mb-2">إجمالي الرصيد</p>
              <p className="text-5xl font-bold text-white tracking-tight">{balance.toLocaleString('fr-FR')}</p>
              <p className="text-white/40 text-lg font-semibold mt-1">FCFA (XAF)</p>
            </div>

            {/* Earnings stats */}
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-neutral-900 rounded-2xl border border-neutral-800 p-4 text-center">
                <TrendingUp className="w-5 h-5 text-white/40 mx-auto mb-1.5" />
                <p className="text-white/50 text-[11px] mb-0.5">أرباح اليوم</p>
                <p className="text-white font-bold text-sm">{todayEarnings.toLocaleString('fr-FR')} <span className="text-white/30 text-xs">FCFA</span></p>
              </div>
              <div className="bg-neutral-900 rounded-2xl border border-neutral-800 p-4 text-center">
                <Gift className="w-5 h-5 text-white/40 mx-auto mb-1.5" />
                <p className="text-white/50 text-[11px] mb-0.5">إجمالي الأرباح</p>
                <p className="text-white font-bold text-sm">{totalEarnings.toLocaleString('fr-FR')} <span className="text-white/30 text-xs">FCFA</span></p>
              </div>
            </div>

            {/* Action buttons */}
            <div className="space-y-3">
              <button
                onClick={() => setShowTransfer(true)}
                disabled={!session}
                className="w-full py-4 rounded-2xl bg-emerald-500 text-white font-bold text-sm hover:bg-emerald-600 transition-colors disabled:opacity-40 flex items-center justify-center gap-2 active:scale-[0.99]"
              >
                <Send className="w-5 h-5" strokeWidth={2.5} />
                تحويل دولي
              </button>
              <div className="grid grid-cols-2 gap-3">
                <button
                  disabled
                  className="py-4 rounded-2xl bg-neutral-800/50 text-white/30 font-bold text-sm cursor-not-allowed flex items-center justify-center gap-2"
                >
                  <Plus className="w-5 h-5" strokeWidth={2.5} />
                  شحن الرصيد
                </button>
                <button
                  disabled
                  className="py-4 rounded-2xl bg-neutral-800/50 text-white/30 font-bold text-sm cursor-not-allowed flex items-center justify-center gap-2 border border-neutral-700/50"
                >
                  <Minus className="w-5 h-5" strokeWidth={2.5} />
                  سحب الأرباح
                </button>
              </div>
              <div className="bg-neutral-800/40 rounded-xl px-4 py-2.5 text-center">
                <p className="text-white/30 text-xs font-semibold">الشحن والسحب معطلان مؤقتاً — التحويل الدولي متاح</p>
              </div>
            </div>

            {/* Wallet info */}
            <div className="bg-neutral-900 rounded-2xl border border-neutral-800 p-5">
              <h3 className="text-white font-semibold text-sm mb-3">معلومات المحفظة</h3>
              <div className="space-y-2.5 text-sm">
                <div className="flex justify-between">
                  <span className="text-white/50">العملة</span>
                  <span className="text-white font-medium">FCFA (فرنك وسط أفريقي)</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-white/50">الحالة</span>
                  <span className="text-emerald-400 font-medium">نشطة — التحويل الدولي متاح</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-white/50">آخر تحديث</span>
                  <span className="text-white font-medium text-xs">
                    {wallet ? new Date(wallet.updated_at).toLocaleDateString('ar') : '-'}
                  </span>
                </div>
              </div>
            </div>

            {/* Pending topup requests — hidden while wallet is disabled */}
            {false && topupRequests.filter(r => r.status === 'pending').length > 0 && (
              <div>
                <h3 className="text-white font-semibold text-sm mb-3 px-1">طلبات الشحن قيد المراجعة</h3>
                <div className="space-y-2">
                  {topupRequests.filter(r => r.status === 'pending').map((req) => (
                    <div key={req.id} className="flex items-center gap-3 bg-amber-500/10 rounded-xl border border-amber-500/20 px-4 py-3">
                      <div className="w-9 h-9 rounded-full bg-amber-500/20 flex items-center justify-center shrink-0">
                        <Clock className="w-4 h-4 text-amber-400" style={{ width: 18, height: 18 }} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-amber-400 text-sm font-medium">
                          {req.payment_method === 'airtel' ? 'Airtel Money' : 'Moov Money'}
                        </p>
                        <p className="text-white/40 text-[11px]">{timeAgoTx(req.created_at)}</p>
                      </div>
                      <div className="text-left shrink-0">
                        <p className="text-amber-400 text-sm font-bold">+{req.amount.toLocaleString('fr-FR')}</p>
                        <p className="text-amber-400/60 text-[10px]">قيد المراجعة</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Rejected topup requests — hidden while wallet is disabled */}
            {false && topupRequests.filter(r => r.status === 'rejected').length > 0 && (
              <div>
                <h3 className="text-white font-semibold text-sm mb-3 px-1">طلبات شحن مرفوضة</h3>
                <div className="space-y-2">
                  {topupRequests.filter(r => r.status === 'rejected').map((req) => (
                    <div key={req.id} className="bg-red-500/10 rounded-xl border border-red-500/20 px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-full bg-red-500/20 flex items-center justify-center shrink-0">
                          <X className="w-4 h-4 text-red-400" style={{ width: 18, height: 18 }} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-red-400 text-sm font-medium">
                            {req.payment_method === 'airtel' ? 'Airtel Money' : 'Moov Money'}
                          </p>
                          <p className="text-white/40 text-[11px]">{timeAgoTx(req.created_at)}</p>
                        </div>
                        <div className="text-left shrink-0">
                          <p className="text-red-400 text-sm font-bold">{req.amount.toLocaleString('fr-FR')}</p>
                          <p className="text-red-400/60 text-[10px]">مرفوض</p>
                        </div>
                      </div>
                      {req.reject_reason && (
                        <p className="text-red-400/70 text-[11px] mt-2 pr-12">{req.reject_reason}</p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Pending withdrawal requests — hidden while wallet is disabled */}
            {false && withdrawalRequests.filter(r => r.status === 'pending').length > 0 && (
              <div>
                <h3 className="text-white font-semibold text-sm mb-3 px-1">طلبات سحب قيد المراجعة</h3>
                <div className="space-y-2">
                  {withdrawalRequests.filter(r => r.status === 'pending').map((req) => (
                    <div key={req.id} className="flex items-center gap-3 bg-orange-500/10 rounded-xl border border-orange-500/20 px-4 py-3">
                      <div className="w-9 h-9 rounded-full bg-orange-500/20 flex items-center justify-center shrink-0">
                        <Clock className="text-orange-400" style={{ width: 18, height: 18 }} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-orange-400 text-sm font-medium">
                          {req.payment_method === 'airtel' ? 'Airtel Money' : 'Moov Money'}
                        </p>
                        <p className="text-white/40 text-[11px]" dir="ltr">{req.phone_number}</p>
                      </div>
                      <div className="text-left shrink-0">
                        <p className="text-orange-400 text-sm font-bold">-{req.amount.toLocaleString('fr-FR')}</p>
                        <p className="text-orange-400/60 text-[10px]">قيد المراجعة</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Rejected withdrawal requests — hidden while wallet is disabled */}
            {false && withdrawalRequests.filter(r => r.status === 'rejected').length > 0 && (
              <div>
                <h3 className="text-white font-semibold text-sm mb-3 px-1">طلبات سحب مرفوضة</h3>
                <div className="space-y-2">
                  {withdrawalRequests.filter(r => r.status === 'rejected').map((req) => (
                    <div key={req.id} className="bg-red-500/10 rounded-xl border border-red-500/20 px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-full bg-red-500/20 flex items-center justify-center shrink-0">
                          <X className="text-red-400" style={{ width: 18, height: 18 }} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-red-400 text-sm font-medium">
                            {req.payment_method === 'airtel' ? 'Airtel Money' : 'Moov Money'}
                          </p>
                          <p className="text-white/40 text-[11px]" dir="ltr">{req.phone_number}</p>
                        </div>
                        <div className="text-left shrink-0">
                          <p className="text-red-400 text-sm font-bold">+{req.amount.toLocaleString('fr-FR')}</p>
                          <p className="text-red-400/60 text-[10px]">تم الاسترجاع</p>
                        </div>
                      </div>
                      {req.reject_reason && (
                        <p className="text-red-400/70 text-[11px] mt-2 pr-12">{req.reject_reason}</p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Transaction history */}
            <div>
              <h3 className="text-white font-semibold text-sm mb-3 px-1">سجل المعاملات</h3>
              {loadingTx ? (
                <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 text-white/30 animate-spin" /></div>
              ) : transactions.length === 0 ? (
                <div className="bg-neutral-900 rounded-2xl border border-neutral-800 p-8 text-center">
                  <WalletIcon className="w-8 h-8 text-white/20 mx-auto mb-2" />
                  <p className="text-white/40 text-sm">لا توجد معاملات بعد</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {transactions.map((tx) => {
                    const meta = TYPE_META[tx.type] ?? TYPE_META.admin_adjust;
                    const isPositive = tx.amount > 0;
                    return (
                      <div key={tx.id} className="flex items-center gap-3 bg-neutral-900 rounded-xl border border-neutral-800 px-4 py-3">
                        <div className={`w-9 h-9 rounded-full bg-neutral-800 flex items-center justify-center shrink-0`}>
                          <meta.icon className={`w-4 h-4 ${meta.color}`} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className={`text-sm font-medium ${meta.color}`}>{meta.label}</p>
                          {tx.description && <p className="text-white/40 text-[11px] truncate mt-0.5">{tx.description}</p>}
                          <p className="text-white/30 text-[10px] mt-0.5">{timeAgoTx(tx.created_at)}</p>
                        </div>
                        <div className="text-left shrink-0">
                          <p className={`text-sm font-bold ${isPositive ? 'text-emerald-400' : 'text-orange-400'}`}>
                            {isPositive ? '+' : ''}{tx.amount.toLocaleString('fr-FR')}
                          </p>
                          <p className="text-white/30 text-[10px]">FCFA</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Top-up and Withdraw modals disabled until project completion */}
        {showAddMoney && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm" onClick={() => !processing && resetTopup()}>
            <div className="w-full sm:max-w-md bg-neutral-900 rounded-t-3xl sm:rounded-3xl p-6 border border-neutral-800 max-h-[85vh] overflow-y-auto no-scrollbar" onClick={(e) => e.stopPropagation()}>
              {success ? (
                renderSuccessModal(false)
              ) : (
                <>
                  {/* Back button for multi-step */}
                  <div className="flex items-center justify-between mb-4">
                    {topupStep !== 'amount' ? (
                      <button
                        onClick={() => setTopupStep(topupStep === 'details' ? 'method' : 'amount')}
                        disabled={processing}
                        className="w-8 h-8 rounded-full bg-neutral-800 flex items-center justify-center active:scale-90 transition-transform disabled:opacity-50"
                      >
                        <ChevronLeft className="w-4 h-4 text-white rotate-180" />
                      </button>
                    ) : <div className="w-8" />}
                    <h3 className="text-white text-lg font-bold">شحن الرصيد</h3>
                    <button onClick={() => !processing && resetTopup()} disabled={processing} className="w-8 h-8 rounded-full bg-neutral-800 flex items-center justify-center active:scale-90 transition-transform disabled:opacity-50">
                      <span className="text-white/60 text-sm">✕</span>
                    </button>
                  </div>

                  {renderStepIndicator()}

                  {/* Step 1: Amount */}
                  {topupStep === 'amount' && (
                    <>
                      <p className="text-white/50 text-sm mb-4 text-center">اختر المبلغ أو أدخل مبلغاً مخصصاً</p>
                      {renderAmountPicker()}
                      <button
                        onClick={() => setTopupStep('method')}
                        disabled={!selectedAmount && !customAmount}
                        className="w-full py-3.5 rounded-xl bg-emerald-500 text-white font-semibold text-sm hover:bg-emerald-600 transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                      >
                        التالي — {modalAmount.toLocaleString('fr-FR')} FCFA
                      </button>
                    </>
                  )}

                  {/* Step 2: Payment method selection */}
                  {topupStep === 'method' && (
                    <>
                      <p className="text-white/50 text-sm mb-4 text-center">اختر وسيلة الدفع</p>
                      <div className="space-y-2.5 mb-5">
                        {PAYMENT_METHODS.map((method) => (
                          <button
                            key={method.id}
                            onClick={() => setPaymentMethod(method.id)}
                            className={`w-full flex items-center gap-3 px-4 py-4 rounded-2xl border transition-all active:scale-[0.98] ${
                              paymentMethod === method.id
                                ? `${method.bgColor} border-current ${method.color}`
                                : 'bg-neutral-800 border-neutral-700 hover:bg-neutral-750'
                            }`}
                          >
                            <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${method.bgColor}`}>
                              <Smartphone className={`w-5 h-5 ${method.color}`} />
                            </div>
                            <div className="flex-1 text-right">
                              <p className={`font-bold text-sm ${paymentMethod === method.id ? method.color : 'text-white'}`}>{method.label}</p>
                              <p className="text-white/40 text-[11px] mt-0.5">{method.sub}</p>
                            </div>
                            <div className={`w-5 h-5 rounded-full border-2 shrink-0 transition-all ${
                              paymentMethod === method.id ? `border-current ${method.color} ${method.bgColor}` : 'border-neutral-600'
                            }`}>
                              {paymentMethod === method.id && (
                                <div className={`w-full h-full rounded-full ${method.color} flex items-center justify-center`}>
                                  <Check className="w-3 h-3 text-white" />
                                </div>
                              )}
                            </div>
                          </button>
                        ))}
                      </div>
                      <div className="bg-neutral-800/50 rounded-xl px-4 py-3 mb-4 text-center">
                        <p className="text-white/40 text-xs">المبلغ: <span className="text-emerald-400 font-bold">{modalAmount.toLocaleString('fr-FR')} FCFA</span></p>
                      </div>
                      <button
                        onClick={() => paymentMethod && setTopupStep('details')}
                        disabled={!paymentMethod}
                        className="w-full py-3.5 rounded-xl bg-emerald-500 text-white font-semibold text-sm hover:bg-emerald-600 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        متابعة
                      </button>
                    </>
                  )}

                  {/* Step 3: Payment details */}
                  {topupStep === 'details' && paymentMethod && (
                    <>
                          <div className="bg-neutral-800/50 rounded-2xl p-5 mb-4 text-center">
                            <div className={`w-12 h-12 mx-auto mb-3 rounded-xl flex items-center justify-center ${PAYMENT_METHODS.find(m => m.id === paymentMethod)?.bgColor}`}>
                              <Smartphone className={`w-6 h-6 ${PAYMENT_METHODS.find(m => m.id === paymentMethod)?.color}`} />
                            </div>
                            <p className="text-white/50 text-xs mb-2">أرسل المبلغ إلى رقم المحفظة التالي:</p>
                            <div className="flex items-center justify-center gap-2 bg-neutral-900 rounded-xl px-4 py-3 mb-3" dir="ltr">
                              <span className="text-white font-mono font-bold text-lg tracking-wider">{DEPOSIT_NUMBERS[paymentMethod]}</span>
                              <button onClick={copyDepositNumber} className="active:scale-90 transition-transform">
                                {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4 text-white/50" />}
                              </button>
                            </div>
                            <p className="text-white/40 text-[11px]">المبلغ المطلوب: <span className="text-emerald-400 font-bold">{modalAmount.toLocaleString('fr-FR')} FCFA</span></p>
                          </div>

                          <div className="bg-amber-500/10 border border-amber-500/20 rounded-xl px-4 py-3 mb-4">
                            <div className="flex items-start gap-2">
                              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                              <p className="text-amber-400/80 text-[11px] leading-relaxed">
                                تأكد من التحويل للرقم الموضح بالأعلى. يتم التحقق من إيصال التحويل قبل إضافة الرصيد لحسابك. أدخل رقم المعاملة (Transaction ID) أو ارفق صورة الإيصال.
                              </p>
                            </div>
                          </div>

                          <label className="block text-xs font-semibold text-white/50 mb-1.5">رقم المعاملة (Transaction ID)</label>
                          <input
                            type="text"
                            placeholder="أدخل رقم المعاملة"
                            value={transactionId}
                            onChange={(e) => setTransactionId(e.target.value)}
                            className="w-full bg-neutral-800 text-white rounded-xl px-4 py-3.5 text-sm outline-none focus:ring-2 focus:ring-emerald-500 placeholder:text-white/30 mb-4"
                            dir="ltr"
                          />

                          {/* Receipt upload */}
                          <label className="block text-xs font-semibold text-white/50 mb-1.5">إيصال التحويل (صورة)</label>
                          {receiptPreview ? (
                            <div className="relative mb-4">
                              <img src={receiptPreview} alt="إيصال" className="w-full max-h-48 object-contain rounded-xl border border-neutral-700" />
                              <button
                                onClick={() => { setReceiptFile(null); setReceiptPreview(null); }}
                                className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/60 flex items-center justify-center active:scale-90"
                              >
                                <X className="w-4 h-4 text-white" />
                              </button>
                            </div>
                          ) : (
                            <label className="flex flex-col items-center justify-center gap-2 w-full bg-neutral-800 rounded-xl border-2 border-dashed border-neutral-600 py-6 mb-4 cursor-pointer hover:border-emerald-500/50 transition-colors">
                              <ImagePlus className="w-6 h-6 text-white/40" />
                              <span className="text-white/40 text-xs">اضغط لرفع صورة الإيصال</span>
                              <input type="file" accept="image/*" onChange={handleReceiptChange} className="hidden" />
                            </label>
                          )}

                          <button
                            onClick={handleTopupConfirm}
                            disabled={processing || !canConfirmTopup}
                            className="w-full py-3.5 rounded-xl bg-emerald-500 text-white font-semibold text-sm hover:bg-emerald-600 transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                          >
                            {processing ? (
                              <Loader2 className="w-5 h-5 animate-spin" />
                            ) : (
                              'تأكيد الشحن — قيد المراجعة'
                            )}
                          </button>
                          {walletError && <p className="text-red-400 text-xs text-center mt-3">{walletError}</p>}
                    </>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {showTransfer && (
          <TransferModal
            onClose={() => setShowTransfer(false)}
            onTransferred={() => { refreshWallet(); loadTransactions(); }}
          />
        )}

      </div>
    </div>
  );
}
