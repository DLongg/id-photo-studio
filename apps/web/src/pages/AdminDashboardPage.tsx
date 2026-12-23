import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  BACKGROUND_COLOR_LABELS,
  STAFF_STATUS_TABS,
  type OrderDetailDTO,
  type OrderStatus,
  type OrderSummaryDTO,
  type StaffOrdersListDTO,
  type StaffTabKey,
} from '@id-photo/shared';
import { AlertCircle, Check, ChevronLeft, ChevronRight, ClipboardList, ImageOff, Loader2, MessageSquareText, Phone, RefreshCw, Search, X } from 'lucide-react';
import { ApiError, confirmStaffPayment, getStaffOrders, getStaffToken, patchStaffOrderStatus, resolveMediaUrl } from '../lib/api';
import { formatRelativeTime, formatSpecShort, formatVnd } from '../lib/format';
import { useLivePolling } from '../lib/useLivePolling';
import { AdminOrderWorkspace } from '../components/AdminOrderWorkspace';
import { StaffLayout } from '../components/StaffLayout';
import { StatusBadge } from '../components/StatusBadge';
import { useToast } from '../components/Toast';

const PAGE_SIZE = 20;
const DESKTOP_QUERY = '(min-width: 1024px)';

type Sort = 'oldest' | 'newest';
type QuickAction = { label: string; next: OrderStatus; success: string; confirmPayment?: boolean };
const QUICK_ACTIONS: Partial<Record<OrderStatus, QuickAction>> = {
  AWAITING_PAYMENT: { label: 'Đã nhận tiền', next: 'PRINTING', confirmPayment: true, success: 'Đã xác nhận thanh toán và mở tải ảnh in.' },
  PAYMENT_REPORTED: { label: 'Đã nhận tiền', next: 'PRINTING', confirmPayment: true, success: 'Đã xác nhận thanh toán và mở tải ảnh in.' },
  PRINTING: { label: 'In xong', next: 'READY_FOR_PICKUP', success: 'Đã in xong, chờ khách lấy ảnh.' },
  READY_FOR_PICKUP: { label: 'Hoàn tất', next: 'COMPLETED', success: 'Đã giao ảnh và hoàn tất đơn.' },
  RESERVED_AT_SHOP: { label: 'Khách đến → In', next: 'PRINTING', success: 'Đã ghi nhận khách đến và mở tải ảnh in.' },
};

type QueueSnapshot = { scope: string; data: StaffOrdersListDTO };
type QueueError = { scope: string; message: string };

export function AdminDashboardPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [params, setParams] = useSearchParams();
  const activeTab = STAFF_STATUS_TABS.find((tab) => tab.key === params.get('group')) ?? STAFF_STATUS_TABS[0];
  const defaultSort = activeTab.key === 'pending' ? 'oldest' : 'newest';
  const sort: Sort = params.get('sort') === 'oldest' ? 'oldest' : params.get('sort') === 'newest' ? 'newest' : defaultSort;
  const query = params.get('q') ?? '';
  const rawPage = Number(params.get('page') ?? '1');
  const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  const selectedId = params.get('order');
  const queueScope = JSON.stringify([activeTab.key, query, sort, page]);
  const hasToken = Boolean(getStaffToken());

  const [searchInput, setSearchInput] = useState(query);
  const searchRef = useRef<HTMLInputElement>(null);
  const [desktop, setDesktop] = useState(() => window.matchMedia(DESKTOP_QUERY).matches);
  const [snapshot, setSnapshot] = useState<QueueSnapshot | null>(null);
  const [error, setError] = useState<QueueError | null>(null);
  const [quickBusy, setQuickBusy] = useState<string | null>(null);
  const quickLock = useRef(false);
  const chosenDefault = useRef(false);
  const paramsRef = useRef(params);
  paramsRef.current = params;

  function updateParams(changes: Record<string, string | null>) {
    const next = new URLSearchParams(paramsRef.current);
    for (const [name, value] of Object.entries(changes)) {
      if (value === null || value === '') next.delete(name);
      else next.set(name, value);
    }
    if (next.toString() === paramsRef.current.toString()) return;
    paramsRef.current = next;
    setParams(next, { replace: true, preventScrollReset: true });
  }

  useEffect(() => {
    if (!hasToken) navigate('/admin/login', { replace: true });
  }, [hasToken, navigate]);

  useEffect(() => {
    const viewport = window.matchMedia(DESKTOP_QUERY);
    const onResize = () => setDesktop(viewport.matches);
    viewport.addEventListener('change', onResize);
    return () => viewport.removeEventListener('change', onResize);
  }, []);

  useEffect(() => { setSearchInput(query); }, [query]);
  useEffect(() => {
    if (searchInput.trim() === query) return;
    const timer = window.setTimeout(() => updateParams({ q: searchInput.trim(), page: null }), 300);
    return () => window.clearTimeout(timer);
  }, [searchInput, query]);

  const { refresh, invalidate } = useLivePolling({
    key: queueScope,
    enabled: hasToken,
    paused: quickBusy !== null,
    load: (signal) => getStaffOrders({ group: activeTab.key, q: query || undefined, page, limit: PAGE_SIZE, sort }, signal),
    onData: (data) => {
      setSnapshot((current) => current?.scope === queueScope && current.data === data ? current : { scope: queueScope, data });
      setError(null);
      const lastPage = Math.max(1, Math.ceil(data.pagination.total / PAGE_SIZE));
      if (page > lastPage) updateParams({ page: lastPage === 1 ? null : String(lastPage) });
    },
    onError: (err) => {
      if (err instanceof ApiError && err.status === 401) {
        navigate('/admin/login', { replace: true });
        return;
      }
      setError({ scope: queueScope, message: err instanceof ApiError ? err.message : 'Không thể tải danh sách đơn hàng.' });
    },
  });

  const data = snapshot?.scope === queueScope ? snapshot.data : null;
  const queueError = error?.scope === queueScope ? error.message : null;
  const loading = !data && !queueError;
  const items = data?.items ?? [];
  const totalPages = Math.max(1, Math.ceil((data?.pagination.total ?? 0) / PAGE_SIZE));
  const visibleIds = items.map((item) => item.id);
  const latestIds = useRef(visibleIds);
  latestIds.current = visibleIds;

  useEffect(() => {
    if (!desktop || chosenDefault.current) return;
    if (selectedId) {
      chosenDefault.current = true;
    } else if (data?.items.length) {
      chosenDefault.current = true;
      updateParams({ order: data.items[0].id });
    }
  }, [data, desktop, selectedId]);

  function selectOrder(id: string) {
    chosenDefault.current = true;
    updateParams({ order: id });
  }

  function getAdjacent(currentId: string | null, offset: -1 | 1, wrap = false) {
    const ids = latestIds.current;
    const currentIndex = currentId ? ids.indexOf(currentId) : -1;
    if (currentIndex < 0) return offset === 1 ? ids[0] : ids.at(-1);
    return ids[currentIndex + offset] ?? (wrap ? ids.find((id) => id !== currentId) : undefined);
  }

  function moveSelection(offset: -1 | 1) {
    const target = getAdjacent(paramsRef.current.get('order'), offset);
    if (!target) return;
    selectOrder(target);
    document.getElementById(`queue-order-${target}`)?.scrollIntoView({ block: 'nearest' });
  }

  useEffect(() => {
    if (!desktop) return;
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target;
      if (event.defaultPrevented || event.repeat || event.isComposing ||
          (target instanceof Element && target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"]')) ||
          document.querySelector('[aria-modal="true"]')) return;
      if (event.key === '/' && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
        event.preventDefault();
        searchRef.current?.focus();
      } else if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
        event.preventDefault();
        moveSelection(event.key === 'ArrowDown' ? 1 : -1);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [desktop]);

  function patchQueue(id: string, updated: OrderDetailDTO) {
    invalidate();
    setSnapshot((previous) => {
      if (!previous || previous.scope !== queueScope) return previous;
      const list = previous.data;
      const old = list.items.find((item) => item.id === id);
      if (!old) return previous;
      const remains = activeTab.statuses.includes(updated.status);
      const counts = { ...list.counts };
      for (const tab of STAFF_STATUS_TABS) {
        counts[tab.key] = Math.max(0, counts[tab.key] + Number(tab.statuses.includes(updated.status)) - Number(tab.statuses.includes(old.status)));
      }
      return { ...previous, data: {
        items: remains ? list.items.map((item) => item.id === id ? { ...item, status: updated.status, updatedAt: updated.updatedAt } : item) : list.items.filter((item) => item.id !== id),
        counts,
        pagination: { ...list.pagination, total: Math.max(0, list.pagination.total - Number(!remains)) },
      } };
    });
    refresh();
  }

  function handleUpdated(id: string, updated: OrderDetailDTO, advance: boolean) {
    if (advance && paramsRef.current.get('order') === id) {
      const nextId = getAdjacent(id, 1, activeTab.key !== 'all');
      if (nextId) selectOrder(nextId);
    }
    patchQueue(id, updated);
  }

  async function handleQuickAction(item: OrderSummaryDTO, action: QuickAction) {
    if (quickLock.current) return;
    quickLock.current = true;
    setQuickBusy(item.id);
    invalidate();
    try {
      const updated = await (action.confirmPayment ? confirmStaffPayment(item.id) : patchStaffOrderStatus(item.id, action.next));
      patchQueue(item.id, updated);
      showToast(action.success, 'success');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        navigate('/admin/login', { replace: true });
      } else {
        showToast(err instanceof ApiError ? err.message : 'Không thể cập nhật đơn hàng.', 'error');
      }
    } finally {
      quickLock.current = false;
      setQuickBusy(null);
      refresh();
    }
  }

  const queueParams = new URLSearchParams(params);
  queueParams.delete('order');
  if (searchInput.trim() !== query) {
    if (searchInput.trim()) queueParams.set('q', searchInput.trim());
    else queueParams.delete('q');
    queueParams.delete('page');
  }
  const queueSearch = queueParams.toString();
  const nextId = getAdjacent(selectedId, 1);
  const counts = snapshot?.data.counts;

  return (
    <StaffLayout workspace>
      <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(320px,0.85fr)_minmax(0,1.65fr)] xl:gap-6">
        <section aria-labelledby="queue-heading" className="min-w-0 lg:flex lg:h-[calc(100dvh-7rem)] lg:flex-col lg:overflow-hidden lg:rounded-2xl lg:border lg:border-[#E5E7EB] lg:bg-white">
          <div className="shrink-0 space-y-3 lg:border-b lg:border-[#E5E7EB] lg:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h1 id="queue-heading" className="text-2xl font-extrabold tracking-tight text-[#111827]">Đơn hàng</h1>
              <div className="flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EBF7F4] px-2.5 py-1 text-xs font-bold text-[#0D7A6F]">
                  <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current motion-safe:animate-pulse" /> Tự động cập nhật
                </span>
                <button type="button" onClick={refresh} aria-label="Làm mới danh sách" className="grid h-10 w-10 place-items-center rounded-xl text-[#0D7A6F] hover:bg-[#EBF7F4]">
                  <RefreshCw className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div role="tablist" aria-label="Nhóm trạng thái đơn" className="flex flex-wrap gap-1.5">
              {STAFF_STATUS_TABS.map((tab, index) => (
                <button key={tab.key} id={`queue-tab-${tab.key}`} type="button" role="tab" aria-selected={tab.key === activeTab.key}
                  aria-controls="queue-results" tabIndex={tab.key === activeTab.key ? 0 : -1}
                  onClick={() => { if (tab.key !== activeTab.key) updateParams({ group: tab.key, sort: null, page: null }); }}
                  onKeyDown={(event) => {
                    const count = STAFF_STATUS_TABS.length;
                    const nextIndex = event.key === 'ArrowRight' ? (index + 1) % count : event.key === 'ArrowLeft' ? (index + count - 1) % count : event.key === 'Home' ? 0 : event.key === 'End' ? count - 1 : -1;
                    if (nextIndex < 0 || event.altKey || event.ctrlKey || event.metaKey) return;
                    event.preventDefault();
                    const nextTab = STAFF_STATUS_TABS[nextIndex];
                    document.getElementById(`queue-tab-${nextTab.key}`)?.focus();
                    if (nextTab.key !== activeTab.key) updateParams({ group: nextTab.key, sort: null, page: null });
                  }}
                  className={`inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-bold transition sm:text-sm ${tab.key === activeTab.key ? 'border-[#0D7A6F]/30 bg-[#EBF7F4] text-[#0D7A6F]' : 'border-[#E5E7EB] bg-white text-[#374151] hover:border-[#0D7A6F]/30 hover:bg-[#FAF9F6]'}`}>
                  {tab.label}
                  {counts && <span className="rounded-full bg-white/90 px-1.5 py-0.5 text-[11px] tabular-nums">{counts[tab.key]}</span>}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3.5 h-4.5 w-4.5 -translate-y-1/2 text-[#6B7280]" />
              <input ref={searchRef} type="text" inputMode="search" value={searchInput} onChange={(event) => setSearchInput(event.target.value)}
                aria-label="Tìm mã đơn hoặc số điện thoại" placeholder="Tìm mã đơn hoặc SĐT" className="studio-input pr-10 pl-10" />
              {searchInput ? (
                <button type="button" onClick={() => { setSearchInput(''); updateParams({ q: null, page: null }); searchRef.current?.focus(); }} aria-label="Xóa từ khóa"
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded-lg p-1.5 text-[#6B7280] hover:bg-[#F3F4F6]"><X className="h-4 w-4" /></button>
              ) : <kbd className="pointer-events-none absolute top-1/2 right-3 hidden -translate-y-1/2 rounded border border-[#E5E7EB] px-1.5 text-xs text-[#6B7280] lg:inline">/</kbd>}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-bold text-[#111827]">{data ? `${data.pagination.total} đơn` : 'Hàng đợi'}</p>
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4B5563]">
                <span className="sr-only">Sắp xếp</span>
                <select value={sort} onChange={(event) => updateParams({ sort: event.target.value, page: null })}
                  className="rounded-lg border border-transparent bg-transparent py-1 pr-4 pl-1 text-sm font-semibold text-[#374151] focus:border-[#0D7A6F] focus:outline-none">
                  <option value="oldest">Đơn cũ nhất trước</option>
                  <option value="newest">Mới cập nhật nhất</option>
                </select>
              </label>
            </div>
          </div>

          <div id="queue-results" role="tabpanel" aria-labelledby={`queue-tab-${activeTab.key}`} className="mt-3 min-h-0 flex-1 space-y-2.5 lg:mt-0 lg:overflow-y-auto lg:overscroll-contain lg:bg-[#FAF9F6]/75 lg:p-3">
            {queueError && (
              <div role="status" className="flex items-start gap-2 rounded-xl border border-[#F59E0B]/50 bg-[#FFF7E6] px-3 py-2.5 text-sm text-[#92400E]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{data ? 'Chưa thể đồng bộ. Đang hiển thị danh sách gần nhất.' : queueError}{' '}<button type="button" onClick={refresh} className="font-bold underline">Thử lại</button></span>
              </div>
            )}
            {loading && <div className="studio-card flex flex-col items-center justify-center gap-2 py-12"><Loader2 className="h-6 w-6 animate-spin text-[#0D7A6F]" /><p className="text-sm text-[#6B7280]">Đang tải danh sách đơn...</p></div>}
            {data && items.length === 0 && !queueError && (
              <div className="studio-card px-4 py-10 text-center">
                <p className="text-base font-bold text-[#111827]">{query ? 'Không tìm thấy đơn phù hợp' : 'Không có đơn trong mục này'}</p>
                <p className="mt-1 text-sm text-[#6B7280]">{query ? 'Thử nhập lại mã đơn hoặc số điện thoại.' : 'Đơn mới sẽ tự động xuất hiện ở đây.'}</p>
              </div>
            )}
            {items.map((item) => (
              <OrderQueueCard key={item.id} item={item} selected={desktop && item.id === selectedId} group={activeTab.key}
                detailTo={`/admin/orders/${encodeURIComponent(item.id)}${queueSearch ? `?${queueSearch}` : ''}`}
                onOpen={(event) => {
                  if (!desktop || event.button !== 0 || event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) return;
                  event.preventDefault();
                  selectOrder(item.id);
                }}
                quickBusy={quickBusy} onQuickAction={handleQuickAction} />
            ))}
          </div>

          {totalPages <= 1 && <div className="hidden shrink-0 border-t border-[#E5E7EB] bg-white px-3 py-2 text-xs text-[#6B7280] lg:block"><kbd className="font-bold">Alt + ↑ / ↓</kbd> chọn đơn · <kbd className="font-bold">/</kbd> tìm kiếm</div>}
          {totalPages > 1 && <div className="flex shrink-0 items-center justify-between gap-2 py-3 lg:border-t lg:border-[#E5E7EB] lg:px-3">
            <button type="button" disabled={page <= 1} onClick={() => updateParams({ page: page <= 2 ? null : String(page - 1) })}
              className="inline-flex items-center gap-0.5 rounded-xl border border-[#D1D5DB] bg-white px-2.5 py-2 text-xs font-semibold text-[#374151] hover:bg-[#FAF9F6] disabled:opacity-40"><ChevronLeft className="h-4 w-4" /> Trang trước</button>
            <span className="text-xs font-semibold text-[#6B7280]">Trang {page} / {totalPages}</span>
            <button type="button" disabled={page >= totalPages} onClick={() => updateParams({ page: String(page + 1) })}
              className="inline-flex items-center gap-0.5 rounded-xl border border-[#D1D5DB] bg-white px-2.5 py-2 text-xs font-semibold text-[#374151] hover:bg-[#FAF9F6] disabled:opacity-40">Trang sau <ChevronRight className="h-4 w-4" /></button>
          </div>}
        </section>

        {desktop && <div className="hidden min-h-0 min-w-0 rounded-2xl border border-[#E5E7EB] bg-[#FAF9F6] lg:block lg:h-[calc(100dvh-7rem)] lg:overflow-y-auto lg:overscroll-contain lg:p-4 xl:p-5" key={selectedId ?? 'empty'}>
          {selectedId ? (
            <AdminOrderWorkspace id={selectedId} inline onNext={nextId ? () => moveSelection(1) : undefined}
              onUpdated={(updated, advance) => handleUpdated(selectedId, updated, advance)} />
          ) : (
            <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-[#0D7A6F]/25 bg-white p-8 text-center">
              <ClipboardList className="mb-3 h-8 w-8 text-[#0D7A6F]" />
              <h2 className="text-lg font-bold text-[#111827]">Chọn đơn để xử lý</h2>
              <p className="mt-1 max-w-xs text-sm text-[#6B7280]">Chọn một đơn ở hàng đợi để duyệt ảnh, xác nhận thanh toán hoặc giao ảnh ngay tại đây.</p>
              <p className="mt-4 text-xs text-[#4B5563]"><kbd className="font-bold">Alt + ↑ / ↓</kbd> chọn đơn · <kbd className="font-bold">/</kbd> tìm kiếm</p>
            </div>
          )}
        </div>}
      </div>
    </StaffLayout>
  );
}

function OrderQueueCard({ item, selected, group, detailTo, onOpen, quickBusy, onQuickAction }: {
  item: OrderSummaryDTO;
  selected: boolean;
  group: StaffTabKey;
  detailTo: string;
  onOpen: (event: MouseEvent<HTMLAnchorElement>) => void;
  quickBusy: string | null;
  onQuickAction: (item: OrderSummaryDTO, action: QuickAction) => void;
}) {
  const quick = QUICK_ACTIONS[item.status];
  const note = item.customerNote?.trim();
  return (
    <article id={`queue-order-${item.id}`} className={`studio-card overflow-hidden border transition ${selected ? '!border-[#0D7A6F] !bg-[#EBF7F4] ring-1 ring-[#0D7A6F]/20' : 'hover:border-[#0D7A6F]/40'}`}>
      <Link to={detailTo} onClick={onOpen} aria-current={selected ? 'true' : undefined} className="flex min-w-0 items-center gap-2.5 p-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#0D7A6F]">
        <div className="h-17 w-13 shrink-0 overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#FAF9F6]">
          {item.thumbUrl ? <img src={resolveMediaUrl(item.thumbUrl)} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-full w-full object-cover" /> : <span className="grid h-full place-items-center text-[#9CA3AF]"><ImageOff aria-label="Chưa có ảnh" className="h-4 w-4" /></span>}
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-x-2">
            <span className="font-extrabold tracking-tight text-[#111827]">{item.orderCode}</span>
            <span className="text-xs text-[#6B7280]">{formatRelativeTime(item.updatedAt)}</span>
          </div>
          <p className="text-xs text-[#4B5563]">{formatSpecShort(item.photoSpecCode, item.photoSpecLabel)} · Nền {BACKGROUND_COLOR_LABELS[item.backgroundColor].toLowerCase()} · {item.quantity} vỉ</p>
          <p className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-[#374151]"><Phone className="h-3 w-3 text-[#6B7280]" /> {item.customerPhoneMasked}{group !== 'pending' && <strong>· {formatVnd(item.totalPrice)}</strong>}</p>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-[#4B5563]">v{item.versionCount}</span>
            {item.status === 'PENDING_REVIEW' ? <span className="text-xs font-bold text-[#0D7A6F]">{item.versionCount > 1 ? 'Gửi lại ảnh' : 'Mới gửi'}</span> : <StatusBadge status={item.status} compact />}
          </div>
          {note && (
            <p className="flex w-fit max-w-full items-center gap-1 rounded-lg bg-[#FFF7E6] px-1.5 py-0.5 text-xs text-[#78350F]">
              <MessageSquareText aria-hidden="true" className="h-3 w-3 shrink-0" />
              <span className="truncate"><span className="sr-only">Ghi chú của khách: </span>{note}</span>
            </p>
          )}
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-[#0D7A6F]" />
      </Link>
      {quick && <div className="border-t border-[#E5E7EB] px-3 py-2 lg:hidden">
        {quick.confirmPayment && <p className="mb-1.5 text-xs text-[#6B7280]">Chỉ xác nhận sau khi đã kiểm tra giao dịch.</p>}
        <button type="button" disabled={quickBusy !== null} onClick={() => onQuickAction(item, quick)}
          className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-[#EBF7F4] px-3 text-sm font-bold text-[#0D7A6F] hover:bg-[#DBF0EC] disabled:opacity-50">
          {quickBusy === item.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}{quick.label}
        </button>
      </div>}
    </article>
  );
}
