import { useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import { STAFF_STATUS_TABS } from '@id-photo/shared';
import { AdminOrderWorkspace } from '../components/AdminOrderWorkspace';
import { StaffLayout } from '../components/StaffLayout';
import { useToast } from '../components/Toast';
import { ApiError, getStaffOrders, getStaffToken } from '../lib/api';

export function AdminOrderReviewPage() {
  const { id = '' } = useParams<{ id: string }>();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const nextLock = useRef(false);
  const [loadingNext, setLoadingNext] = useState(false);
  const backParams = new URLSearchParams(params);
  backParams.delete('order');
  const queueSearch = backParams.toString();
  const queueHref = `/admin${queueSearch ? `?${queueSearch}` : ''}`;

  async function goNext() {
    if (nextLock.current || !getStaffToken()) return;
    nextLock.current = true;
    setLoadingNext(true);
    const group = STAFF_STATUS_TABS.find((tab) => tab.key === params.get('group'))?.key ?? 'pending';
    const rawPage = Number(params.get('page') ?? '1');
    const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1;
    const rawSort = params.get('sort');
    const sort = rawSort === 'oldest' || rawSort === 'newest' ? rawSort : group === 'pending' ? 'oldest' : 'newest';
    const filters = { group, q: params.get('q') || undefined, limit: 20, sort } as const;
    try {
      const list = await getStaffOrders({ ...filters, page });
      const index = list.items.findIndex((item) => item.id === id);
      let next = list.items[index + 1];
      const nextParams = new URLSearchParams(backParams);
      if (!next && list.pagination.total > page * list.pagination.limit) {
        next = (await getStaffOrders({ ...filters, page: page + 1 })).items[0];
        if (next) nextParams.set('page', String(page + 1));
      }
      if (next && next.id !== id) {
        const nextSearch = nextParams.toString();
        navigate(`/admin/orders/${encodeURIComponent(next.id)}${nextSearch ? `?${nextSearch}` : ''}`, { replace: true });
      } else {
        showToast('Không còn đơn tiếp theo trong hàng đợi này.', 'info');
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) navigate('/admin/login', { replace: true });
      else showToast('Không thể tải đơn tiếp theo.', 'error');
    } finally {
      nextLock.current = false;
      setLoadingNext(false);
    }
  }

  return (
    <StaffLayout hideBottomNav wide>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Link to={queueHref} className="inline-flex items-center gap-1 text-sm font-bold text-[#111827] hover:text-[#0D7A6F]">
          <ChevronLeft className="h-5 w-5" /> Đơn hàng
        </Link>
        <button type="button" onClick={() => void goNext()} disabled={loadingNext}
          className="inline-flex items-center gap-1 rounded-xl border border-[#0D7A6F]/40 px-3.5 py-2 text-sm font-bold text-[#0D7A6F] hover:bg-[#EBF7F4] disabled:opacity-50">
          Đơn tiếp {loadingNext ? <Loader2 className="h-4 w-4 animate-spin" /> : <ChevronRight className="h-4 w-4" />}
        </button>
      </div>
      <AdminOrderWorkspace id={id} />
    </StaffLayout>
  );
}
