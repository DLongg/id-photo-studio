import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  BACKGROUND_COLOR_LABELS,
  DEFAULT_PHOTO_SPECS,
  DISCLAIMER_TEXT,
  ISSUE_TAG_DEFINITIONS,
  ORDER_STATUS_META,
  type DeliveryMode,
  type IssueTagCode,
  type OrderDetailDTO,
  type PhotoSpec,
  type PhotoVersionDTO,
  type PublicConfigDTO,
  type ShopPickupInfo,
} from '@id-photo/shared';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  History,
  Info,
  Loader2,
  MapPin,
  Navigation,
  Phone,
  Printer,
  RefreshCw,
  Store,
  X,
  XCircle,
} from 'lucide-react';
import {
  ApiError,
  confirmCustomerOrder,
  getCustomerOrder,
  getPublicConfig,
  getRecentOrders,
  reportCustomerPayment,
  resolveMediaUrl,
  saveRecentOrder,
  uploadOrderRevision,
  type CustomerAuth,
} from '../lib/api';
import type { AnalyzedPhoto } from '../lib/image-tools';
import { useLivePolling } from '../lib/useLivePolling';
import {
  formatDateTime,
  formatFileSize,
  formatShortDate,
  formatSpecShort,
  formatVnd,
} from '../lib/format';
import { PublicLayout, SupportTrigger, hasSocialSupport } from '../components/PublicLayout';
import { OrderStepper } from '../components/OrderStepper';
import { CopyButton } from '../components/CopyButton';
import { PromptBox } from '../components/PromptBox';
import { PhotoDropzone } from '../components/PhotoDropzone';
import { useToast } from '../components/Toast';

export function OrderDetailPage() {
  const { code = '' } = useParams<{ code: string }>();
  const location = useLocation();
  return <CustomerOrder key={`${code.toUpperCase()}:${location.key}`} code={code} routeState={location.state} />;
}

function CustomerOrder({ code, routeState }: { code: string; routeState: { created?: boolean; auth?: CustomerAuth } | null }) {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const tokenParam = searchParams.get('token') || undefined;
  const phoneParam = searchParams.get('phone') || undefined;
  const justCreated = routeState?.created || searchParams.get('created') === '1';
  const [verifiedAuth, setVerifiedAuth] = useState<CustomerAuth | null>(null);
  const [authRejected, setAuthRejected] = useState(false);

  const savedEntry = useMemo(
    () => getRecentOrders().find((item) => item.orderCode.toUpperCase() === code.toUpperCase()),
    [code]
  );

  const auth: CustomerAuth = useMemo(() => {
    if (verifiedAuth) return verifiedAuth;
    if (tokenParam) return { token: tokenParam };
    if (phoneParam) return { phone: phoneParam };
    if (routeState?.auth) return routeState.auth;
    if (savedEntry?.token) return { token: savedEntry.token };
    if (savedEntry?.phone) return { phone: savedEntry.phone };
    return {};
  }, [tokenParam, phoneParam, routeState, savedEntry, verifiedAuth]);

  const hasAuth = !authRejected && Boolean(auth.token || auth.phone);

  const [config, setConfig] = useState<PublicConfigDTO | null>(null);
  const [order, setOrder] = useState<OrderDetailDTO | null>(null);
  const [loading, setLoading] = useState(hasAuth);
  const [error, setError] = useState<string | null>(null);
  const [verifyPhone, setVerifyPhone] = useState('');
  const [verifying, setVerifying] = useState(false);

  // Interactive states
  const [revisionPhoto, setRevisionPhoto] = useState<AnalyzedPhoto | null>(null);
  const [uploadingRevision, setUploadingRevision] = useState(false);
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>('PREPAY_PRINT_NOW');
  const [disclaimerAccepted, setDisclaimerAccepted] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [reportingPayment, setReportingPayment] = useState(false);
  const [qrDownloadFailed, setQrDownloadFailed] = useState(false);
  const lastOrder = useRef<OrderDetailDTO | null>(null);

  // Modals
  const [viewerPhoto, setViewerPhoto] = useState<PhotoVersionDTO | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [dismissCreatedBanner, setDismissCreatedBanner] = useState(false);

  useEffect(() => {
    getPublicConfig()
      .then((cfg) => {
        setConfig(cfg);
        if (!cfg.hasPaymentConfig) {
          setDeliveryMode('PAY_AT_SHOP');
        }
      })
      .catch(() => undefined);
  }, []);

  const applyOrder = useCallback((next: OrderDetailDTO, announce = false) => {
    const previous = lastOrder.current;
    if (previous?.approvedVersionId !== next.approvedVersionId) setDisclaimerAccepted(false);
    if (announce && previous && previous.status !== next.status) {
      showToast(`Đơn hàng: ${ORDER_STATUS_META[next.status].label}`, 'info');
    }
    lastOrder.current = next;
    setOrder(next);
  }, [showToast]);

  const { refresh, invalidate } = useLivePolling({
    key: JSON.stringify([code, auth.token, auth.phone]),
    enabled: hasAuth && Boolean(code),
    paused: uploadingRevision || confirming || reportingPayment || verifying,
    load: (signal) => getCustomerOrder(code, auth, signal),
    onData: (data) => {
      if (!lastOrder.current) saveRecentOrder({ orderCode: data.orderCode, token: auth.token,
        phone: auth.phone, photoSpecCode: data.photoSpecCode, createdAt: data.createdAt });
      applyOrder(data, true);
      setLoading(false);
      setError(null);
    },
    onError: (err) => {
      setLoading(false);
      if (err instanceof ApiError && [401, 403].includes(err.status)) {
        lastOrder.current = null;
        setOrder(null);
        setAuthRejected(true);
        setViewerPhoto(null);
        setShowHistory(false);
      }
      if (!lastOrder.current) setError(err instanceof Error ? err.message : 'Không thể tải thông tin đơn hàng.');
    },
  });

  useEffect(() => {
    return () => {
      if (revisionPhoto?.previewUrl) {
        URL.revokeObjectURL(revisionPhoto.previewUrl);
      }
    };
  }, [revisionPhoto?.previewUrl]);

  async function handleVerifyPhone(e: FormEvent) {
    e.preventDefault();
    const cleaned = verifyPhone.replace(/[\s.-]/g, '').trim();
    if (!cleaned) {
      setError('Vui lòng nhập số điện thoại đã đặt đơn.');
      return;
    }
    setVerifying(true);
    setError(null);
    try {
      const data = await getCustomerOrder(code, { phone: cleaned });
      applyOrder(data);
      saveRecentOrder({
        orderCode: data.orderCode,
        phone: cleaned,
        photoSpecCode: data.photoSpecCode,
        createdAt: data.createdAt,
      });
      setVerifiedAuth({ phone: cleaned });
      setAuthRejected(false);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Số điện thoại không khớp với mã đơn hàng này.'
      );
    } finally {
      setVerifying(false);
    }
  }

  const resolvedSpec: PhotoSpec = useMemo(() => {
    if (order?.photoSpec) return order.photoSpec;
    const list = config?.photoSpecs?.length ? config.photoSpecs : DEFAULT_PHOTO_SPECS;
    return list.find((s) => s.code === order?.photoSpecCode) || list[0];
  }, [order, config]);

  const latestVersion = useMemo(() => {
    if (!order?.versions.length) return null;
    return [...order.versions].sort((a, b) => b.versionNumber - a.versionNumber)[0];
  }, [order]);

  const approvedVersion = useMemo(() => {
    if (!order?.versions.length) return null;
    if (order.approvedVersionId) {
      const match = order.versions.find((v) => v.id === order.approvedVersionId);
      if (match) return match;
    }
    return null;
  }, [order]);

  const latestReview = useMemo(() => {
    if (!order?.reviews.length) return null;
    return [...order.reviews].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    )[0];
  }, [order]);

  const issueTagMap = useMemo(() => {
    const defs = config?.issueTags?.length ? config.issueTags : ISSUE_TAG_DEFINITIONS;
    return new Map<IssueTagCode, string>(defs.map((d) => [d.code, d.label]));
  }, [config]);

  const shopInfo = order?.shopInfo || {
    shopName: config?.shopName || 'ID Photo Studio',
    address: config?.address || '',
    openHours: config?.openHours || '',
    phone: config?.phone || '',
    zaloUrl: config?.zaloUrl || '',
    facebookUrl: config?.facebookUrl || '',
  };

  const remainingRevisions = order ? Math.max(0, order.maxRevisions - order.revisionCount) : 0;

  async function handleUploadRevision() {
    if (!order || order.status !== 'NEEDS_REVISION' || !revisionPhoto || uploadingRevision) return;
    invalidate();
    setUploadingRevision(true);
    try {
      const updated = await uploadOrderRevision(order.orderCode, auth, {
        original: revisionPhoto.file,
        thumbnail: revisionPhoto.thumbnailFile,
        width: revisionPhoto.width,
        height: revisionPhoto.height,
        clientWarnings: revisionPhoto.warnings,
      });
      applyOrder(updated);
      URL.revokeObjectURL(revisionPhoto.previewUrl);
      setRevisionPhoto(null);
      showToast('Đã gửi phiên bản ảnh mới! Tiệm sẽ sớm kiểm tra.', 'success');
    } catch (err) {
      showToast(
        err instanceof ApiError ? err.message : 'Không thể gửi ảnh mới. Vui lòng thử lại.',
        'error'
      );
    } finally {
      setUploadingRevision(false);
    }
  }

  async function handleConfirmOrder() {
    if (!order || order.status !== 'APPROVED_WAITING_CONFIRM' || !approvedVersion || !disclaimerAccepted || confirming) return;
    invalidate();
    setConfirming(true);
    try {
      const updated = await confirmCustomerOrder(order.orderCode, auth, {
        disclaimerAccepted: true,
        approvedVersionId: approvedVersion.id,
        deliveryMode,
      });
      applyOrder(updated);
      showToast(
        deliveryMode === 'PREPAY_PRINT_NOW'
          ? 'Đã xác nhận! Vui lòng chuyển khoản theo mã VietQR.'
          : 'Đã giữ ảnh tại tiệm thành công!',
        'success'
      );
    } catch (err) {
      showToast(
        err instanceof ApiError ? err.message : 'Không thể xác nhận đơn. Vui lòng thử lại.',
        'error'
      );
    } finally {
      setConfirming(false);
    }
  }

  async function handleReportPayment() {
    if (!order || order.status !== 'AWAITING_PAYMENT' || reportingPayment) return;
    invalidate();
    setReportingPayment(true);
    try {
      const updated = await reportCustomerPayment(order.orderCode, auth);
      applyOrder(updated);
      showToast('Đã báo chuyển khoản! Tiệm sẽ đối soát và tiến hành in sớm.', 'success');
    } catch (err) {
      showToast(
        err instanceof ApiError ? err.message : 'Không thể báo chuyển khoản lúc này.',
        'error'
      );
    } finally {
      setReportingPayment(false);
    }
  }

  async function handleDownloadQr(qrUrl: string, orderCodeStr: string) {
    try {
      setQrDownloadFailed(false);
      const res = await fetch(qrUrl, { referrerPolicy: 'no-referrer' });
      if (!res.ok || !res.headers.get('Content-Type')?.startsWith('image/')) throw new Error('Invalid QR response');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `VietQR-${orderCodeStr}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      setQrDownloadFailed(true);
    }
  }

  const hasStickyFooter = Boolean(
    order &&
      ((order.status === 'NEEDS_REVISION' && remainingRevisions > 0) ||
        order.status === 'APPROVED_WAITING_CONFIRM' ||
        order.status === 'AWAITING_PAYMENT' ||
        order.status === 'RESERVED_AT_SHOP' ||
        order.status === 'READY_FOR_PICKUP')
  );

  const pageTitle =
    order?.status === 'AWAITING_PAYMENT' || order?.status === 'PAYMENT_REPORTED'
      ? 'Thanh toán'
      : 'Chi tiết đơn hàng';

  const mapsUrl = shopInfo.address
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(shopInfo.address)}`
    : null;


  return (
    <PublicLayout
      shopName={shopInfo.shopName}
      support={shopInfo}
      headerAction="track"
      hasStickyFooter={hasStickyFooter}
    >
      <div className="space-y-5">
        {/* Back + Refresh row */}
        <div className="flex items-center justify-between">
          <Link
            to="/track"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0D7A6F] underline underline-offset-4 hover:text-[#0B665C]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Đơn hàng</span>
          </Link>

          {order && (
            <button
              type="button"
              onClick={refresh}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs font-semibold text-[#374151] transition hover:border-[#0D7A6F]/40 hover:text-[#0D7A6F]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Cập nhật</span>
            </button>
          )}
        </div>

        {/* Inline phone verification if missing credentials */}
        {!hasAuth && !order && (
          <div className="studio-card space-y-4 p-5">
            <div className="space-y-1">
              <h1 className="text-xl font-extrabold text-[#111827]">Xác minh tra cứu đơn</h1>
              <p className="text-sm text-[#4B5563]">
                Nhập số điện thoại đặt đơn <span className="font-bold text-[#111827]">{code}</span>{' '}
                để xem trạng thái và ảnh của bạn.
              </p>
            </div>
            <form onSubmit={handleVerifyPhone} className="space-y-3">
              <div className="relative">
                <Phone className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#6B7280]" />
                <input
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  aria-label="Số điện thoại đặt đơn"
                  value={verifyPhone}
                  onChange={(e) => {
                    setVerifyPhone(e.target.value);
                    setError(null);
                  }}
                  placeholder="Nhập số điện thoại đặt đơn"
                  className="studio-input pl-10"
                />
              </div>
              {error && (
                <p className="flex items-center gap-1.5 text-sm text-rose-700">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </p>
              )}
              <button
                type="submit"
                disabled={verifying}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0D7A6F] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#0B665C] disabled:opacity-60"
              >
                {verifying ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                <span>Xem đơn hàng</span>
              </button>
            </form>
          </div>
        )}

        {/* Loading state */}
        {loading && !order && (
          <div className="studio-card flex flex-col items-center justify-center gap-3 py-14 text-center">
            <Loader2 className="h-7 w-7 animate-spin text-[#0D7A6F]" />
            <p className="text-sm font-medium text-[#4B5563]">Đang tải chi tiết đơn hàng...</p>
          </div>
        )}

        {/* Error state when auth failed */}
        {!loading && error && !order && hasAuth && (
          <div className="studio-card space-y-4 p-5 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-rose-600">
              <AlertCircle className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <h1 className="text-lg font-bold text-[#111827]">Không thể mở đơn hàng</h1>
              <p className="text-sm text-[#4B5563]" role="alert">{error}</p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <button type="button" onClick={refresh} className="rounded-xl border border-[#D1D5DB] bg-white px-4 py-2.5 text-sm font-semibold">Thử lại</button>
              <button
                type="button"
                onClick={() => navigate('/track')}
                className="rounded-xl bg-[#0D7A6F] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#0B665C]"
              >
                Tra cứu lại
              </button>
              <Link
                to="/"
                className="rounded-xl border border-[#D1D5DB] bg-white px-4 py-2.5 text-sm font-semibold text-[#374151] hover:bg-[#FAF9F6]"
              >
                Tạo đơn mới
              </Link>
            </div>
          </div>
        )}

        {/* Loaded order detail */}
        {order && (
          <>
            <h1 className="text-2xl font-extrabold tracking-tight text-[#111827] sm:text-3xl">
              {pageTitle}
            </h1>

            {/* Save code hint right after creation */}
            {justCreated && !dismissCreatedBanner && (
              <div className="flex items-start justify-between gap-3 rounded-2xl border border-[#0D7A6F]/30 bg-[#EBF7F4] px-4 py-3 text-sm text-[#0B5D54]">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4.5 w-4.5 shrink-0 text-[#0D7A6F]" />
                  <div>
                    <p className="font-bold">Đã gửi ảnh thành công!</p>
                    <p className="mt-0.5 text-xs sm:text-sm">
                      Hãy lưu lại mã đơn <strong>{order.orderCode}</strong> hoặc đánh dấu trang này
                      để theo dõi kết quả duyệt ảnh.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDismissCreatedBanner(true)}
                  aria-label="Đóng nhắc nhở"
                  className="rounded-lg p-1 text-[#0D7A6F] hover:bg-white/60"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {/* Order code pill */}
            <div className="flex items-center justify-between rounded-2xl border border-[#E5E7EB] bg-white px-4 py-3">
              <div className="flex items-center gap-1.5">
                <span className="text-base font-extrabold tracking-tight text-[#111827]">
                  {order.orderCode}
                </span>
                <CopyButton value={order.orderCode} variant="icon" ariaLabel="Sao chép mã đơn" />
              </div>
              <span className="text-sm font-medium text-[#6B7280]">
                {formatShortDate(order.createdAt)}
              </span>
            </div>

            {/* 4-step stepper */}
            <div className="flex justify-end">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EBF7F4] px-2.5 py-1 text-xs font-semibold text-[#0B665C]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#0D7A6F] motion-safe:animate-pulse" />
                Tự động cập nhật
              </span>
            </div>
            <OrderStepper status={order.status} />

            {order.customerNote?.trim() && (
              <section aria-label="Ghi chú nhận ảnh" className="studio-card flex items-start gap-2.5 px-4 py-3 text-sm text-[#374151]">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#0D7A6F]" aria-hidden="true" />
                <div className="min-w-0 space-y-1">
                  <h2 className="font-bold text-[#111827]">Ghi chú nhận ảnh</h2>
                  <p className="whitespace-pre-wrap break-words">{order.customerNote}</p>
                </div>
              </section>
            )}

            {/* ================= STATUS: PENDING_REVIEW ================= */}
            {order.status === 'PENDING_REVIEW' && (
              <div className="space-y-4">
                <div className="flex items-start gap-3 rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3.5 text-sky-900">
                  <Clock className="mt-0.5 h-5 w-5 shrink-0 text-sky-600" />
                  <div>
                    <p className="text-base font-bold">Đang chờ tiệm kiểm tra ảnh</p>
                    <p className="mt-0.5 text-sm text-sky-800/90">
                      Thợ sẽ kiểm tra độ nét, ánh sáng, phông nền và tỉ lệ để đảm bảo ảnh in đẹp
                      nhất.
                    </p>
                  </div>
                </div>

                {latestVersion && (
                  <PhotoSummaryCard
                    version={latestVersion}
                    title={`Ảnh đã gửi · v${latestVersion.versionNumber}`}
                    specLabel={formatSpecShort(order.photoSpecCode, order.photoSpecLabel)}
                    bgLabel={BACKGROUND_COLOR_LABELS[order.backgroundColor]}
                    quantity={order.quantity}
                    photosPerSheet={resolvedSpec.photosPerSheet}
                    extraNote={`Còn ${remainingRevisions} lượt gửi lại · Tổng ${formatVnd(order.totalPrice)}`}
                    onViewPhoto={() => setViewerPhoto(latestVersion)}
                    onViewHistory={() => setShowHistory(true)}
                  />
                )}
              </div>
            )}

            {/* ================= STATUS: NEEDS_REVISION (K3) ================= */}
            {order.status === 'NEEDS_REVISION' && (
              <div className="space-y-5">
                <div className="flex items-start gap-3 rounded-2xl border border-[#F59E0B]/50 bg-[#FFF7E6] px-4 py-3.5 text-[#92400E]">
                  <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#D97706]" />
                  <div>
                    <p className="text-base font-bold text-[#111827]">Cần chỉnh sửa ảnh</p>
                    <p className="mt-0.5 text-sm text-[#78350F]">
                      Tiệm đã kiểm tra và góp ý để ảnh in đẹp hơn.
                    </p>
                  </div>
                </div>

                {latestVersion && (
                  <PhotoSummaryCard
                    version={latestVersion}
                    title={`Ảnh đã gửi · v${latestVersion.versionNumber}`}
                    specLabel={formatSpecShort(order.photoSpecCode, order.photoSpecLabel)}
                    bgLabel={BACKGROUND_COLOR_LABELS[order.backgroundColor]}
                    quantity={order.quantity}
                    extraNote={
                      remainingRevisions > 0
                        ? `Còn ${remainingRevisions} lượt gửi lại`
                        : 'Đã hết lượt gửi lại ảnh'
                    }
                    onViewPhoto={() => setViewerPhoto(latestVersion)}
                    onViewHistory={() => setShowHistory(true)}
                  />
                )}

                {latestReview && (
                  <section className="space-y-3">
                    <h2 className="text-lg font-bold text-[#111827]">Góp ý từ tiệm</h2>

                    {latestReview.issueTags.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {latestReview.issueTags.map((tag) => (
                          <span
                            key={tag}
                            className="inline-flex items-center gap-1.5 rounded-full border border-[#F59E0B]/60 bg-[#FFF7E6] px-3 py-1 text-xs font-semibold text-[#92400E]"
                          >
                            <AlertCircle className="h-3.5 w-3.5 text-[#D97706]" />
                            <span>{issueTagMap.get(tag) || tag}</span>
                          </span>
                        ))}
                      </div>
                    )}

                    {latestReview.comment && (
                      <p className="text-sm leading-relaxed text-[#374151]">
                        {latestReview.comment}
                      </p>
                    )}

                    {latestReview.generatedPrompt && (
                      <PromptBox
                        title="Hướng dẫn chỉnh ảnh từ tiệm"
                        targetAspectRatio={`${resolvedSpec.ratioWidth}:${resolvedSpec.ratioHeight}`}
                        prompt={latestReview.generatedPrompt}
                      />
                    )}
                  </section>
                )}

                {remainingRevisions > 0 ? (
                  <section className="space-y-2.5">
                    <PhotoDropzone
                      spec={resolvedSpec}
                      backgroundColor={order.backgroundColor}
                      photo={revisionPhoto}
                      onPhotoChange={setRevisionPhoto}
                      emptyTitle="Tải ảnh đã chỉnh sửa"
                      emptySubtitle="JPG, PNG, WebP · Tối đa 20 MB"
                      showPromptOnWarning={false}
                      disabled={uploadingRevision}
                    />
                  </section>
                ) : (
                  <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
                    <p className="font-bold">Đơn hàng đã hết lượt gửi lại ảnh ({order.maxRevisions}/{order.maxRevisions})</p>
                    <p className="mt-1">
                      Vui lòng liên hệ tiệm để được hỗ trợ trực tiếp hoặc tạo đơn mới.
                    </p>
                   </div>
                 )}
                 {(hasSocialSupport(shopInfo) || shopInfo.phone) && (
                   <aside aria-label="Hỗ trợ chỉnh ảnh" className="space-y-2 rounded-2xl border border-[#0D7A6F]/20 bg-[#EBF7F4] p-3 text-sm text-slate-700">
                     <p><strong>Không tiện tự sửa?</strong> {hasSocialSupport(shopInfo) ? 'Nhắn trực tiếp cho tiệm' : 'Gọi cho tiệm'} và cung cấp mã đơn để được hỗ trợ.</p>
                     <div className="flex flex-wrap items-center gap-3">
                       <SupportTrigger label="Nhờ tiệm hỗ trợ" />
                       {shopInfo.phone && !hasSocialSupport(shopInfo) && <a href={`tel:${shopInfo.phone}`} className="font-semibold text-[#0D7A6F] underline underline-offset-4">Gọi {shopInfo.phone}</a>}
                       <CopyButton value={order.orderCode} label="Sao chép mã đơn" />
                     </div>
                   </aside>
                 )}
               </div>
             )}

             {/* ================= STATUS: APPROVED_WAITING_CONFIRM (K4) ================= */}
            {order.status === 'APPROVED_WAITING_CONFIRM' && (
              <div className="space-y-5">
                <div className="flex items-start gap-3 rounded-2xl border border-[#0D7A6F]/25 bg-[#EBF7F4] px-4 py-3.5 text-[#0B5D54]">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#0D7A6F]" />
                  <div>
                    <p className="text-base font-bold text-[#111827]">Ảnh đã được duyệt</p>
                    <p className="mt-0.5 text-sm text-[#374151]">
                      Bạn xác nhận ảnh và chọn cách in nhé.
                    </p>
                  </div>
                </div>

                {approvedVersion && (
                  <PhotoSummaryCard
                    version={approvedVersion}
                    title={`Ảnh đã duyệt · v${approvedVersion.versionNumber}`}
                    specLabel={formatSpecShort(order.photoSpecCode, order.photoSpecLabel)}
                    bgLabel={BACKGROUND_COLOR_LABELS[order.backgroundColor]}
                    quantity={order.quantity}
                    photosPerSheet={resolvedSpec.photosPerSheet}
                    onViewPhoto={() => setViewerPhoto(approvedVersion)}
                    onViewHistory={() => setShowHistory(true)}
                  />
                )}

                <section className="space-y-3">
                  <h2 className="text-lg font-bold text-[#111827]">Chọn phương thức in</h2>
                  <div className="space-y-2.5">
                    <button
                      type="button"
                      disabled={config !== null && !config.hasPaymentConfig}
                      onClick={() => setDeliveryMode('PREPAY_PRINT_NOW')}
                      className={`flex w-full items-center gap-3.5 rounded-2xl border p-4 text-left transition ${
                        deliveryMode === 'PREPAY_PRINT_NOW'
                          ? 'border-2 border-[#0D7A6F] bg-[#EBF7F4]'
                          : 'border-[#D1D5DB] bg-white hover:border-[#0D7A6F]/40'
                      } ${config !== null && !config.hasPaymentConfig ? 'cursor-not-allowed opacity-50' : ''}`}
                    >
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${
                          deliveryMode === 'PREPAY_PRINT_NOW'
                            ? 'border-[#0D7A6F]'
                            : 'border-[#9CA3AF]'
                        }`}
                      >
                        {deliveryMode === 'PREPAY_PRINT_NOW' && (
                          <span className="h-2.5 w-2.5 rounded-full bg-[#0D7A6F]" />
                        )}
                      </span>
                      <Printer className="h-6 w-6 shrink-0 text-[#111827]" />
                      <div className="border-l border-[#D1D5DB]/80 pl-3.5">
                        <p className="text-base font-bold text-[#111827]">
                          In ngay – chỉ đến lấy
                        </p>
                        <p className="text-xs text-[#4B5563] sm:text-sm">
                          {config !== null && !config.hasPaymentConfig
                            ? 'Tiệm chưa bật cấu hình chuyển khoản.'
                            : 'Chuyển khoản trước, tiệm in sẵn.'}
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setDeliveryMode('PAY_AT_SHOP')}
                      className={`flex w-full items-center gap-3.5 rounded-2xl border p-4 text-left transition ${
                        deliveryMode === 'PAY_AT_SHOP'
                          ? 'border-2 border-[#0D7A6F] bg-[#EBF7F4]'
                          : 'border-[#D1D5DB] bg-white hover:border-[#0D7A6F]/40'
                      }`}
                    >
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${
                          deliveryMode === 'PAY_AT_SHOP' ? 'border-[#0D7A6F]' : 'border-[#9CA3AF]'
                        }`}
                      >
                        {deliveryMode === 'PAY_AT_SHOP' && (
                          <span className="h-2.5 w-2.5 rounded-full bg-[#0D7A6F]" />
                        )}
                      </span>
                      <Store className="h-6 w-6 shrink-0 text-[#111827]" />
                      <div className="border-l border-[#D1D5DB]/80 pl-3.5">
                        <p className="text-base font-bold text-[#111827]">
                          Đến tiệm in &amp; thanh toán
                        </p>
                        <p className="text-xs text-[#4B5563] sm:text-sm">
                          Giữ file {config?.holdDays ?? 5} ngày, trả tiền khi đến tiệm.
                        </p>
                      </div>
                    </button>
                  </div>
                </section>

                {/* Mandatory disclaimer checkbox */}
                <section className="space-y-2.5">
                  <h2 className="text-lg font-bold text-[#111827]">Xác nhận bản in</h2>
                  <label className="studio-card flex cursor-pointer items-start gap-3 p-4 transition hover:border-[#0D7A6F]/50">
                    <input
                      type="checkbox"
                      checked={disclaimerAccepted}
                      onChange={(e) => setDisclaimerAccepted(e.target.checked)}
                      className="mt-1 h-5 w-5 shrink-0 rounded border-[#9CA3AF] accent-[#0D7A6F]"
                    />
                    <span className="text-xs leading-relaxed text-[#374151] sm:text-sm">
                      {config?.disclaimerText || DISCLAIMER_TEXT}
                    </span>
                  </label>
                </section>
              </div>
            )}

            {/* ================= STATUS: AWAITING_PAYMENT (K5) ================= */}
            {order.status === 'AWAITING_PAYMENT' && (
              <div className="space-y-4">
                <div className="flex items-start gap-3 rounded-2xl border border-[#F59E0B]/50 bg-[#FFF7E6] px-4 py-3.5 text-[#92400E]">
                  <Clock className="mt-0.5 h-5 w-5 shrink-0 text-[#D97706]" />
                  <div>
                    <p className="text-base font-bold text-[#111827]">Chờ chuyển khoản</p>
                    <p className="mt-0.5 text-sm text-[#78350F]">
                      Tiệm sẽ in ngay sau khi xác nhận thanh toán.
                      {order.expiresAt ? ` Hạn chuyển khoản: ${formatShortDate(order.expiresAt)}.` : ''}
                    </p>
                  </div>
                </div>

                <div className="studio-card space-y-5 p-5">
                  <div className="text-center">
                    <p className="text-sm font-medium text-[#4B5563]">Số tiền thanh toán</p>
                    <p className="mt-1 text-3xl font-extrabold tracking-tight text-[#111827]">
                      {formatVnd(order.totalPrice)}
                    </p>
                  </div>

                  {order.vietQr && (
                    <>
                      <div className="flex flex-col items-center gap-3">
                        <div className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white p-2 shadow-xs">
                          <img
                            src={order.vietQr.qrImageUrl}
                            alt={`Mã VietQR cho đơn ${order.orderCode}`}
                            className="h-52 w-52 object-contain sm:h-56 sm:w-56"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void handleDownloadQr(order.vietQr!.qrImageUrl, order.orderCode)
                          }
                          className="inline-flex items-center gap-2 rounded-xl border border-[#0D7A6F] bg-white px-5 py-2.5 text-sm font-bold text-[#0D7A6F] transition hover:bg-[#EBF7F4]"
                        >
                          <Download className="h-4 w-4" />
                          <span>Tải mã QR</span>
                        </button>
                        {qrDownloadFailed && <a href={order.vietQr.qrImageUrl} target="_blank" rel="noreferrer" className="text-sm font-semibold text-[#0D7A6F] underline">Mở ảnh QR để lưu hoặc dùng thông tin chuyển khoản bên dưới</a>}
                      </div>

                      <div className="space-y-3 border-t border-[#E5E7EB] pt-4">
                        <h2 className="text-base font-bold text-[#111827]">
                          Thông tin chuyển khoản
                        </h2>
                        <div className="space-y-2.5 text-sm">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[#6B7280]">Ngân hàng</span>
                            <span className="font-bold text-[#111827]">
                              {order.vietQr.bankName}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[#6B7280]">Chủ tài khoản</span>
                            <span className="font-bold text-[#111827]">
                              {order.vietQr.accountName}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[#6B7280]">Số tài khoản</span>
                            <span className="inline-flex items-center gap-1 font-bold text-[#111827]">
                              <span>{order.vietQr.accountNo}</span>
                              <CopyButton
                                value={order.vietQr.accountNo}
                                variant="icon"
                                ariaLabel="Sao chép số tài khoản"
                              />
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[#6B7280]">Nội dung CK</span>
                            <span className="inline-flex items-center gap-1 font-bold text-[#111827]">
                              <span>{order.vietQr.transferContent}</span>
                              <CopyButton
                                value={order.vietQr.transferContent}
                                variant="icon"
                                ariaLabel="Sao chép nội dung chuyển khoản"
                              />
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 rounded-xl bg-[#EBF7F4] px-3.5 py-2.5 text-xs font-medium text-[#0B5D54] sm:text-sm">
                          <Info className="h-4 w-4 shrink-0 text-[#0D7A6F]" />
                          <span>Vui lòng chuyển đúng số tiền và nội dung.</span>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* ================= STATUS: PAYMENT_REPORTED ================= */}
            {order.status === 'PAYMENT_REPORTED' && (
              <div className="space-y-4">
                <div className="flex items-start gap-3 rounded-2xl border border-violet-200 bg-violet-50 px-4 py-3.5 text-violet-900">
                  <Clock className="mt-0.5 h-5 w-5 shrink-0 text-violet-600" />
                  <div>
                    <p className="text-base font-bold">Đã báo chuyển khoản · Chờ tiệm đối soát</p>
                    <p className="mt-0.5 text-sm text-violet-800/90">
                      Tiệm đang kiểm tra giao dịch và sẽ tiến hành in ngay sau khi xác nhận đã nhận
                      đủ {formatVnd(order.totalPrice)}.
                    </p>
                  </div>
                </div>

                {approvedVersion && (
                  <PhotoSummaryCard
                    version={approvedVersion}
                    title={`Ảnh đã duyệt · v${approvedVersion.versionNumber}`}
                    specLabel={formatSpecShort(order.photoSpecCode, order.photoSpecLabel)}
                    bgLabel={BACKGROUND_COLOR_LABELS[order.backgroundColor]}
                    quantity={order.quantity}
                    photosPerSheet={resolvedSpec.photosPerSheet}
                    extraNote={`Chuyển khoản trước · ${formatVnd(order.totalPrice)}`}
                    onViewPhoto={() => setViewerPhoto(approvedVersion)}
                    onViewHistory={() => setShowHistory(true)}
                  />
                )}

                <ShopAddressCard shopInfo={shopInfo} />
              </div>
            )}

            {/* ================= STATUS: RESERVED_AT_SHOP (K6) ================= */}
            {order.status === 'RESERVED_AT_SHOP' && (
              <div className="space-y-4">
                <div className="flex items-start gap-3 rounded-2xl border border-[#0D7A6F]/25 bg-[#EBF7F4] px-4 py-3.5">
                  <Store className="mt-0.5 h-6 w-6 shrink-0 text-[#0D7A6F]" />
                  <div>
                    <p className="text-base font-bold text-[#111827]">Đã giữ ảnh tại tiệm</p>
                    <p className="mt-0.5 text-sm text-[#374151]">
                      Bạn đến tiệm, đọc mã đơn và thanh toán khi in.
                    </p>
                  </div>
                </div>

                <div className="studio-card space-y-4 p-5 text-center">
                  <div>
                    <p className="text-sm text-[#4B5563]">Mã đơn của bạn</p>
                    <p className="mt-1 text-2xl font-extrabold tracking-tight text-[#111827] sm:text-3xl">
                      {order.orderCode}
                    </p>
                  </div>

                  <CopyButton
                    value={order.orderCode}
                    label="Sao chép mã đơn"
                    copiedLabel="Đã sao chép"
                    className="mx-auto px-5 py-2.5"
                  />

                  <div className="flex items-start gap-3 rounded-xl border border-[#F59E0B]/50 bg-[#FFF7E6] px-4 py-3 text-left">
                    <Clock className="mt-0.5 h-5 w-5 shrink-0 text-[#D97706]" />
                    <div>
                      <p className="text-sm font-bold text-[#111827]">
                        Giữ file đến {formatShortDate(order.expiresAt)}
                      </p>
                      <p className="text-xs text-[#78350F]">Tiệm chỉ in khi bạn đến.</p>
                    </div>
                  </div>
                </div>

                <ShopAddressCard shopInfo={shopInfo} />

                {approvedVersion && (
                  <PhotoSummaryCard
                    version={approvedVersion}
                    title={`Ảnh đã duyệt · v${approvedVersion.versionNumber}`}
                    specLabel={formatSpecShort(order.photoSpecCode, order.photoSpecLabel)}
                    bgLabel={BACKGROUND_COLOR_LABELS[order.backgroundColor]}
                    quantity={order.quantity}
                    extraNote="Thanh toán tại tiệm"
                    onViewPhoto={() => setViewerPhoto(approvedVersion)}
                    onViewHistory={() => setShowHistory(true)}
                  />
                )}
              </div>
            )}

            {/* ================= STATUS: PRINTING ================= */}
            {order.status === 'PRINTING' && (
              <div className="space-y-4">
                <div className="flex items-start gap-3 rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3.5 text-sky-900">
                  <Printer className="mt-0.5 h-5 w-5 shrink-0 text-sky-600" />
                  <div>
                    <p className="text-base font-bold">Tiệm đang in ảnh cho bạn</p>
                    <p className="mt-0.5 text-sm text-sky-800/90">
                      Tiệm đang in ảnh. Trạng thái sẽ tự cập nhật tại đây khi bạn có thể đến lấy.
                    </p>
                  </div>
                </div>

                {approvedVersion && (
                  <PhotoSummaryCard
                    version={approvedVersion}
                    title={`Ảnh đang in · v${approvedVersion.versionNumber}`}
                    specLabel={formatSpecShort(order.photoSpecCode, order.photoSpecLabel)}
                    bgLabel={BACKGROUND_COLOR_LABELS[order.backgroundColor]}
                    quantity={order.quantity}
                    photosPerSheet={resolvedSpec.photosPerSheet}
                    extraNote={`Tổng ${formatVnd(order.totalPrice)}`}
                    onViewPhoto={() => setViewerPhoto(approvedVersion)}
                    onViewHistory={() => setShowHistory(true)}
                  />
                )}

                <ShopAddressCard shopInfo={shopInfo} />
              </div>
            )}

            {/* ================= STATUS: READY_FOR_PICKUP ================= */}
            {order.status === 'READY_FOR_PICKUP' && (
              <div className="space-y-4">
                <div className="flex items-start gap-3 rounded-2xl border border-[#0D7A6F]/30 bg-[#EBF7F4] px-4 py-3.5">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#0D7A6F]" />
                  <div>
                    <p className="text-base font-bold text-[#111827]">
                      Ảnh đã in xong — Sẵn sàng đến lấy
                    </p>
                    <p className="mt-0.5 text-sm text-[#374151]">
                      Vui lòng đọc mã đơn <strong>{order.orderCode}</strong> tại quầy để nhận ảnh.
                    </p>
                  </div>
                </div>

                <ShopAddressCard shopInfo={shopInfo} />

                {approvedVersion && (
                  <PhotoSummaryCard
                    version={approvedVersion}
                    title={`Ảnh đã in · v${approvedVersion.versionNumber}`}
                    specLabel={formatSpecShort(order.photoSpecCode, order.photoSpecLabel)}
                    bgLabel={BACKGROUND_COLOR_LABELS[order.backgroundColor]}
                    quantity={order.quantity}
                    photosPerSheet={resolvedSpec.photosPerSheet}
                    onViewPhoto={() => setViewerPhoto(approvedVersion)}
                    onViewHistory={() => setShowHistory(true)}
                  />
                )}
              </div>
            )}

            {/* ================= STATUS: COMPLETED ================= */}
            {order.status === 'COMPLETED' && (
              <div className="space-y-4">
                <div className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-[#E6F7F1] px-4 py-3.5 text-[#0B5D54]">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#0D7A6F]" />
                  <div>
                    <p className="text-base font-bold text-[#111827]">Đơn hàng đã hoàn tất</p>
                    <p className="mt-0.5 text-sm text-[#374151]">
                      Cảm ơn bạn đã sử dụng dịch vụ tại {shopInfo.shopName}.
                    </p>
                  </div>
                </div>

                {approvedVersion && (
                  <PhotoSummaryCard
                    version={approvedVersion}
                    title={`Bản đã in · v${approvedVersion.versionNumber}`}
                    specLabel={formatSpecShort(order.photoSpecCode, order.photoSpecLabel)}
                    bgLabel={BACKGROUND_COLOR_LABELS[order.backgroundColor]}
                    quantity={order.quantity}
                    photosPerSheet={resolvedSpec.photosPerSheet}
                    extraNote={`Tổng thanh toán: ${formatVnd(order.totalPrice)}`}
                    onViewPhoto={() => setViewerPhoto(approvedVersion)}
                    onViewHistory={() => setShowHistory(true)}
                  />
                )}

                <Link
                  to="/"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#0D7A6F] px-5 py-3.5 text-sm font-bold text-white hover:bg-[#0B665C]"
                >
                  <span>Tạo đơn ảnh thẻ mới</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            )}

            {/* ================= STATUS: CANCELLED / EXPIRED ================= */}
            {(order.status === 'CANCELLED' || order.status === 'EXPIRED') && (
              <div className="space-y-4">
                <div className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3.5 text-rose-900">
                  <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
                  <div>
                    <p className="text-base font-bold">
                      {order.status === 'EXPIRED' ? 'Đơn hàng đã hết hạn giữ file' : 'Đơn hàng đã hủy'}
                    </p>
                    <p className="mt-0.5 text-sm text-rose-800/90">
                      {order.status === 'EXPIRED'
                        ? 'File ảnh đã được dọn tự động theo chính sách bảo mật. Bạn có thể tạo đơn mới bất cứ lúc nào.'
                        : 'Đơn hàng này đã được hủy. Nếu cần hỗ trợ thêm, vui lòng liên hệ tiệm.'}
                    </p>
                  </div>
                </div>

                <Link
                  to="/"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#0D7A6F] px-5 py-3.5 text-sm font-bold text-white hover:bg-[#0B665C]"
                >
                  <span>Tạo đơn mới</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            )}
          </>
        )}
      </div>

      {/* ================= STICKY FOOTERS PER STATUS ================= */}
      {order && order.status === 'NEEDS_REVISION' && remainingRevisions > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[#E5E7EB] bg-white/95 backdrop-blur-sm safe-bottom">
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-4 px-4 pt-3 sm:px-6">
            <div>
              <p className="text-xs font-medium text-[#6B7280]">Tổng tiền</p>
              <p className="text-xl font-extrabold text-[#111827]">{formatVnd(order.totalPrice)}</p>
            </div>
            <button
              type="button"
              disabled={!revisionPhoto || uploadingRevision}
              onClick={() => void handleUploadRevision()}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#0D7A6F] px-6 py-3.5 text-sm font-bold text-white transition hover:bg-[#0B665C] disabled:cursor-not-allowed disabled:opacity-45 sm:text-base"
            >
              {uploadingRevision ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Đang gửi...</span>
                </>
              ) : (
                <>
                  <span>Gửi ảnh mới</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {order && order.status === 'APPROVED_WAITING_CONFIRM' && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[#E5E7EB] bg-white/95 backdrop-blur-sm safe-bottom">
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-4 px-4 pt-3 sm:px-6">
            <div>
              <p className="text-xs font-medium text-[#6B7280]">Tổng tiền</p>
              <p className="text-xl font-extrabold text-[#111827]">{formatVnd(order.totalPrice)}</p>
            </div>
            <button
              type="button"
              disabled={!approvedVersion || !disclaimerAccepted || confirming}
              onClick={() => void handleConfirmOrder()}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#0D7A6F] px-6 py-3.5 text-sm font-bold text-white transition hover:bg-[#0B665C] disabled:cursor-not-allowed disabled:bg-[#0D7A6F]/45 sm:text-base"
            >
              {confirming ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Đang xác nhận...</span>
                </>
              ) : (
                <>
                  <span>Tiếp tục</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {order && order.status === 'AWAITING_PAYMENT' && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[#E5E7EB] bg-white/95 backdrop-blur-sm safe-bottom">
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-4 px-4 pt-3 sm:px-6">
            <div>
              <p className="text-xs font-medium text-[#6B7280]">Tổng tiền</p>
              <p className="text-xl font-extrabold text-[#111827]">{formatVnd(order.totalPrice)}</p>
            </div>
            <button
              type="button"
              disabled={reportingPayment}
              onClick={() => void handleReportPayment()}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#0D7A6F] px-5 py-3.5 text-sm font-bold text-white transition hover:bg-[#0B665C] disabled:opacity-60 sm:text-base"
            >
              {reportingPayment ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Check className="h-4.5 w-4.5" />
              )}
              <span>Tôi đã chuyển khoản</span>
            </button>
          </div>
        </div>
      )}

      {order &&
        (order.status === 'RESERVED_AT_SHOP' || order.status === 'READY_FOR_PICKUP') && (
          <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[#E5E7EB] bg-white/95 backdrop-blur-sm safe-bottom">
            <div className="mx-auto flex max-w-2xl items-center justify-between gap-4 px-4 pt-3 sm:px-6">
              <div>
                <p className="text-xs font-medium text-[#6B7280]">
                  {order.deliveryMode === 'PAY_AT_SHOP' ? 'Thanh toán tại tiệm' : 'Tổng tiền'}
                </p>
                <p className="text-xl font-extrabold text-[#111827]">
                  {formatVnd(order.totalPrice)}
                </p>
              </div>
              {mapsUrl ? (
                <a
                  href={mapsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#0D7A6F] px-6 py-3.5 text-sm font-bold text-white transition hover:bg-[#0B665C] sm:text-base"
                >
                  <Navigation className="h-4 w-4" />
                  <span>Chỉ đường</span>
                </a>
              ) : (
                <CopyButton value={order.orderCode} label="Sao chép mã đơn" />
              )}
            </div>
          </div>
        )}

      {/* ================= PHOTO FULLSCREEN VIEWER MODAL ================= */}
      {viewerPhoto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Xem ảnh chi tiết"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setViewerPhoto(null)}
        >
          <div
            className="relative max-h-[90dvh] w-full max-w-xl overflow-hidden rounded-2xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E5E7EB] px-4 py-3">
              <p className="text-sm font-bold text-[#111827]">
                Phiên bản v{viewerPhoto.versionNumber} · {viewerPhoto.width} × {viewerPhoto.height}{' '}
                px
              </p>
              <button
                type="button"
                onClick={() => setViewerPhoto(null)}
                aria-label="Đóng"
                className="rounded-lg p-1.5 text-[#4B5563] hover:bg-[#F3F4F6]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex max-h-[75dvh] items-center justify-center bg-[#111827]/5 p-4">
              {viewerPhoto.originalUrl || viewerPhoto.thumbUrl ? (
                <img
                  src={resolveMediaUrl(viewerPhoto.originalUrl || viewerPhoto.thumbUrl)}
                  alt={`Ảnh phiên bản v${viewerPhoto.versionNumber}`}
                  referrerPolicy="no-referrer"
                  className="max-h-[70dvh] rounded-xl object-contain"
                />
              ) : (
                <p className="py-12 text-sm text-[#6B7280]">Ảnh không còn lưu trữ.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================= VERSION HISTORY MODAL ================= */}
      {showHistory && order && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Lịch sử phiên bản ảnh"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
          onClick={() => setShowHistory(false)}
        >
          <div
            className="max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-3">
              <h2 className="text-base font-bold text-[#111827]">Lịch sử phiên bản ảnh</h2>
              <button
                type="button"
                onClick={() => setShowHistory(false)}
                aria-label="Đóng"
                className="rounded-lg p-1.5 text-[#6B7280] hover:bg-[#F3F4F6]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              {[...order.versions]
                .sort((a, b) => b.versionNumber - a.versionNumber)
                .map((ver) => {
                  const review = order.reviews.find((r) => r.photoVersionId === ver.id);
                  return (
                    <div
                      key={ver.id}
                      className="rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] p-3"
                    >
                      <div className="flex items-start gap-3">
                        <div className="h-16 w-12 shrink-0 overflow-hidden rounded-lg border border-[#E5E7EB] bg-white">
                          {ver.thumbUrl ? (
                            <img
                              src={resolveMediaUrl(ver.thumbUrl)}
                              alt={`v${ver.versionNumber}`}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full items-center justify-center text-[10px] text-[#9CA3AF]">
                              Đã dọn
                            </div>
                          )}
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-bold text-[#111827]">
                              Phiên bản v{ver.versionNumber}
                            </p>
                            <span className="text-xs text-[#6B7280]">
                              {formatDateTime(ver.createdAt)}
                            </span>
                          </div>
                          <p className="text-xs text-[#6B7280]">
                            {ver.width} × {ver.height} px · {formatFileSize(ver.fileSize)}
                          </p>
                          {review && (
                            <div className="pt-1">
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${
                                  review.decision === 'APPROVED'
                                    ? 'bg-[#E6F7F1] text-[#0D7A6F]'
                                    : 'bg-[#FFF7E6] text-[#92400E]'
                                }`}
                              >
                                {review.decision === 'APPROVED' ? (
                                  <>
                                    <CheckCircle2 className="h-3 w-3" /> Đã duyệt đạt chuẩn
                                  </>
                                ) : (
                                  <>
                                    <AlertTriangle className="h-3 w-3" /> Yêu cầu chỉnh sửa
                                  </>
                                )}
                              </span>
                              {review.comment && (
                                <p className="mt-1 text-xs text-[#374151]">{review.comment}</p>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      )}
    </PublicLayout>
  );
}

interface PhotoSummaryCardProps {
  version: PhotoVersionDTO;
  title: string;
  specLabel: string;
  bgLabel: string;
  quantity: number;
  photosPerSheet?: number;
  extraNote?: string;
  onViewPhoto: () => void;
  onViewHistory: () => void;
}

function PhotoSummaryCard({
  version,
  title,
  specLabel,
  bgLabel,
  quantity,
  photosPerSheet,
  extraNote,
  onViewPhoto,
  onViewHistory,
}: PhotoSummaryCardProps) {
  return (
    <div className="studio-card flex items-start gap-3.5 p-3.5 sm:p-4">
      <div className="h-28 w-22 shrink-0 overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#FAF9F6]">
        {version.thumbUrl ? (
          <img
            src={resolveMediaUrl(version.thumbUrl)}
            alt={title}
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full items-center justify-center px-2 text-center text-xs text-[#9CA3AF]">
            Không có ảnh
          </div>
        )}
      </div>

      <div className="min-w-0 flex-1 space-y-1.5">
        <p className="text-base font-bold text-[#111827]">{title}</p>
        <p className="text-sm text-[#4B5563]">
          {specLabel} · Nền {bgLabel.toLowerCase()}
          {!photosPerSheet ? ` · ${quantity} vỉ` : ''}
        </p>
        {photosPerSheet ? (
          <p className="text-sm text-[#4B5563]">
            {quantity} vỉ · {quantity * photosPerSheet} ảnh
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-xs font-semibold sm:text-sm">
          {version.thumbUrl && (
            <button
              type="button"
              onClick={onViewPhoto}
              className="inline-flex items-center gap-1 text-[#0D7A6F] underline underline-offset-4 hover:text-[#0B665C]"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>Xem ảnh</span>
            </button>
          )}
          <span className="text-[#D1D5DB]">|</span>
          <button
            type="button"
            onClick={onViewHistory}
            className="inline-flex items-center gap-1 text-[#0D7A6F] underline underline-offset-4 hover:text-[#0B665C]"
          >
            <History className="h-3.5 w-3.5" />
            <span>Lịch sử phiên bản</span>
          </button>
        </div>

        {extraNote && <p className="text-xs text-[#6B7280] sm:text-sm">{extraNote}</p>}
      </div>
    </div>
  );
}

function ShopAddressCard({ shopInfo }: { shopInfo: ShopPickupInfo }) {
  return (
    <section className="space-y-2.5">
      <h2 className="text-lg font-bold text-[#111827]">Địa chỉ nhận ảnh</h2>
      <div className="studio-card space-y-2.5 p-4 text-sm text-[#374151]">
        <p className="text-base font-bold text-[#111827]">{shopInfo.shopName}</p>
        {shopInfo.address && (
          <p className="flex items-start gap-2.5">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#4B5563]" />
            <span>{shopInfo.address}</span>
          </p>
        )}
        {shopInfo.openHours && (
          <p className="flex items-start gap-2.5">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#4B5563]" />
            <span>{shopInfo.openHours}</span>
          </p>
        )}
        {shopInfo.phone && (
          <p className="flex items-start gap-2.5">
            <Phone className="mt-0.5 h-4 w-4 shrink-0 text-[#4B5563]" />
            <a href={`tel:${shopInfo.phone}`} className="font-medium text-[#0D7A6F] underline underline-offset-4">{shopInfo.phone}</a>
          </p>
        )}
      </div>
    </section>
  );
}
