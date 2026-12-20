import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  DEFAULT_PHOTO_SPECS,
  DEFAULT_SHOP_SETTINGS,
  QUICK_CAPTURE_TIPS,
  UPLOAD_GENTLE_HINT,
  type BackgroundColor,
  type PhotoSpec,
  type PublicConfigDTO,
} from '@id-photo/shared';
import {
  AlertCircle,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Info,
  Loader2,
  Lock,
  Minus,
  Phone,
  Plus,
} from 'lucide-react';
import {
  ApiError,
  createOrder,
  getPublicConfig,
  saveRecentOrder,
} from '../lib/api';
import { evaluatePhotoWarnings, type AnalyzedPhoto } from '../lib/image-tools';
import { formatSpecShort, formatVnd } from '../lib/format';
import { PublicLayout } from '../components/PublicLayout';
import { PhotoDropzone } from '../components/PhotoDropzone';
import { useToast } from '../components/Toast';

const PRIMARY_SPEC_CODES = ['3X4', '4X6', '2X3'];

const BG_OPTIONS: Array<{
  code: BackgroundColor;
  shortLabel: string;
  swatchClass: string;
}> = [
  { code: 'WHITE', shortLabel: 'Trắng', swatchClass: 'bg-white border-[#CBD5E1]' },
  { code: 'BLUE', shortLabel: 'Xanh', swatchClass: 'bg-[#BAE6FD] border-[#38BDF8]' },
  { code: 'ORIGINAL', shortLabel: 'Gốc', swatchClass: 'bg-[#E5E7EB] border-[#9CA3AF]' },
];

export function CreateOrderPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [config, setConfig] = useState<PublicConfigDTO | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);
  const [configAttempt, setConfigAttempt] = useState(0);

  const [showTips, setShowTips] = useState(false);
  const [showGentleHint, setShowGentleHint] = useState(false);
  const [showOtherSpecs, setShowOtherSpecs] = useState(false);
  const [showOptionalContact, setShowOptionalContact] = useState(false);

  const [photo, setPhoto] = useState<AnalyzedPhoto | null>(null);
  const [specCode, setSpecCode] = useState<string>('3X4');
  const [backgroundColor, setBackgroundColor] = useState<BackgroundColor>('WHITE');
  const [quantity, setQuantity] = useState<number>(1);
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');

  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    setConfigError(null);
    getPublicConfig()
      .then((data) => {
        if (!active) return;
        setConfig(data);
        if (data.photoSpecs.length) {
          setSpecCode((current) => data.photoSpecs.some((s) => s.code === current) ? current : data.photoSpecs[0].code);
        }
      })
      .catch((err) => {
        if (!active) return;
        setConfigError(
          err instanceof Error
            ? err.message
            : 'Không thể tải cấu hình tiệm. Đang hiển thị giá tham khảo.'
        );
      });
    return () => {
      active = false;
    };
  }, [configAttempt]);

  useEffect(() => {
    return () => {
      if (photo?.previewUrl) {
        URL.revokeObjectURL(photo.previewUrl);
      }
    };
  }, [photo?.previewUrl]);

  const photoSpecs: PhotoSpec[] = config?.photoSpecs?.length
    ? config.photoSpecs
    : DEFAULT_PHOTO_SPECS;

  const selectedSpec = useMemo(
    () => photoSpecs.find((s) => s.code === specCode) || photoSpecs[0],
    [photoSpecs, specCode]
  );

  const primarySpecs = useMemo(() => {
    const matched = PRIMARY_SPEC_CODES.map((code) => photoSpecs.find((s) => s.code === code)).filter(
      (s): s is PhotoSpec => Boolean(s)
    );
    return matched.length > 0 ? matched : photoSpecs.slice(0, 3);
  }, [photoSpecs]);

  const otherSpecs = useMemo(
    () => photoSpecs.filter((s) => !primarySpecs.some((p) => p.code === s.code)),
    [photoSpecs, primarySpecs]
  );

  const isOtherSelected = otherSpecs.some((s) => s.code === selectedSpec.code);
  const effectiveBg: BackgroundColor = selectedSpec.requiredBg ?? backgroundColor;

  // Enforce required background color when switching spec
  useEffect(() => {
    if (selectedSpec.requiredBg && backgroundColor !== selectedSpec.requiredBg) {
      setBackgroundColor(selectedSpec.requiredBg);
    }
  }, [selectedSpec.requiredBg, backgroundColor]);

  // Recalculate 0ms warnings immediately whenever spec changes
  const photoWithCurrentWarnings = useMemo<AnalyzedPhoto | null>(() => {
    if (!photo) return null;
    const warnings = evaluatePhotoWarnings(photo.width, photo.height, selectedSpec);
    return { ...photo, warnings };
  }, [photo, selectedSpec]);

  const totalPrice = selectedSpec.unitPrice * quantity;
  const shopName = config?.shopName || DEFAULT_SHOP_SETTINGS.shopName;
  const tips = config?.quickCaptureTips?.length ? config.quickCaptureTips : QUICK_CAPTURE_TIPS;
  const gentleHint = config?.uploadGentleHint || UPLOAD_GENTLE_HINT;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (submitting || !config?.photoSpecs.length) return;

    if (!photoWithCurrentWarnings) {
      setFormError('Vui lòng chọn ảnh thẻ cần in trước khi gửi.');
      return;
    }

    const cleanedPhone = customerPhone.replace(/[\s.-]/g, '').trim();
    if (!cleanedPhone || cleanedPhone.length < 9) {
      setFormError('Vui lòng nhập số điện thoại hợp lệ để tiệm liên hệ và tra cứu đơn.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await createOrder({
        original: photoWithCurrentWarnings.file,
        thumbnail: photoWithCurrentWarnings.thumbnailFile,
        width: photoWithCurrentWarnings.width,
        height: photoWithCurrentWarnings.height,
        clientWarnings: photoWithCurrentWarnings.warnings,
        customerPhone: cleanedPhone,
        customerName: customerName.trim() || undefined,
        customerEmail: customerEmail.trim() || undefined,
        photoSpecCode: selectedSpec.code,
        backgroundColor: effectiveBg,
        quantity,
      });

      saveRecentOrder({
        orderCode: res.orderCode,
        token: res.trackingToken,
        phone: cleanedPhone,
        photoSpecCode: res.photoSpecCode,
        createdAt: res.createdAt,
      });

      showToast(`Đã tạo đơn ${res.orderCode} thành công!`, 'success');
      navigate(
        `/orders/${encodeURIComponent(res.orderCode)}`,
        { state: { auth: { token: res.trackingToken }, created: true } }
      );
    } catch (err) {
      const message =
        err instanceof ApiError
          ? err.message
          : 'Không thể gửi ảnh lúc này. Vui lòng thử lại.';
      setFormError(message);
      showToast(message, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PublicLayout shopName={shopName} headerAction="track" wide hasStickyFooter>
      <form id="create-order-form" onSubmit={handleSubmit} className="space-y-5">
        {/* Hero heading */}
        <div className="space-y-1">
          <h1 className="text-2xl font-extrabold tracking-tight text-[#111827] sm:text-3xl">
            Tạo ảnh thẻ
          </h1>
          <p className="text-sm text-[#4B5563] sm:text-base">
            Gửi ảnh, tiệm kiểm tra và in cho bạn.
          </p>
        </div>

        {configError && (
          <div className="flex items-start gap-2 rounded-xl border border-[#F59E0B]/40 bg-[#FFF7E6] px-3.5 py-2.5 text-sm text-[#92400E]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{configError} Chưa thể gửi đơn khi chưa tải được bảng giá.</span>
            <button type="button" className="shrink-0 font-bold underline" onClick={() => setConfigAttempt((attempt) => attempt + 1)}>Thử lại</button>
          </div>
        )}

        {/* Collapsible photo capture tips */}
        <div className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white">
          <button
            type="button"
            onClick={() => setShowTips((v) => !v)}
            aria-expanded={showTips}
            className="flex w-full items-center justify-between px-4 py-3 text-left transition hover:bg-[#FAF9F6]"
          >
            <span className="flex items-center gap-2.5 text-sm font-bold text-[#111827]">
              <Info className="h-4.5 w-4.5 text-[#374151]" />
              Hướng dẫn chụp ảnh
            </span>
            {showTips ? (
              <ChevronUp className="h-4 w-4 text-[#6B7280]" />
            ) : (
              <ChevronDown className="h-4 w-4 text-[#6B7280]" />
            )}
          </button>

          {showTips && (
            <div className="border-t border-[#E5E7EB] bg-[#FAF9F6]/60 px-4 py-3.5">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {tips.map((tip) => (
                  <div key={tip} className="flex items-center gap-2 text-sm text-[#374151]">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#EBF7F4] text-[#0D7A6F]">
                      <Check className="h-3.5 w-3.5" />
                    </span>
                    <span>{tip}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Main responsive 2-column form on desktop, single column matching K1 on mobile */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          {/* Left column: Photo upload & gentle hint */}
          <section className="space-y-3 lg:col-span-6">
            <h2 className="text-lg font-bold text-[#111827]">Ảnh của bạn</h2>

            <PhotoDropzone
              spec={selectedSpec}
              backgroundColor={effectiveBg}
              photo={photoWithCurrentWarnings}
              onPhotoChange={(next) => {
                setPhoto(next);
                setFormError(null);
              }}
              emptyTitle="Chọn ảnh từ máy hoặc chụp mới"
              emptySubtitle="JPG, PNG, WebP · Tối đa 20 MB"
              disabled={submitting}
            />

            {/* Collapsible gentle hint */}
            <div className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white">
              <button
                type="button"
                onClick={() => setShowGentleHint((v) => !v)}
                aria-expanded={showGentleHint}
                className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left transition hover:bg-[#FAF9F6]"
              >
                <span className="flex items-center gap-2.5 text-sm font-medium text-[#374151]">
                  <Info className="h-4 w-4 shrink-0 text-[#4B5563]" />
                  <span>Bạn có thể tự chỉnh ảnh trước khi gửi</span>
                </span>
                {showGentleHint ? (
                  <ChevronUp className="h-4 w-4 shrink-0 text-[#6B7280]" />
                ) : (
                  <ChevronDown className="h-4 w-4 shrink-0 text-[#6B7280]" />
                )}
              </button>
              {showGentleHint && (
                <div className="border-t border-[#E5E7EB] bg-[#FAF9F6]/70 px-4 py-3 text-sm leading-relaxed text-[#4B5563]">
                  {gentleHint}
                </div>
              )}
            </div>
          </section>

          {/* Right column: Print spec & contact */}
          <div className="space-y-6 lg:col-span-6">
            {/* Quy cách in */}
            <section className="space-y-4">
              <h2 className="text-lg font-bold text-[#111827]">Quy cách in</h2>

              {/* Kích thước ảnh */}
              <div className="space-y-2">
                <label className="block text-sm font-semibold text-[#111827]">Kích thước ảnh</label>
                <div className="grid grid-cols-4 gap-2">
                  {primarySpecs.map((spec) => {
                    const active = selectedSpec.code === spec.code;
                    return (
                      <button
                        key={spec.code}
                        type="button"
                        onClick={() => setSpecCode(spec.code)}
                        className={`flex items-center justify-center rounded-xl border px-2 py-3 text-sm font-bold transition ${
                          active
                            ? 'border-2 border-[#0D7A6F] bg-[#EBF7F4] text-[#0D7A6F]'
                            : 'border-[#D1D5DB] bg-white text-[#111827] hover:border-[#0D7A6F]/50'
                        }`}
                      >
                        {formatSpecShort(spec.code, spec.label)}
                      </button>
                    );
                  })}

                  {otherSpecs.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowOtherSpecs((v) => !v)}
                      aria-expanded={showOtherSpecs || isOtherSelected}
                      className={`flex items-center justify-center gap-0.5 rounded-xl border px-2 py-3 text-sm font-semibold transition ${
                        isOtherSelected
                          ? 'border-2 border-[#0D7A6F] bg-[#EBF7F4] text-[#0D7A6F]'
                          : 'border-[#D1D5DB] bg-white text-[#111827] hover:border-[#0D7A6F]/50'
                      }`}
                    >
                      <span>Khác</span>
                      <ChevronRight
                        className={`h-4 w-4 transition-transform ${
                          showOtherSpecs || isOtherSelected ? 'rotate-90' : ''
                        }`}
                      />
                    </button>
                  )}
                </div>

                {(showOtherSpecs || isOtherSelected) && otherSpecs.length > 0 && (
                  <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2">
                    {otherSpecs.map((spec) => {
                      const active = selectedSpec.code === spec.code;
                      return (
                        <button
                          key={spec.code}
                          type="button"
                          onClick={() => setSpecCode(spec.code)}
                          className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition ${
                            active
                              ? 'border-2 border-[#0D7A6F] bg-[#EBF7F4]'
                              : 'border-[#D1D5DB] bg-white hover:border-[#0D7A6F]/50'
                          }`}
                        >
                          <div>
                            <p
                              className={`text-sm font-bold ${
                                active ? 'text-[#0D7A6F]' : 'text-[#111827]'
                              }`}
                            >
                              {spec.label}
                            </p>
                            <p className="text-xs text-[#6B7280]">
                              {spec.widthMm}×{spec.heightMm}mm · {spec.photosPerSheet} ảnh/vỉ
                            </p>
                          </div>
                          <span className="text-sm font-bold text-[#111827]">
                            {formatVnd(spec.unitPrice)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Màu nền */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[#111827]">Màu nền</span>
                  <div className="flex flex-wrap items-center gap-2">
                    {BG_OPTIONS.map((opt) => {
                      const isLockedOut =
                        selectedSpec.requiredBg !== null && selectedSpec.requiredBg !== opt.code;
                      const active = effectiveBg === opt.code;

                      return (
                        <button
                          key={opt.code}
                          type="button"
                          disabled={isLockedOut}
                          onClick={() => setBackgroundColor(opt.code)}
                          className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-sm font-medium transition ${
                            active
                              ? 'border-[#0D7A6F] bg-[#EBF7F4] font-semibold text-[#0D7A6F]'
                              : 'border-[#D1D5DB] bg-white text-[#374151] hover:border-[#0D7A6F]/40'
                          } ${isLockedOut ? 'cursor-not-allowed opacity-40' : ''}`}
                        >
                          <span
                            className={`flex h-4 w-4 items-center justify-center rounded-full border ${
                              active ? 'border-[#0D7A6F]' : opt.swatchClass
                            }`}
                          >
                            {active ? (
                              <span className="h-2 w-2 rounded-full bg-[#0D7A6F]" />
                            ) : null}
                          </span>
                          <span>{opt.shortLabel}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {selectedSpec.requiredBg && (
                  <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0D7A6F]">
                    <Lock className="h-3.5 w-3.5" />
                    <span>
                      Quy cách {selectedSpec.label} bắt buộc phông nền{' '}
                      {selectedSpec.requiredBg === 'WHITE' ? 'trắng' : 'xanh'}.
                    </span>
                  </p>
                )}
              </div>

              {/* Số vỉ in */}
              <div className="flex items-center justify-between rounded-2xl border border-[#E5E7EB] bg-white px-4 py-3">
                <div>
                  <p className="text-sm font-bold text-[#111827]">Số vỉ in</p>
                  <p className="text-xs text-[#6B7280]">
                    {selectedSpec.photosPerSheet} ảnh / vỉ · {formatVnd(selectedSpec.unitPrice)} / vỉ
                  </p>
                </div>

                <div className="inline-flex items-center overflow-hidden rounded-xl border border-[#D1D5DB] bg-white">
                  <button
                    type="button"
                    aria-label="Giảm số vỉ"
                    disabled={quantity <= 1}
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    className="flex h-10 w-10 items-center justify-center text-[#111827] transition hover:bg-[#FAF9F6] disabled:opacity-35"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="min-w-[2.5rem] border-x border-[#E5E7EB] px-2 text-center text-sm font-bold text-[#111827]">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    aria-label="Tăng số vỉ"
                    disabled={quantity >= 50}
                    onClick={() => setQuantity((q) => Math.min(50, q + 1))}
                    className="flex h-10 w-10 items-center justify-center text-[#111827] transition hover:bg-[#FAF9F6] disabled:opacity-35"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </section>

            {/* Thông tin nhận ảnh */}
            <section className="space-y-3">
              <h2 className="text-lg font-bold text-[#111827]">Thông tin nhận ảnh</h2>

              <div className="space-y-1.5">
                <label htmlFor="customer-phone" className="block text-sm font-semibold text-[#111827]">
                  Số điện thoại <span className="text-rose-600">*</span>
                </label>
                <div className="relative">
                  <Phone className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#6B7280]" />
                  <input
                    id="customer-phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    required
                    value={customerPhone}
                    onChange={(e) => {
                      setCustomerPhone(e.target.value);
                      setFormError(null);
                    }}
                    placeholder="Nhập số điện thoại"
                    className="studio-input pl-10"
                  />
                </div>
              </div>

              <div className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white">
                <button
                  type="button"
                  onClick={() => setShowOptionalContact((v) => !v)}
                  aria-expanded={showOptionalContact}
                  className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-medium text-[#374151] transition hover:bg-[#FAF9F6]"
                >
                  <span>Thêm tên hoặc email (không bắt buộc)</span>
                  {showOptionalContact ? (
                    <ChevronUp className="h-4 w-4 text-[#6B7280]" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-[#6B7280]" />
                  )}
                </button>
                {showOptionalContact && (
                  <div className="space-y-3 border-t border-[#E5E7EB] p-4">
                    <div className="space-y-1">
                      <label htmlFor="customer-name" className="block text-xs font-semibold text-[#374151]">
                        Họ tên
                      </label>
                      <input
                        id="customer-name"
                        type="text"
                        autoComplete="name"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="VD: Nguyễn Minh Anh"
                        className="studio-input"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="customer-email" className="block text-xs font-semibold text-[#374151]">
                        Email
                      </label>
                      <input
                        id="customer-email"
                        type="email"
                        autoComplete="email"
                        value={customerEmail}
                        onChange={(e) => setCustomerEmail(e.target.value)}
                        placeholder="email@example.com"
                        className="studio-input"
                      />
                    </div>
                  </div>
                )}
              </div>
            </section>

            {formError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm font-medium text-rose-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{formError}</span>
              </div>
            )}
          </div>
        </div>
      </form>

      {/* Sticky bottom bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[#E5E7EB] bg-white/95 backdrop-blur-sm safe-bottom">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 pt-3 sm:px-6">
          <div>
            <p className="text-xs font-medium text-[#6B7280]">Tổng tiền (ước tính)</p>
            <p className="text-xl font-extrabold tracking-tight text-[#111827] sm:text-2xl">
              {formatVnd(totalPrice)}
            </p>
          </div>

          <button
            type="submit"
            form="create-order-form"
            disabled={submitting || !config?.photoSpecs.length}
            className="inline-flex min-w-[152px] items-center justify-center gap-2 rounded-2xl bg-[#0D7A6F] px-6 py-3.5 text-base font-bold text-white shadow-sm transition hover:bg-[#0B665C] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4.5 w-4.5 animate-spin" />
                <span>Đang gửi...</span>
              </>
            ) : (
              <>
                <span>Gửi ảnh</span>
                <ArrowRight className="h-4.5 w-4.5" />
              </>
            )}
          </button>
        </div>
      </div>
    </PublicLayout>
  );
}
