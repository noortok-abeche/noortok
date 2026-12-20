import { useState, useEffect, useCallback } from 'react';
import {
  ArrowLeftRight, Loader2, RefreshCw, TrendingUp, Globe, Save,
  AlertCircle, Check, Pencil, X, Search,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { CURRENCIES, currencyInfo, formatCurrency } from '@/lib/currencies';

interface TransferLog {
  id: string;
  created_at: string;
  sender_id: string;
  sender_name: string;
  recipient_id: string;
  recipient_name: string;
  amount_sent: number;
  currency_sent: string;
  amount_received: number;
  currency_received: string;
  exchange_rate: number;
  recipient_country: string | null;
  note: string | null;
  status: string;
}

interface ExchangeRateRow {
  id: string;
  base_currency: string;
  quote_currency: string;
  rate: number;
  source: string;
  updated_at: string;
}

type SubTab = 'logs' | 'rates';

export function TransfersAdmin() {
  const [subTab, setSubTab] = useState<SubTab>('logs');
  const [transfers, setTransfers] = useState<TransferLog[]>([]);
  const [rates, setRates] = useState<ExchangeRateRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  // Rate editing state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editRate, setEditRate] = useState('');
  const [savingId, setSavingId] = useState<string | null>(null);
  const [rateMessage, setRateMessage] = useState<{ ok: boolean; text: string } | null>(null);

  // New rate state
  const [newBase, setNewBase] = useState('XAF');
  const [newQuote, setNewQuote] = useState('USD');
  const [newRate, setNewRate] = useState('');
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    const [txRes, rateRes] = await Promise.all([
      supabase.rpc('admin_list_transfers', { p_limit: 200, p_offset: 0 }),
      supabase.from('exchange_rates').select('*').order('base_currency', { ascending: true }),
    ]);
    if (txRes.error || rateRes.error) {
      console.error('admin transfers load failed', txRes.error, rateRes.error);
      setLoadError(true);
    } else {
      setTransfers((txRes.data as TransferLog[]) || []);
      setRates((rateRes.data as ExchangeRateRow[]) || []);
    }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const filteredTransfers = searchTerm.trim()
    ? transfers.filter((t) =>
        t.sender_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        t.recipient_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (t.recipient_country ?? '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        t.currency_sent.toLowerCase().includes(searchTerm.toLowerCase()) ||
        t.currency_received.toLowerCase().includes(searchTerm.toLowerCase())
      )
    : transfers;

  const totalVolume = transfers.reduce((s, t) => s + t.amount_sent, 0);
  const totalTransfers = transfers.length;
  const uniqueCurrencies = new Set([...transfers.map(t => t.currency_sent), ...transfers.map(t => t.currency_received)]).size;

  const startEdit = (row: ExchangeRateRow) => {
    setEditingId(row.id);
    setEditRate(row.rate.toString());
    setRateMessage(null);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditRate('');
  };

  const saveRate = async (row: ExchangeRateRow) => {
    const val = parseFloat(editRate);
    if (!val || val <= 0) {
      setRateMessage({ ok: false, text: 'سعر الصرف يجب أن يكون رقماً موجباً.' });
      return;
    }
    setSavingId(row.id);
    setRateMessage(null);
    const { data, error } = await supabase.rpc('admin_update_exchange_rate', {
      p_base: row.base_currency,
      p_quote: row.quote_currency,
      p_rate: val,
    });
    setSavingId(null);
    if (error || !(data as { success?: boolean })?.success) {
      setRateMessage({ ok: false, text: 'تعذر تحديث سعر الصرف.' });
      return;
    }
    setRates(prev => prev.map(r => r.id === row.id ? { ...r, rate: val, source: 'admin', updated_at: new Date().toISOString() } : r));
    setEditingId(null);
    setEditRate('');
    setRateMessage({ ok: true, text: `تم تحديث 1 ${row.base_currency} = ${val} ${row.quote_currency}` });
    setTimeout(() => setRateMessage(null), 3000);
  };

  const addRate = async () => {
    const val = parseFloat(newRate);
    if (!val || val <= 0) {
      setRateMessage({ ok: false, text: 'سعر الصرف يجب أن يكون رقماً موجباً.' });
      return;
    }
    setAdding(true);
    setRateMessage(null);
    const { data, error } = await supabase.rpc('admin_update_exchange_rate', {
      p_base: newBase.toUpperCase(),
      p_quote: newQuote.toUpperCase(),
      p_rate: val,
    });
    setAdding(false);
    if (error || !(data as { success?: boolean })?.success) {
      setRateMessage({ ok: false, text: 'تعذر إضافة سعر الصرف.' });
      return;
    }
    await load();
    setNewRate('');
    setRateMessage({ ok: true, text: `تم حفظ 1 ${newBase.toUpperCase()} = ${val} ${newQuote.toUpperCase()}` });
    setTimeout(() => setRateMessage(null), 3000);
  };

  const currencyCodes = Object.keys(CURRENCIES).sort();

  const inputCls = 'w-full bg-neutral-800 text-white rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-emerald-500 placeholder:text-white/30';

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <Loader2 className="w-8 h-8 text-emerald-400 animate-spin" />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="text-center py-20 space-y-3">
        <AlertCircle className="w-10 h-10 text-red-400 mx-auto" />
        <p className="text-red-400 text-sm">تعذر تحميل البيانات.</p>
        <button onClick={load} className="px-6 py-2.5 rounded-full bg-emerald-500 text-white text-sm font-bold hover:bg-emerald-600 transition-colors inline-flex items-center gap-2">
          <RefreshCw className="w-4 h-4" /> إعادة المحاولة
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold flex items-center gap-2">
          <ArrowLeftRight className="w-6 h-6 text-emerald-400" />
          التحويلات وأسعار الصرف
        </h2>
        <p className="text-white/40 text-sm mt-1">مراقبة تحويلات P2P وإدارة أسعار الصرف</p>
      </div>

      {/* Sub-tabs */}
      <div className="flex gap-2 bg-neutral-900 rounded-xl p-1.5 border border-neutral-800">
        <button
          onClick={() => setSubTab('logs')}
          className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-semibold transition-all ${
            subTab === 'logs' ? 'bg-emerald-500 text-white' : 'text-white/50 hover:text-white hover:bg-neutral-800'
          }`}
        >
          <ArrowLeftRight className="w-4 h-4" />
          سجل التحويلات
          {totalTransfers > 0 && <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${subTab === 'logs' ? 'bg-white/20' : 'bg-neutral-700'}`}>{totalTransfers}</span>}
        </button>
        <button
          onClick={() => setSubTab('rates')}
          className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-semibold transition-all ${
            subTab === 'rates' ? 'bg-emerald-500 text-white' : 'text-white/50 hover:text-white hover:bg-neutral-800'
          }`}
        >
          <TrendingUp className="w-4 h-4" />
          أسعار الصرف
        </button>
      </div>

      {/* === Transfer Logs === */}
      {subTab === 'logs' && (
        <div className="space-y-4">
          {/* Stats */}
          <div className="grid grid-cols-3 gap-3">
            <div className="bg-neutral-900 rounded-2xl border border-neutral-800 p-4 text-center">
              <p className="text-2xl font-bold text-white">{totalTransfers}</p>
              <p className="text-white/40 text-xs mt-0.5">إجمالي التحويلات</p>
            </div>
            <div className="bg-neutral-900 rounded-2xl border border-neutral-800 p-4 text-center">
              <p className="text-2xl font-bold text-emerald-400">{totalVolume.toLocaleString('fr-FR')}</p>
              <p className="text-white/40 text-xs mt-0.5">الحجم (FCFA)</p>
            </div>
            <div className="bg-neutral-900 rounded-2xl border border-neutral-800 p-4 text-center">
              <p className="text-2xl font-bold text-blue-400">{uniqueCurrencies}</p>
              <p className="text-white/40 text-xs mt-0.5">عملات مختلفة</p>
            </div>
          </div>

          {/* Search */}
          <div className="relative">
            <Search className="w-4 h-4 text-white/40 absolute right-4 top-1/2 -translate-y-1/2" />
            <input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="بحث بالاسم، البلد، أو العملة"
              className={`${inputCls} pr-11`}
            />
          </div>

          {/* Transfer list */}
          {filteredTransfers.length === 0 ? (
            <div className="text-center py-12 text-white/40">
              <ArrowLeftRight className="w-10 h-10 mx-auto mb-2 opacity-50" />
              <p className="text-sm">{searchTerm ? 'لا توجد نتائج مطابقة' : 'لا توجد تحويلات بعد'}</p>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredTransfers.map((t) => (
                <div key={t.id} className="bg-neutral-900 rounded-xl border border-neutral-800 px-4 py-3">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-emerald-500/15 flex items-center justify-center shrink-0">
                      <ArrowLeftRight className="w-5 h-5 text-emerald-400" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-white text-sm font-semibold">{t.sender_name}</p>
                        <span className="text-white/30 text-xs">←</span>
                        <p className="text-white text-sm font-semibold">{t.recipient_name}</p>
                      </div>
                      <div className="flex items-center gap-2 mt-1 flex-wrap">
                        {t.recipient_country && (
                          <span className="text-white/40 text-[11px] flex items-center gap-1">
                            <Globe className="w-3 h-3" /> {t.recipient_country}
                          </span>
                        )}
                        <span className="text-white/30 text-[11px]">
                          {new Date(t.created_at).toLocaleString('ar')}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          t.status === 'completed' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-red-500/20 text-red-400'
                        }`}>
                          {t.status === 'completed' ? 'مكتمل' : 'فشل'}
                        </span>
                      </div>
                      {t.note && <p className="text-white/40 text-[11px] mt-1 truncate">"{t.note}"</p>}
                    </div>
                    <div className="text-left shrink-0 space-y-0.5">
                      <p className="text-orange-400 text-sm font-bold">-{formatCurrency(t.amount_sent, t.currency_sent)}</p>
                      <p className="text-emerald-400 text-sm font-bold">+{formatCurrency(t.amount_received, t.currency_received)}</p>
                      {t.currency_sent !== t.currency_received && (
                        <p className="text-white/30 text-[10px] font-mono" dir="ltr">
                          1 {t.currency_sent} = {t.exchange_rate.toFixed(6)} {t.currency_received}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* === Exchange Rates === */}
      {subTab === 'rates' && (
        <div className="space-y-5">
          {rateMessage && (
            <div className={`flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold ${
              rateMessage.ok ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-400' : 'bg-red-500/10 border border-red-500/20 text-red-400'
            }`}>
              {rateMessage.ok ? <Check className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
              <span>{rateMessage.text}</span>
            </div>
          )}

          {/* Add new rate */}
          <div className="bg-neutral-900 rounded-2xl border border-neutral-800 p-4">
            <h3 className="text-white font-semibold text-sm mb-3 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-400" />
              إضافة / تحديث سعر صرف جديد
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div>
                <label className="block text-xs text-white/40 mb-1">من (عملة أساسية)</label>
                <select value={newBase} onChange={(e) => setNewBase(e.target.value)} className={`${inputCls} appearance-none cursor-pointer`}>
                  {currencyCodes.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs text-white/40 mb-1">إلى (عملة目标)</label>
                <select value={newQuote} onChange={(e) => setNewQuote(e.target.value)} className={`${inputCls} appearance-none cursor-pointer`}>
                  {currencyCodes.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs text-white/40 mb-1">سعر الصرف</label>
                <input
                  type="number"
                  step="any"
                  value={newRate}
                  onChange={(e) => setNewRate(e.target.value)}
                  placeholder="0.000000"
                  className={inputCls}
                  dir="ltr"
                />
              </div>
              <div className="flex items-end">
                <button
                  onClick={addRate}
                  disabled={adding || !newRate}
                  className="w-full py-2.5 rounded-xl bg-emerald-500 text-white text-sm font-bold hover:bg-emerald-600 transition-colors disabled:opacity-40 flex items-center justify-center gap-2"
                >
                  {adding ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  حفظ
                </button>
              </div>
            </div>
            <p className="text-white/30 text-[11px] mt-2">
              مثال: 1 XAF = 0.00167 USD — أدخل 0.00167 في حقل سعر الصرف
            </p>
          </div>

          {/* Existing rates */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-white font-semibold text-sm">أسعار الصرف الحالية</h3>
              <button onClick={load} className="text-white/40 hover:text-white text-xs flex items-center gap-1">
                <RefreshCw className="w-3.5 h-3.5" /> تحديث
              </button>
            </div>
            {rates.length === 0 ? (
              <div className="text-center py-12 text-white/40">
                <TrendingUp className="w-10 h-10 mx-auto mb-2 opacity-50" />
                <p className="text-sm">لا توجد أسعار صرف</p>
              </div>
            ) : (
              <div className="space-y-2">
                {rates.map((r) => (
                  <div key={r.id} className="bg-neutral-900 rounded-xl border border-neutral-800 px-4 py-3 flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-blue-500/15 flex items-center justify-center shrink-0">
                      <TrendingUp className="w-5 h-5 text-blue-400" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-white text-sm font-semibold font-mono" dir="ltr">
                        1 {r.base_currency} → {r.quote_currency}
                      </p>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className={`px-1.5 py-0.5 rounded-full text-[9px] font-bold ${
                          r.source === 'admin' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-neutral-700 text-white/50'
                        }`}>
                          {r.source === 'admin' ? 'إدارة' : r.source}
                        </span>
                        <span className="text-white/30 text-[10px]">
                          {new Date(r.updated_at).toLocaleDateString('ar')}
                        </span>
                      </div>
                    </div>
                    {editingId === r.id ? (
                      <div className="flex items-center gap-2 shrink-0">
                        <input
                          type="number"
                          step="any"
                          value={editRate}
                          onChange={(e) => setEditRate(e.target.value)}
                          className="w-28 bg-neutral-800 text-white rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-emerald-500"
                          dir="ltr"
                          autoFocus
                        />
                        <button
                          onClick={() => saveRate(r)}
                          disabled={savingId === r.id}
                          className="w-9 h-9 rounded-lg bg-emerald-500 text-white flex items-center justify-center hover:bg-emerald-600 transition-colors disabled:opacity-50"
                        >
                          {savingId === r.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                        </button>
                        <button
                          onClick={cancelEdit}
                          className="w-9 h-9 rounded-lg bg-neutral-800 text-white/60 flex items-center justify-center hover:bg-neutral-700 transition-colors"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-left">
                          <p className="text-white font-bold text-sm font-mono" dir="ltr">{r.rate.toFixed(8)}</p>
                        </div>
                        <button
                          onClick={() => startEdit(r)}
                          className="w-9 h-9 rounded-lg bg-neutral-800 text-white/60 flex items-center justify-center hover:bg-neutral-700 hover:text-white transition-colors"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
