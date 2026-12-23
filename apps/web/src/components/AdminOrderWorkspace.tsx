import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BACKGROUND_COLOR_LABELS,
  DEFAULT_PHOTO_SPECS,
  ISSUE_TAG_DEFINITIONS,
  buildPhotoPrompt,
  canTransition,
  type IssueTagCode,
  type OrderDetailDTO,
  type OrderStatus,
  type PhotoSpec,
} from '@id-photo/shared';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  CreditCard,
  Crop,
  Download,
  FileImage,
  FileText,
  History,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  MessageSquareText,
  MessageSquareWarning,
  Phone,
  Search,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import {
  ApiError,
  confirmStaffPayment,
  downloadStaffPrintPhoto,
  getStaffOrder,
  getStaffToken,
  patchStaffOrderStatus,
  resolveMediaUrl,
  submitStaffReview,
} from '../lib/api';
import {
  formatDateTime,
  formatFileSize,
  formatMimeShort,
  formatRatio,
  formatShortDate,
  formatSpecShort,
  formatVnd,
} from '../lib/format';
import { CopyButton } from './CopyButton';
import { StatusBadge } from './StatusBadge';
import { PromptBox } from './PromptBox';
import { useToast } from './Toast';
import { useLivePolling } from '../lib/useLivePolling';

interface AdminOrderWorkspaceProps {
  id: string;
  inline?: boolean;
  onNext?: () => void;
  onUpdated?: (order: OrderDetailDTO, advance: boolean) => void;
}

export function AdminOrderWorkspace({ id, inline = false, onNext, onUpdated }: AdminOrderWorkspaceProps) {
  // Reset review inputs only when the operator moves to a different order.
  return <OrderWorkspace key={id} id={id} inline={inline} onNext={onNext} onUpdated={onUpdated} />;
}

function OrderWorkspace({ id, inline, onNext, onUpdated }: AdminOrderWorkspaceProps) {
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [order, setOrder] = useState<OrderDetailDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Version & modal state
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);
  const [showOriginalModal, setShowOriginalModal] = useState(false);
  const [showCancelModal, setShowCancelModal] = useState(false);

  // Review state (T3)
  const [selectedTags, setSelectedTags] = useState<IssueTagCode[]>([]);
  const [comment, setComment] = useState('');
  const [submittingAction, setSubmittingAction] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  const mutationLock = useRef(false);
  const statusRef = useRef<OrderStatus | null>(null);
  const hasToken = Boolean(getStaffToken());
  useEffect(() => {
    if (!hasToken) navigate('/admin/login', { replace: true });
  }, [hasToken, navigate]);

  const fetchOrder = useCallback((signal: AbortSignal) => getStaffOrder(id, signal), [id]);
  const { refresh, invalidate } = useLivePolling({
    key: id,
    enabled: hasToken && Boolean(id),
    paused: submittingAction !== null,
    load: fetchOrder,
    onData: (updated) => {
      if (statusRef.current && statusRef.current !== updated.status) {
        showToast(`Đơn ${updated.orderCode} đã cập nhật trạng thái.`, 'info');
      }
      statusRef.current = updated.status;
      setOrder(updated);
      setError(null);
      setLoading(false);
    },
    onError: (err) => {
      if (err instanceof ApiError && err.status === 401) {
        navigate('/admin/login', { replace: true });
        return;
      }
      setError(err instanceof ApiError ? err.message : 'Không thể tải chi tiết đơn hàng.');
      setLoading(false);
    },
  });

  function applyMutation(updated: OrderDetailDTO, advance: boolean) {
    statusRef.current = updated.status;
    setOrder(updated);
    setError(null);
    onUpdated?.(updated, advance);
  }

  function startMutation(action: string) {
    if (mutationLock.current) return false;
    mutationLock.current = true;
    invalidate();
    setSubmittingAction(action);
    return true;
  }

  function finishMutation() {
    mutationLock.current = false;
    setSubmittingAction(null);
    refresh();
  }

  function onMutationError(err: unknown, fallback: string) {
    if (err instanceof ApiError && err.status === 401) {
      navigate('/admin/login', { replace: true });
      return;
    }
    showToast(err instanceof ApiError ? err.message : fallback, 'error');
  }

  const sortedVersions = useMemo(() => {
    if (!order) return [];
    return [...order.versions].sort((a, b) => a.versionNumber - b.versionNumber);
  }, [order]);

  const latestVersion = sortedVersions[sortedVersions.length - 1] ?? null;

  const activeVersion = useMemo(() => {
    if (!sortedVersions.length) return null;
    if (order?.status === 'PENDING_REVIEW') {
      return sortedVersions.find((v) => v.id === selectedVersionId) || latestVersion;
    }
    return sortedVersions.find((v) => v.id === order?.approvedVersionId) || latestVersion;
  }, [sortedVersions, selectedVersionId, latestVersion, order?.status, order?.approvedVersionId]);

  const resolvedSpec: PhotoSpec = useMemo(() => {
    if (order?.photoSpec) return order.photoSpec;
    return DEFAULT_PHOTO_SPECS.find((s) => s.code === order?.photoSpecCode) || DEFAULT_PHOTO_SPECS[0];
  }, [order]);

  function toggleTag(code: IssueTagCode) {
    // Pin the image when drafting, so a newly uploaded image never inherits a review blindly.
    setSelectedVersionId(activeVersion?.id ?? null);
    setSelectedTags((prev) =>
      prev.includes(code) ? prev.filter((item) => item !== code) : [...prev, code]
    );
  }

  const livePromptPreview = useMemo(() => {
    if (!order || (selectedTags.length === 0 && !comment.trim())) return null;
    return buildPhotoPrompt({
      spec: resolvedSpec,
      backgroundColor: order.backgroundColor,
      issueTags: selectedTags,
      staffComment: comment.trim() || null,
    });
  }, [order, resolvedSpec, selectedTags, comment]);

  async function handleReview(decision: 'APPROVED' | 'NEEDS_REVISION') {
    if (!order || !latestVersion || activeVersion?.id !== latestVersion.id) return;
    if (decision === 'NEEDS_REVISION' && selectedTags.length === 0 && !comment.trim()) {
      showToast('Vui lòng chọn ít nhất 1 lỗi hoặc nhập ghi chú cho khách.', 'error');
      return;
    }
    if (decision === 'APPROVED' && selectedTags.length > 0) {
      showToast('Bỏ chọn các lỗi trước khi duyệt đạt chuẩn.', 'error');
      return;
    }

    if (!startMutation(decision)) return;
    try {
      const updated = await submitStaffReview(order.id || id, {
        photoVersionId: latestVersion.id,
        decision,
        issueTags: decision === 'NEEDS_REVISION' ? selectedTags : [],
        comment: comment.trim() || undefined,
      });
      applyMutation(updated, true);
      setSelectedTags([]);
      setComment('');
      showToast(
        decision === 'APPROVED'
          ? `Đã duyệt ảnh đơn ${updated.orderCode}!`
          : `Đã gửi yêu cầu sửa ảnh cho đơn ${updated.orderCode}.`,
        'success'
      );
    } catch (err) {
      onMutationError(err, 'Không thể lưu kết quả duyệt.');
    } finally {
      finishMutation();
    }
  }

  async function handleConfirmPayment() {
    if (!order || !startMutation('CONFIRM_PAYMENT')) return;
    try {
      const updated = await confirmStaffPayment(order.id || id);
      applyMutation(updated, false);
      showToast('Đã xác nhận thanh toán! Đã mở tải ảnh gốc để in.', 'success');
    } catch (err) {
      onMutationError(err, 'Không thể xác nhận thanh toán.');
    } finally {
      finishMutation();
    }
  }

  async function handlePatchStatus(nextStatus: OrderStatus, successMessage: string) {
    if (!order || !canTransition(order.status, nextStatus) || !startMutation(nextStatus)) return;
    try {
      const updated = await patchStaffOrderStatus(order.id || id, nextStatus);
      applyMutation(updated, updated.status === 'COMPLETED' || updated.status === 'CANCELLED');
      setShowCancelModal(false);
      showToast(successMessage, 'success');
    } catch (err) {
      onMutationError(err, 'Không thể cập nhật trạng thái đơn.');
    } finally {
      finishMutation();
    }
  }

  async function handleDownloadPrint() {
    if (!order || !canDownloadPrint || !order.approvedVersionId || downloading) return;
    setDownloading(true);
    try {
      const { blob, filename } = await downloadStaffPrintPhoto(
        order.id || id,
        order.approvedVersionId || undefined
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast(`Đang tải ${filename}`, 'success');
    } catch (err) {
      onMutationError(err, 'Chưa thể tải ảnh gốc để in.');
    } finally {
      setDownloading(false);
    }
  }

  const isReviewMode = order?.status === 'PENDING_REVIEW';
  const isPaymentMode =
    order?.status === 'PAYMENT_REPORTED' || order?.status === 'AWAITING_PAYMENT';
  const isReservedMode = order?.status === 'RESERVED_AT_SHOP';
  const isPrintMode = order?.status === 'PRINTING' || order?.status === 'READY_FOR_PICKUP';

  const canDownloadPrint = order?.canDownloadPrint === true;

  const canCancelOrder = Boolean(order && canTransition(order.status, 'CANCELLED'));

  const paymentReportedEvent = useMemo(() => {
    if (!order) return null;
    return [...order.events]
      .reverse()
      .find((ev) => ev.eventType === 'PAYMENT_REPORTED');
  }, [order]);

  const pageTitle = isReviewMode
    ? 'Duyệt ảnh'
    : isPaymentMode
      ? 'Xác nhận thanh toán'
      : isReservedMode
        ? 'Đơn giữ tại tiệm'
        : isPrintMode
          ? 'In & giao ảnh'
          : 'Chi tiết đơn hàng';

  const customerNote = order?.customerNote?.trim();
  const viewingOlderVersion = Boolean(isReviewMode && activeVersion && latestVersion && activeVersion.id !== latestVersion.id);
  const actionBarClass = inline
    ? 'sticky bottom-0 z-10 rounded-xl border border-[#E5E7EB] bg-white/95 p-2.5 shadow-sm backdrop-blur-sm'
    : 'fixed inset-x-0 bottom-0 z-30 border-t border-[#E5E7EB] bg-white/95 backdrop-blur-sm safe-bottom';
  const actionRowClass = inline ? '' : 'mx-auto max-w-6xl px-4 pt-3 sm:px-6';

  return (
    <section aria-label="Chi tiết đơn hàng" className={`min-w-0 ${inline ? 'space-y-4' : 'space-y-4 pb-32'}`}>
      <div className="space-y-4">

        {/* Loading */}
        {loading && !order && (
          <div className="studio-card flex flex-col items-center justify-center gap-2 py-16">
            <Loader2 className="h-7 w-7 animate-spin text-[#0D7A6F]" />
            <p className="text-sm text-[#6B7280]">Đang tải chi tiết đơn...</p>
          </div>
        )}

        {/* Error */}
        {!loading && error && !order && (
          <div className="studio-card space-y-3 p-6 text-center">
            <AlertCircle className="mx-auto h-8 w-8 text-rose-500" />
            <p className="text-base font-bold text-[#111827]">{error}</p>
            <button
              type="button"
              onClick={() => { setError(null); setLoading(true); refresh(); }}
              className="rounded-xl bg-[#0D7A6F] px-4 py-2 text-sm font-bold text-white"
            >
              Thử lại
            </button>
          </div>
        )}

        {order && error && (
          <p role="status" className="rounded-xl border border-[#F59E0B]/50 bg-[#FFF7E6] px-3 py-2 text-xs text-[#92400E]">
            Chưa thể đồng bộ chi tiết. Đang hiển thị thông tin gần nhất.{' '}
            <button type="button" className="font-bold underline" onClick={refresh}>Thử lại</button>
          </p>
        )}

        {order && (
          <>
            {/* Order header */}
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="text-2xl font-extrabold tracking-tight text-[#111827] sm:text-3xl">
                  {pageTitle}
                </h1>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-[#4B5563]">
                  <span className="font-bold text-[#111827]">{order.orderCode}</span>
                  <CopyButton value={order.orderCode} variant="icon" ariaLabel="Sao chép mã đơn" />
                  <span className="text-[#D1D5DB]">•</span>
                  <span className="inline-flex items-center gap-1 font-medium text-[#374151]">
                    <Phone className="h-3.5 w-3.5 text-[#6B7280]" />
                    {order.customerPhone || order.customerPhoneMasked}
                  </span>
                  {order.customerName && (
                    <>
                      <span className="text-[#D1D5DB]">•</span>
                      <span>{order.customerName}</span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={order.status} />
                {onNext && (
                  <button type="button" onClick={onNext} disabled={submittingAction !== null}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#0D7A6F]/35 px-2.5 py-1.5 text-xs font-bold text-[#0D7A6F] hover:bg-[#EBF7F4] disabled:opacity-45">
                    Đơn tiếp <ChevronRight className="h-4 w-4" />
                  </button>
                )}
                {canCancelOrder && (
                  <button
                    type="button"
                    disabled={submittingAction !== null}
                    onClick={() => setShowCancelModal(true)}
                    className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Hủy đơn</span>
                  </button>
                )}
              </div>
            </div>

            {customerNote && (
              <aside aria-label="Ghi chú của khách" className="flex items-start gap-2.5 rounded-xl border border-[#F59E0B]/40 bg-[#FFF7E6] px-3.5 py-2.5 text-sm text-[#78350F]">
                <MessageSquareText aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" />
                <p className="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]">
                  <strong>Ghi chú của khách:</strong> {customerNote}
                </p>
              </aside>
            )}

            {/* ================= T3: REVIEW MODE ================= */}
            {isReviewMode && activeVersion && (
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
                {/* Left column: Photo + Specs + Version switcher */}
                <div className="space-y-4 lg:col-span-5">
                  <div className="studio-card p-4">
                    <div className="grid grid-cols-12 gap-4">
                      {/* Portrait thumbnail */}
                      <div className="relative col-span-6 overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] aspect-[3/4]">
                        {activeVersion.thumbUrl ? (
                          <img
                            src={resolveMediaUrl(activeVersion.thumbUrl)}
                            alt={`Phiên bản v${activeVersion.versionNumber}`}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center text-xs text-[#9CA3AF]">
                            Chưa có ảnh
                          </div>
                        )}
                        <span className="absolute top-2 left-2 rounded-lg bg-white/90 px-2 py-0.5 text-xs font-bold text-[#111827] shadow-xs">
                          v{activeVersion.versionNumber}
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowOriginalModal(true)}
                          aria-label="Phóng to ảnh gốc"
                          className="absolute right-2 bottom-2 flex h-9 w-9 items-center justify-center rounded-xl bg-white/90 text-[#111827] shadow-sm transition hover:bg-white"
                        >
                          <Maximize2 className="h-4 w-4" />
                        </button>
                      </div>

                      {/* Technical specs */}
                      <div className="col-span-6 flex flex-col justify-between space-y-3">
                        <div>
                          <p className="text-2xl font-extrabold text-[#111827]">
                            {formatSpecShort(order.photoSpecCode, order.photoSpecLabel)}
                          </p>
                          <p className="mt-0.5 text-sm text-[#4B5563]">
                            Nền {BACKGROUND_COLOR_LABELS[order.backgroundColor].toLowerCase()} ·{' '}
                            {order.quantity} vỉ
                          </p>
                          <p className="mt-1 text-sm font-bold text-[#0D7A6F]">
                            {formatVnd(order.totalPrice)}
                          </p>
                        </div>

                        <div className="space-y-1.5 border-t border-[#E5E7EB] pt-2.5 text-xs text-[#374151] sm:text-sm">
                          <p className="flex items-center gap-2">
                            <ImageIcon className="h-4 w-4 shrink-0 text-[#6B7280]" />
                            <span>
                              {activeVersion.width} × {activeVersion.height} px
                            </span>
                          </p>
                          <p className="flex items-center gap-2">
                            <Crop className="h-4 w-4 shrink-0 text-[#6B7280]" />
                            <span>Tỉ lệ {formatRatio(activeVersion.width, activeVersion.height)}</span>
                          </p>
                          <p className="flex items-center gap-2">
                            <FileImage className="h-4 w-4 shrink-0 text-[#6B7280]" />
                            <span>
                              {formatFileSize(activeVersion.fileSize)} ·{' '}
                              {formatMimeShort(activeVersion.mimeType)}
                            </span>
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => setShowOriginalModal(true)}
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#0D7A6F] bg-white px-3 py-2 text-xs font-bold text-[#0D7A6F] transition hover:bg-[#EBF7F4] sm:text-sm"
                        >
                          <Search className="h-4 w-4" />
                          <span>Xem ảnh gốc</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Version switcher */}
                  <div className="studio-card flex flex-wrap items-center gap-2 px-4 py-3">
                    <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#111827]">
                      <History className="h-4 w-4 text-[#4B5563]" />
                      <span>Phiên bản</span>
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {sortedVersions.map((ver) => {
                        const isLatest = ver.id === latestVersion?.id;
                        const active = ver.id === activeVersion.id;
                        return (
                          <button
                            key={ver.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setSelectedVersionId(ver.id)}
                            className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                              active
                                ? 'border-[#0D7A6F]/30 bg-[#EBF7F4] text-[#0D7A6F]'
                                : 'border-[#D1D5DB] bg-white text-[#4B5563] hover:bg-[#FAF9F6]'
                            }`}
                          >
                            v{ver.versionNumber}
                            {isLatest ? ' · Mới nhất' : ''}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <ReviewHistory
                    reviews={order.reviews}
                    versions={sortedVersions}
                    activeVersionId={activeVersion.id}
                    onSelectVersion={(versionId) => setSelectedVersionId(versionId)}
                  />

                  {/* Client 0ms warnings if any */}
                  {activeVersion.clientWarnings.length > 0 && (
                    <div className="space-y-1.5 rounded-2xl border border-[#F59E0B]/50 bg-[#FFF7E6] p-3.5 text-xs text-[#92400E]">
                      <p className="font-bold">Cảnh báo tự động lúc khách tải ảnh:</p>
                      {activeVersion.clientWarnings.map((w) => (
                        <p key={w.code} className="flex items-start gap-1.5">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#D97706]" />
                          <span>{w.message}</span>
                        </p>
                      ))}
                    </div>
                  )}

                  {viewingOlderVersion && (
                    <div role="status" className="rounded-xl border border-[#F59E0B]/50 bg-[#FFF7E6] px-3.5 py-2.5 text-xs text-[#92400E]">
                      Đang xem bản cũ <strong>v{activeVersion.versionNumber}</strong>. Hãy kiểm tra ảnh mới nhất trước khi gửi quyết định. Lỗi đã chọn và ghi chú vẫn được giữ.
                      <button type="button" onClick={() => setSelectedVersionId(latestVersion?.id ?? null)}
                        className="mt-1 block font-bold underline underline-offset-2">
                        Xem bản mới nhất v{latestVersion?.versionNumber}
                      </button>
                    </div>
                  )}
                </div>

                {/* Right column: 8 issue tags + comment + live prompt */}
                <div className="space-y-4 lg:col-span-7">
                  <section className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h2 className="text-lg font-bold text-[#111827]">Chọn lỗi cần sửa</h2>
                      <span className="text-xs text-[#6B7280]">Có thể chọn nhiều lỗi</span>
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {ISSUE_TAG_DEFINITIONS.map((tag) => {
                        const checked = selectedTags.includes(tag.code);
                        return (
                          <label
                            key={tag.code}
                            className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 text-sm transition select-none ${
                              checked
                                ? 'border-[#0D7A6F]/50 bg-[#EBF7F4] font-semibold text-[#111827]'
                                : 'border-[#D1D5DB] bg-white text-[#374151] hover:border-[#0D7A6F]/40'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleTag(tag.code)}
                              className="h-4.5 w-4.5 shrink-0 rounded border-[#9CA3AF] accent-[#0D7A6F]"
                            />
                            <span className="leading-snug">{tag.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  </section>

                  <section className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label htmlFor="staff-comment" className="text-base font-bold text-[#111827]">
                        Ghi chú cho khách
                      </label>
                      <span className="text-xs text-[#6B7280]">Không bắt buộc</span>
                    </div>
                    <textarea
                      id="staff-comment"
                      rows={3}
                      value={comment}
                      onChange={(e) => {
                        setSelectedVersionId(activeVersion.id);
                        setComment(e.target.value);
                      }}
                      placeholder="VD: Làm đều nền trắng, giữ nguyên khuôn mặt nhé."
                      className="studio-input resize-none"
                    />
                  </section>

                  {livePromptPreview && (
                    <PromptBox
                      title="Xem trước phản hồi gửi khách"
                      targetAspectRatio={livePromptPreview.targetAspectRatio}
                      prompt={livePromptPreview.prompt}
                    />
                  )}
                </div>
              </div>
            )}

            {/* ================= T4 & FULFILLMENT MODES ================= */}
            {!isReviewMode && (
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
                {/* Left / Main status column */}
                <div className="space-y-4 lg:col-span-6">
                  {order.status === 'PAYMENT_REPORTED' && (
                    <div className="flex items-start gap-3 rounded-2xl border border-[#F59E0B]/50 bg-[#FFF7E6] px-4 py-3.5">
                      <Clock className="mt-0.5 h-5 w-5 shrink-0 text-[#B45309]" />
                      <div>
                        <p className="text-base font-bold text-[#92400E]">
                          Khách đã báo chuyển khoản
                        </p>
                        <p className="mt-0.5 text-sm text-[#78350F]">
                          Kiểm tra giao dịch trước khi xác nhận.
                        </p>
                      </div>
                    </div>
                  )}

                  {order.status === 'AWAITING_PAYMENT' && (
                    <div className="flex items-start gap-3 rounded-2xl border border-[#F59E0B]/50 bg-[#FFF7E6] px-4 py-3.5">
                      <Clock className="mt-0.5 h-5 w-5 shrink-0 text-[#B45309]" />
                      <div>
                        <p className="text-base font-bold text-[#92400E]">
                          Chờ khách chuyển khoản
                        </p>
                        <p className="mt-0.5 text-sm text-[#78350F]">
                          Nếu đã nhận đủ tiền trong tài khoản ngân hàng, bạn vẫn có thể xác nhận
                          trực tiếp bên dưới.
                        </p>
                      </div>
                    </div>
                  )}

                  {order.status === 'RESERVED_AT_SHOP' && (
                    <div className="flex items-start gap-3 rounded-2xl border border-violet-200 bg-violet-50 px-4 py-3.5 text-violet-900">
                      <Store className="mt-0.5 h-5 w-5 shrink-0 text-violet-700" />
                      <div>
                        <p className="text-base font-bold">Khách chọn đến tiệm in &amp; thanh toán</p>
                        <p className="mt-0.5 text-sm">
                          Giữ file đến <strong>{formatShortDate(order.expiresAt)}</strong>. Chỉ mở
                          tải ảnh để in khi khách đã đến quầy.
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Payment & amount card */}
                  <div className="studio-card space-y-4 p-5">
                    <div className="text-center">
                      <p className="text-sm font-semibold text-[#4B5563]">
                        {order.paymentConfirmedAt
                          ? 'Số tiền đã xác nhận'
                          : 'Số tiền cần nhận'}
                      </p>
                      <p className="mt-1 text-3xl font-extrabold tracking-tight text-[#111827]">
                        {formatVnd(order.totalPrice)}
                      </p>
                    </div>

                    <div className="space-y-2.5 border-t border-[#E5E7EB] pt-4 text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2 text-[#4B5563]">
                          <FileText className="h-4 w-4 text-[#6B7280]" />
                          <span>Nội dung CK</span>
                        </span>
                        <span className="inline-flex items-center gap-1 font-bold text-[#111827]">
                          <span>{order.orderCode}</span>
                          <CopyButton
                            value={order.orderCode}
                            variant="icon"
                            ariaLabel="Sao chép nội dung CK"
                          />
                        </span>
                      </div>

                      {paymentReportedEvent && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-2 text-[#4B5563]">
                            <Clock className="h-4 w-4 text-[#6B7280]" />
                            <span>Khách báo lúc</span>
                          </span>
                          <span className="font-semibold text-[#111827]">
                            {formatDateTime(paymentReportedEvent.createdAt)}
                          </span>
                        </div>
                      )}

                      {order.paymentConfirmedAt && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-2 text-[#4B5563]">
                            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                            <span>Đã xác nhận tiền</span>
                          </span>
                          <span className="font-semibold text-emerald-700">
                            {formatDateTime(order.paymentConfirmedAt)}
                          </span>
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2 text-[#4B5563]">
                          <CreditCard className="h-4 w-4 text-[#6B7280]" />
                          <span>Phương thức</span>
                        </span>
                        <span className="font-semibold text-[#111827]">
                          {order.deliveryMode === 'PREPAY_PRINT_NOW'
                            ? 'Chuyển khoản trước'
                            : order.deliveryMode === 'PAY_AT_SHOP'
                              ? 'Thanh toán tại tiệm'
                              : 'Chưa chọn'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* 4-step print progress stepper (T4) */}
                  {(isPaymentMode || isPrintMode || order.status === 'COMPLETED') && (
                    <div className="studio-card px-4 py-4">
                      <PrintStepper status={order.status} />
                    </div>
                  )}
                </div>

                {/* Right column: Approved photo + Print Download gate */}
                <div className="space-y-4 lg:col-span-6">
                  {activeVersion && (
                    <section className="space-y-2.5">
                      <h2 className="text-lg font-bold text-[#111827]">
                        {order.approvedVersionId ? 'Ảnh in đã duyệt' : 'Ảnh khách đã gửi'}
                      </h2>

                      <div className="studio-card flex items-start gap-4 p-4">
                        <div className="h-32 w-24 shrink-0 overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#FAF9F6]">
                          {activeVersion.thumbUrl ? (
                            <img
                              src={resolveMediaUrl(activeVersion.thumbUrl)}
                              alt={`v${activeVersion.versionNumber}`}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full items-center justify-center px-2 text-center text-xs text-[#9CA3AF]">
                              Đã dọn ảnh
                            </div>
                          )}
                        </div>

                        <div className="min-w-0 flex-1 space-y-1.5">
                          <p className="text-base font-bold text-[#111827]">
                            Phiên bản v{activeVersion.versionNumber}
                          </p>
                          {order.approvedVersionId === activeVersion.id && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#E6F7F1] px-2.5 py-0.5 text-xs font-bold text-[#0D7A6F]">
                              <Check className="h-3.5 w-3.5" />
                              <span>Đã duyệt</span>
                            </span>
                          )}
                          <p className="text-sm text-[#4B5563]">
                            {formatSpecShort(order.photoSpecCode, order.photoSpecLabel)} · Nền{' '}
                            {BACKGROUND_COLOR_LABELS[order.backgroundColor].toLowerCase()} ·{' '}
                            {order.quantity} vỉ
                          </p>
                          <p className="text-xs text-[#6B7280] sm:text-sm">
                            {activeVersion.width} × {activeVersion.height} px ·{' '}
                            {formatMimeShort(activeVersion.mimeType)}
                          </p>
                          {activeVersion.thumbUrl && (
                            <button
                              type="button"
                              onClick={() => setShowOriginalModal(true)}
                              className="inline-flex items-center gap-1 pt-0.5 text-sm font-bold text-[#0D7A6F] underline underline-offset-4 hover:text-[#0B665C]"
                            >
                              <Search className="h-4 w-4" />
                              <span>Xem ảnh</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </section>
                  )}

                  {/* Print download gate */}
                  {order.approvedVersionId &&
                    order.status !== 'CANCELLED' &&
                    order.status !== 'EXPIRED' && (
                      <div className="space-y-1.5 text-center">
                        <button
                          type="button"
                          disabled={!canDownloadPrint || downloading}
                          onClick={() => void handleDownloadPrint()}
                          className={`inline-flex w-full items-center justify-center gap-2 rounded-2xl border px-4 py-3.5 text-sm font-bold transition ${
                            canDownloadPrint
                              ? 'border-[#0D7A6F] bg-[#EBF7F4] text-[#0D7A6F] hover:bg-[#0D7A6F] hover:text-white'
                              : 'cursor-not-allowed border-[#E5E7EB] bg-[#F3F4F6] text-[#9CA3AF]'
                          }`}
                        >
                          {downloading ? (
                            <Loader2 className="h-4.5 w-4.5 animate-spin" />
                          ) : (
                            <Download className="h-4.5 w-4.5" />
                          )}
                          <span>Tải ảnh gốc để in</span>
                        </button>
                        {!canDownloadPrint && (
                          <p className="text-xs text-[#6B7280]">
                            {isReservedMode
                              ? 'Mở tải ảnh sau khi khách đến tiệm (chuyển sang Đang in).'
                              : 'Mở tải ảnh sau khi xác nhận tiền.'}
                          </p>
                        )}
                      </div>
                    )}
                </div>
              </div>
            )}

            {!isReviewMode && <ReviewHistory reviews={order.reviews} versions={sortedVersions} />}
          </>
        )}
      </div>

      {/* ================= STICKY ACTION BAR ================= */}
      {order && isReviewMode && (
        <div className={actionBarClass}>
          <div className={`${actionRowClass} grid grid-cols-2 gap-2`}>
            <button
              type="button"
              disabled={
                submittingAction !== null || viewingOlderVersion || !latestVersion ||
                (selectedTags.length === 0 && comment.trim().length === 0)
              }
              onClick={() => void handleReview('NEEDS_REVISION')}
              className="inline-flex items-center justify-center gap-2 rounded-2xl border-2 border-[#D97706] bg-white px-4 py-3.5 text-sm font-bold text-[#92400E] transition hover:bg-[#FFF7E6] disabled:cursor-not-allowed disabled:opacity-45 sm:text-base"
            >
              {submittingAction === 'NEEDS_REVISION' ? (
                <Loader2 className="h-4.5 w-4.5 animate-spin" />
              ) : (
                <MessageSquareWarning className="h-4.5 w-4.5" />
              )}
              <span>Yêu cầu sửa</span>
            </button>

            <button
              type="button"
              disabled={submittingAction !== null || viewingOlderVersion || !latestVersion || selectedTags.length > 0}
              onClick={() => void handleReview('APPROVED')}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#0D7A6F] px-4 py-3.5 text-sm font-bold text-white transition hover:bg-[#0B665C] disabled:cursor-not-allowed disabled:bg-[#0D7A6F]/45 sm:text-base"
            >
              {submittingAction === 'APPROVED' ? (
                <Loader2 className="h-4.5 w-4.5 animate-spin" />
              ) : (
                <Check className="h-4.5 w-4.5" />
              )}
              <span>Duyệt đạt chuẩn</span>
            </button>
          </div>
        </div>
      )}

      {order && isPaymentMode && (
        <div className={actionBarClass}>
          <div className={actionRowClass}>
            <button
              type="button"
              disabled={submittingAction !== null}
              onClick={() => void handleConfirmPayment()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#0D7A6F] px-5 py-3.5 text-base font-bold text-white shadow-sm transition hover:bg-[#0B665C] disabled:opacity-60"
            >
              {submittingAction === 'CONFIRM_PAYMENT' ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-5 w-5" />
              )}
              <span>Đã nhận tiền → Đang in</span>
            </button>
          </div>
        </div>
      )}

      {order && isReservedMode && (
        <div className={actionBarClass}>
          <div className={`${actionRowClass} grid gap-2.5 sm:grid-cols-2`}>
            <button
              type="button"
              disabled={submittingAction !== null}
              onClick={() =>
                void handlePatchStatus('PRINTING', 'Đã ghi nhận khách đến tiệm và mở tải ảnh in!')
              }
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#0D7A6F] px-5 py-3.5 text-sm font-bold text-white transition hover:bg-[#0B665C] disabled:opacity-60 sm:text-base"
            >
              {submittingAction === 'PRINTING' ? (
                <Loader2 className="h-4.5 w-4.5 animate-spin" />
              ) : (
                <Store className="h-4.5 w-4.5" />
              )}
              <span>Khách đến tiệm → Đang in</span>
            </button>

            <button
              type="button"
              disabled={submittingAction !== null}
              onClick={() =>
                void handlePatchStatus('COMPLETED', 'Đã hoàn tất giao ảnh & thu tiền tại quầy!')
              }
              className="inline-flex items-center justify-center gap-2 rounded-2xl border border-[#0D7A6F] bg-white px-5 py-3.5 text-sm font-bold text-[#0D7A6F] transition hover:bg-[#EBF7F4] disabled:opacity-60 sm:text-base"
            >
              {submittingAction === 'COMPLETED' ? (
                <Loader2 className="h-4.5 w-4.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4.5 w-4.5" />
              )}
              <span>Hoàn tất tại quầy</span>
            </button>
          </div>
        </div>
      )}

      {order && order.status === 'PRINTING' && (
        <div className={actionBarClass}>
          <div className={`${actionRowClass} grid grid-cols-2 gap-2`}>
            <button
              type="button"
              disabled={submittingAction !== null}
              onClick={() =>
                void handlePatchStatus('READY_FOR_PICKUP', 'Đã cập nhật: In xong (Chờ lấy)!')
              }
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#0D7A6F] px-4 py-3.5 text-sm font-bold text-white transition hover:bg-[#0B665C] disabled:opacity-60 sm:text-base"
            >
              {submittingAction === 'READY_FOR_PICKUP' ? (
                <Loader2 className="h-4.5 w-4.5 animate-spin" />
              ) : (
                <Check className="h-4.5 w-4.5" />
              )}
              <span>In xong (Chờ lấy)</span>
            </button>

            <button
              type="button"
              disabled={submittingAction !== null}
              onClick={() => void handlePatchStatus('COMPLETED', 'Đã hoàn tất đơn hàng!')}
              className="inline-flex items-center justify-center gap-2 rounded-2xl border border-[#0D7A6F] bg-white px-4 py-3.5 text-sm font-bold text-[#0D7A6F] transition hover:bg-[#EBF7F4] disabled:opacity-60 sm:text-base"
            >
              {submittingAction === 'COMPLETED' ? (
                <Loader2 className="h-4.5 w-4.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4.5 w-4.5" />
              )}
              <span>Hoàn tất</span>
            </button>
          </div>
        </div>
      )}

      {order && order.status === 'READY_FOR_PICKUP' && (
        <div className={actionBarClass}>
          <div className={actionRowClass}>
            <button
              type="button"
              disabled={submittingAction !== null}
              onClick={() => void handlePatchStatus('COMPLETED', 'Đã hoàn tất giao ảnh!')}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#0D7A6F] px-5 py-3.5 text-base font-bold text-white shadow-sm transition hover:bg-[#0B665C] disabled:opacity-60"
            >
              {submittingAction === 'COMPLETED' ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-5 w-5" />
              )}
              <span>Hoàn tất (Đã giao ảnh)</span>
            </button>
          </div>
        </div>
      )}

      {/* ================= ORIGINAL PHOTO FULLSCREEN MODAL (ON-DEMAND LOAD ONLY) ================= */}
      {showOriginalModal && activeVersion && (
        <WorkspaceDialog label="Xem ảnh gốc" onClose={() => setShowOriginalModal(false)}
          className="max-h-[92dvh] w-[calc(100%-2rem)] max-w-3xl overflow-hidden rounded-2xl bg-white shadow-2xl backdrop:bg-black/85">
          <div className="flex max-h-[92dvh] flex-col">
            <div className="flex items-center justify-between border-b border-[#E5E7EB] px-4 py-3">
              <div>
                <p className="text-sm font-bold text-[#111827]">
                  Ảnh gốc · Phiên bản v{activeVersion.versionNumber}
                </p>
                <p className="text-xs text-[#6B7280]">
                  {activeVersion.width} × {activeVersion.height} px ·{' '}
                  {formatFileSize(activeVersion.fileSize)} ·{' '}
                  {formatMimeShort(activeVersion.mimeType)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowOriginalModal(false)}
                aria-label="Đóng"
                className="rounded-lg p-1.5 text-[#4B5563] hover:bg-[#F3F4F6]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex flex-1 items-center justify-center overflow-auto bg-[#111827]/10 p-4">
              {activeVersion.originalUrl || activeVersion.thumbUrl ? (
                <img
                  src={resolveMediaUrl(activeVersion.originalUrl || activeVersion.thumbUrl)}
                  alt={`Ảnh gốc v${activeVersion.versionNumber}`}
                  referrerPolicy="no-referrer"
                  className="max-h-[78dvh] rounded-lg object-contain"
                />
              ) : (
                <p className="py-12 text-sm text-[#6B7280]">Ảnh gốc không còn trên hệ thống.</p>
              )}
            </div>
          </div>
        </WorkspaceDialog>
      )}

      {/* ================= CANCEL CONFIRMATION MODAL ================= */}
      {showCancelModal && order && canCancelOrder && (
        <WorkspaceDialog label="Xác nhận hủy đơn" onClose={() => { if (!submittingAction) setShowCancelModal(false); }}
          className="w-[calc(100%-2rem)] max-w-md rounded-2xl bg-white shadow-xl backdrop:bg-black/50">
          <div className="space-y-4 p-5">
            <h2 className="text-lg font-extrabold text-[#111827]">
              Hủy đơn {order.orderCode}?
            </h2>
            <p className="text-sm text-[#4B5563]">
              Thao tác này không thể hoàn tác.
              {order.status === 'PAYMENT_REPORTED'
                ? ' Khách đã báo chuyển khoản — vui lòng kiểm tra sao kê và xử lý hoàn tiền ngoài hệ thống (nếu cần) trước khi hủy.'
                : ''}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCancelModal(false)}
                className="rounded-xl border border-[#D1D5DB] bg-white px-4 py-2 text-sm font-semibold text-[#374151] hover:bg-[#FAF9F6]"
              >
                Đóng
              </button>
              <button
                type="button"
                disabled={submittingAction === 'CANCELLED'}
                onClick={() => void handlePatchStatus('CANCELLED', `Đã hủy đơn ${order.orderCode}.`)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-sm font-bold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {submittingAction === 'CANCELLED' && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Xác nhận hủy đơn</span>
              </button>
            </div>
          </div>
        </WorkspaceDialog>
      )}
    </section>
  );
}

interface ReviewHistoryProps {
  reviews: OrderDetailDTO['reviews'];
  versions: OrderDetailDTO['versions'];
  activeVersionId?: string;
  onSelectVersion?: (versionId: string) => void;
}

function ReviewHistory({ reviews, versions, activeVersionId, onSelectVersion }: ReviewHistoryProps) {
  const headingId = useId();
  if (!reviews.length) return null;

  const versionNumbers = new Map(versions.map((version) => [version.id, version.versionNumber]));
  const newestFirst = [...reviews].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  return (
    <section aria-labelledby={headingId} className="studio-card space-y-2.5 p-4">
      <h2 id={headingId} className="text-sm font-bold text-[#111827]">Lịch sử duyệt ảnh</h2>
      <ol className="space-y-2">
        {newestFirst.map((review) => {
          const versionNumber = versionNumbers.get(review.photoVersionId);
          const isActive = review.photoVersionId === activeVersionId;
          const approved = review.decision === 'APPROVED';
          return (
            <li key={review.id} className="space-y-2 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] px-3.5 py-2.5 text-xs sm:text-sm">
              <div className="flex flex-wrap items-center gap-2">
                {versionNumber !== undefined && (onSelectVersion ? (
                  <button
                    type="button"
                    aria-label={`Xem phiên bản v${versionNumber}`}
                    aria-pressed={isActive}
                    onClick={() => onSelectVersion(review.photoVersionId)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                      isActive
                        ? 'border-[#0D7A6F]/30 bg-[#EBF7F4] text-[#0D7A6F]'
                        : 'border-[#D1D5DB] bg-white text-[#4B5563] hover:border-[#0D7A6F]/40'
                    }`}
                  >
                    v{versionNumber}
                  </button>
                ) : (
                  <span className="rounded-lg border border-[#D1D5DB] bg-white px-2.5 py-1 text-xs font-bold text-[#4B5563]">
                    v{versionNumber}
                  </span>
                ))}
                <span className={`font-bold ${approved ? 'text-[#0D7A6F]' : 'text-[#92400E]'}`}>
                  {approved ? '✓ Duyệt đạt chuẩn' : '! Yêu cầu sửa'}
                </span>
              </div>
              <p className="text-xs text-[#6B7280]">
                {review.staffDisplayName ? `${review.staffDisplayName} · ` : ''}
                <time dateTime={review.createdAt}>{formatDateTime(review.createdAt)}</time>
              </p>
              {review.issueTags.length > 0 && (
                <ul aria-label="Lỗi đã chọn" className="flex flex-wrap gap-1.5">
                  {review.issueTags.map((code) => (
                    <li key={code} className="rounded-full bg-[#FFF7E6] px-2 py-0.5 text-xs font-semibold text-[#92400E]">
                      {ISSUE_TAG_DEFINITIONS.find((tag) => tag.code === code)?.label ?? code}
                    </li>
                  ))}
                </ul>
              )}
              {review.comment && (
                <p className="whitespace-pre-wrap text-[#374151] [overflow-wrap:anywhere]">
                  <strong>Ghi chú cho khách:</strong> {review.comment}
                </p>
              )}
              {review.generatedPrompt && (
                <details className="rounded-lg border border-[#0D7A6F]/20 bg-[#EBF7F4] p-2.5">
                  <summary className="cursor-pointer font-bold text-[#0D7A6F]">Hướng dẫn đã gửi khách</summary>
                  <p className="mt-2 whitespace-pre-wrap text-[#1F2937] [overflow-wrap:anywhere]">{review.generatedPrompt}</p>
                  <CopyButton value={review.generatedPrompt} label="Sao chép hướng dẫn" variant="subtle" className="mt-2" />
                </details>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function WorkspaceDialog({ label, onClose, className, children }: { label: string; onClose: () => void; className: string; children: ReactNode }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => { dialog?.close(); };
  }, []);
  return <dialog ref={dialogRef} aria-label={label} aria-modal="true" className={`m-auto ${className}`} onCancel={(event) => {
    event.preventDefault();
    onClose();
  }} onClick={(event) => {
    if (event.target !== event.currentTarget) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onClose();
  }}>{children}</dialog>;
}

function PrintStepper({ status }: { status: OrderStatus }) {
  const steps = ['Xác nhận tiền', 'Đang in', 'Chờ lấy', 'Hoàn tất'];
  const activeIdx =
    status === 'AWAITING_PAYMENT' || status === 'PAYMENT_REPORTED'
      ? 0
      : status === 'PRINTING'
        ? 1
        : status === 'READY_FOR_PICKUP'
          ? 2
          : status === 'COMPLETED'
            ? 4
            : 0;

  return (
    <div className="grid grid-cols-4 items-start" aria-label="Tiến độ thanh toán và in">
      {steps.map((label, idx) => {
        const done = idx < activeIdx;
        const active = idx === activeIdx;
        const isLast = idx === steps.length - 1;

        return (
          <div key={label} className="relative flex flex-col items-center text-center">
            {!isLast && (
              <div
                className={`absolute top-2.5 left-[calc(50%+10px)] right-[calc(-50%+10px)] h-0.5 ${
                  done ? 'bg-[#0D7A6F]' : 'bg-[#D1D5DB]'
                }`}
              />
            )}
            <div
              className={`relative z-10 flex h-5 w-5 items-center justify-center rounded-full border-2 ${
                done
                  ? 'border-[#0D7A6F] bg-[#0D7A6F] text-white'
                  : active
                    ? 'border-[#B45309] bg-white'
                    : 'border-[#9CA3AF] bg-white'
              }`}
            >
              {done ? (
                <Check className="h-3 w-3 stroke-[3]" />
              ) : active ? (
                <span className="h-2.5 w-2.5 rounded-full bg-[#B45309]" />
              ) : null}
            </div>
            <span
              className={`mt-2 text-xs leading-tight ${
                active
                  ? 'font-bold text-[#92400E]'
                  : done
                    ? 'font-semibold text-[#0D7A6F]'
                    : 'text-[#6B7280]'
              }`}
            >
              {label}
            </span>
          </div>
        );
      })}
    </div>
  );
}
