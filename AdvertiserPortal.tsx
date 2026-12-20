import { useState, useRef, useCallback } from 'react';
import { ArrowLeft, Plus, Camera, FolderOpen, Image as ImageIcon, Loader2, Check, DollarSign, TrendingUp, Eye, Wallet } from 'lucide-react';
import { supabase } from '@/lib/supabase';

interface AdvertiserPortalProps {
  onBack: () => void;
}

const GOLD = '#FFD700';

const BUDGET_TIERS = [
  { fcfa: 1000, views: 200, label: ' starter' },
  { fcfa: 5000, views: 1200, label: ' pro' },
  { fcfa: 10000, views: 3000, label: ' business' },
];

export function AdvertiserPortal({ onBack }: AdvertiserPortalProps) {
  const [showForm, setShowForm] = useState(false);
  const [companyName, setCompanyName] = useState('');
  const [adTitle, setAdTitle] = useState('');
  const [ctaLink, setCtaLink] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const [fileToUpload, setFileToUpload] = useState<File | null>(null);
  const [selectedTier, setSelectedTier] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  const handleFileSelected = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileToUpload(file);
    setPreviewUrl(URL.createObjectURL(file));
  }, []);

  const handleSubmit = async () => {
    if (!companyName.trim() || !adTitle.trim() || !ctaLink.trim()) {
      setError('يرجى ملء جميع الحقول');
      return;
    }
    if (!fileToUpload && !previewUrl) {
      setError('يرجى اختيار صورة الإعلان');
      return;
    }

    setSubmitting(true);
    setError('');

    let finalImageUrl = previewUrl;
    const tier = BUDGET_TIERS[selectedTier];

    if (fileToUpload) {
      const ext = fileToUpload.name.split('.').pop() ?? 'jpg';
      const fileName = `ads/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
      const { error: uploadError } = await supabase.storage
        .from('videos')
        .upload(fileName, fileToUpload, { contentType: fileToUpload.type || `image/${ext}` });

      if (uploadError) {
        setError('حدث خطأ أثناء رفع الصورة. حاول مرة أخرى.');
        setSubmitting(false);
        return;
      }
      const { data: pubData } = supabase.storage.from('videos').getPublicUrl(fileName);
      finalImageUrl = pubData.publicUrl;
    }

    const { error: insertError } = await supabase.from('ads').insert({
      company_name: companyName.trim(),
      title: adTitle.trim(),
      image_url: finalImageUrl,
      cta_link: ctaLink.trim(),
      cta_label: 'اطلب الآن',
      budget_fcfa: tier.fcfa,
      cost_per_view: 5,
      total_views_purchased: tier.views,
      views_count: 0,
      remaining_budget: tier.fcfa,
      status: 'pending',
      payment_method: 'airtel_money',
      payment_status: 'pending',
      earnings_total: 0,
    });

    setSubmitting(false);

    if (insertError) {
      setError('حدث خطأ أثناء إنشاء الإعلان. حاول مرة أخرى.');
      return;
    }

    setSuccess(true);
    setTimeout(() => {
      setSuccess(false);
      setShowForm(false);
      setCompanyName('');
      setAdTitle('');
      setCtaLink('');
      setPreviewUrl('');
      setFileToUpload(null);
      setSelectedTier(1);
    }, 2000);
  };

  return (
    <div className="fixed inset-0 bottom-[calc(56px+env(safe-area-inset-bottom))] bg-black text-white overflow-y-auto no-scrollbar" dir="rtl">
      <div className="relative mx-auto min-h-full w-full max-w-md pb-8">
        {/* Header */}
        <div className="sticky top-0 z-20 bg-black/90 backdrop-blur-lg border-b border-[#FFD700]/20 px-4 py-3 flex items-center gap-3">
          <button onClick={onBack} className="w-10 h-10 rounded-full bg-neutral-800 flex items-center justify-center hover:bg-neutral-700 transition-colors">
            <ArrowLeft className="w-5 h-5 text-white" />
          </button>
          <div className="flex items-center gap-2">
            <DollarSign className="w-5 h-5" style={{ color: GOLD }} />
            <h1 className="font-bold text-lg" style={{ color: GOLD }}>بوحة المعلنين</h1>
          </div>
        </div>

        {/* Hero section */}
        <div className="px-4 pt-6 pb-4">
          <div className="rounded-2xl p-5 text-center" style={{ background: 'linear-gradient(135deg, rgba(255,215,0,0.15), rgba(255,215,0,0.02))', border: '1px solid rgba(255,215,0,0.2)' }}>
            <TrendingUp className="w-10 h-10 mx-auto mb-2" style={{ color: GOLD }} />
            <h2 className="font-bold text-lg text-white mb-1">انشر إعلانك في NoorTok</h2>
            <p className="text-white/60 text-sm">اوصل لآلاف المشاهدين في أبيشي والطاه</p>
          </div>

          {/* Budget tiers preview */}
          <div className="grid grid-cols-3 gap-2.5 mt-4">
            {BUDGET_TIERS.map((tier, i) => (
              <div key={i} className="rounded-xl bg-neutral-900 border border-neutral-800 p-3 text-center">
                <p className="font-bold text-sm" style={{ color: GOLD }}>{tier.fcfa.toLocaleString('fr-FR')}</p>
                <p className="text-white/40 text-[10px] mt-0.5">FCFA</p>
                <p className="text-white font-semibold text-xs mt-1.5">{tier.views.toLocaleString('fr-FR')} مشاهدة</p>
              </div>
            ))}
          </div>

          {/* Big add button */}
          <button
            onClick={() => setShowForm(true)}
            className="w-full mt-5 py-4 rounded-2xl font-bold text-base flex items-center justify-center gap-2 active:scale-95 transition-transform"
            style={{ backgroundColor: GOLD, color: '#000' }}
          >
            <Plus className="w-5 h-5" strokeWidth={3} />
            إضافة إعلان
          </button>
        </div>

        {/* Ad form modal */}
        {showForm && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm" onClick={() => setShowForm(false)}>
            <div
              className="w-full sm:max-w-md bg-neutral-900 rounded-t-3xl sm:rounded-3xl p-6 border border-neutral-800 max-h-[92vh] overflow-y-auto no-scrollbar"
              onClick={(e) => e.stopPropagation()}
            >
              {success ? (
                <div className="text-center py-10">
                  <div className="w-16 h-16 mx-auto mb-4 rounded-full flex items-center justify-center" style={{ backgroundColor: 'rgba(255,215,0,0.2)' }}>
                    <Check className="w-8 h-8" style={{ color: GOLD }} />
                  </div>
                  <p className="text-white text-lg font-semibold">تم إنشاء الإعلان!</p>
                  <p className="text-white/60 text-sm mt-1">بانتظار موافقة الإدارة ودفعتك عبر Airtel Money</p>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between mb-5">
                    <h3 className="text-white text-xl font-bold flex items-center gap-2">
                      <Plus className="w-5 h-5" style={{ color: GOLD }} />
                      إعلان جديد
                    </h3>
                    <button onClick={() => setShowForm(false)} className="text-white/60 hover:text-white">
                      <ArrowLeft className="w-5 h-5" />
                    </button>
                  </div>

                  <div className="space-y-4">
                    {/* Preview */}
                    {previewUrl ? (
                      <div className="relative w-full aspect-[9/16] max-h-40 rounded-2xl overflow-hidden bg-neutral-800 mx-auto" style={{ maxWidth: '160px' }}>
                        <img src={previewUrl} alt="معاينة" className="w-full h-full object-cover" />
                        <div className="absolute top-2 right-2 rounded-full px-2 py-0.5 text-[10px] font-bold text-black" style={{ backgroundColor: GOLD }}>
                          إعلان ممول
                        </div>
                      </div>
                    ) : (
                      <div className="w-full aspect-[9/16] max-h-40 rounded-2xl bg-neutral-800 flex items-center justify-center mx-auto border border-dashed border-neutral-700" style={{ maxWidth: '160px' }}>
                        <ImageIcon className="w-8 h-8 text-white/20" />
                      </div>
                    )}

                    {/* Camera + Gallery */}
                    <div className="flex gap-3">
                      <button onClick={() => cameraInputRef.current?.click()} className="flex-1 flex flex-col items-center gap-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 transition-colors py-4">
                        <Camera className="w-7 h-7" style={{ color: GOLD }} />
                        <span className="text-white text-sm font-semibold">الكاميرا</span>
                      </button>
                      <button onClick={() => galleryInputRef.current?.click()} className="flex-1 flex flex-col items-center gap-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 transition-colors py-4">
                        <FolderOpen className="w-7 h-7" style={{ color: GOLD }} />
                        <span className="text-white text-sm font-semibold">المعرض</span>
                      </button>
                    </div>

                    <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFileSelected} />
                    <input ref={galleryInputRef} type="file" accept="image/*" className="hidden" onChange={handleFileSelected} />

                    <div>
                      <label className="text-white/70 text-sm font-semibold mb-1.5 block">اسم الشركة / المتجر</label>
                      <input type="text" placeholder="مثال: متجر أبشي للأحذية" value={companyName} onChange={(e) => setCompanyName(e.target.value)}
                        className="w-full bg-neutral-800 text-white rounded-xl px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-[#FFD700] placeholder:text-white/30" />
                    </div>

                    <div>
                      <label className="text-white/70 text-sm font-semibold mb-1.5 block">عنوان الإعلان</label>
                      <input type="text" placeholder="مثال: أحذية رجالية فاخرة - توصيل لكل أبيشي" value={adTitle} onChange={(e) => setAdTitle(e.target.value)}
                        className="w-full bg-neutral-800 text-white rounded-xl px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-[#FFD700] placeholder:text-white/30" />
                    </div>

                    <div>
                      <label className="text-white/70 text-sm font-semibold mb-1.5 block">رابط واتساب للطلبات</label>
                      <input type="text" placeholder="https://wa.me/2356xxxxxxx" value={ctaLink} onChange={(e) => setCtaLink(e.target.value)} dir="ltr"
                        className="w-full bg-neutral-800 text-white rounded-xl px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-[#FFD700] placeholder:text-white/30" />
                    </div>

                    {/* Budget tier selection */}
                    <div>
                      <label className="text-white/70 text-sm font-semibold mb-2 block">اختر الباقة</label>
                      <div className="space-y-2">
                        {BUDGET_TIERS.map((tier, i) => (
                          <button
                            key={i}
                            onClick={() => setSelectedTier(i)}
                            className={`w-full flex items-center justify-between rounded-xl p-4 transition-all ${
                              selectedTier === i ? 'border-2' : 'border border-neutral-800 bg-neutral-800/50'
                            }`}
                            style={selectedTier === i ? { borderColor: GOLD, backgroundColor: 'rgba(255,215,0,0.1)' } : {}}
                          >
                            <div className="text-right">
                              <p className="font-bold text-white text-sm">{tier.fcfa.toLocaleString('fr-FR')} FCFA</p>
                              <p className="text-white/50 text-xs">{tier.views.toLocaleString('fr-FR')} مشاهدة • 5 FCFA/مشاهدة</p>
                            </div>
                            <div className="flex items-center gap-2">
                              <Eye className="w-4 h-4" style={{ color: selectedTier === i ? GOLD : '#888' }} />
                              <span className="text-xs font-semibold" style={{ color: selectedTier === i ? GOLD : '#888' }}>{tier.label}</span>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Payment method */}
                    <div className="rounded-xl bg-neutral-800/50 border border-neutral-800 p-4">
                      <div className="flex items-center gap-2 mb-2">
                        <Wallet className="w-5 h-5" style={{ color: GOLD }} />
                        <span className="text-white font-semibold text-sm">طريقة الدفع</span>
                      </div>
                      <div className="flex items-center gap-2 rounded-lg bg-neutral-900 px-3 py-2.5">
                        <div className="w-8 h-8 rounded-full flex items-center justify-center" style={{ backgroundColor: '#E40000' }}>
                          <span className="text-white text-xs font-bold">AM</span>
                        </div>
                        <span className="text-white text-sm font-medium">Airtel Money</span>
                        <Check className="w-4 h-4 ml-auto" style={{ color: GOLD }} />
                      </div>
                      <p className="text-white/40 text-xs mt-2">سيتم إرسال طلب دفع إلى رقمك بعد موافقة الإدارة</p>
                    </div>

                    {error && <p className="text-red-400 text-sm text-center">{error}</p>}

                    <div className="flex gap-3 pt-1">
                      <button onClick={() => setShowForm(false)} className="flex-1 py-3 rounded-xl bg-neutral-800 text-white font-semibold text-sm hover:bg-neutral-700 transition-colors">
                        إلغاء
                      </button>
                      <button onClick={handleSubmit} disabled={submitting}
                        className="flex-1 py-3 rounded-xl font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed active:scale-95 transition-transform"
                        style={{ backgroundColor: GOLD, color: '#000' }}>
                        {submitting ? (
                          <><Loader2 className="w-4 h-4 animate-spin" /> جاري الإرسال...</>
                        ) : (
                          <>إرسال الإعلان</>
                        )}
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
