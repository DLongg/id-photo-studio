import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { PublicConfigDTO } from '@id-photo/shared';
import {
  AlertCircle,
  ArrowLeft,
  ChevronRight,
  Clock,
  Loader2,
  Phone,
  Search,
  Ticket,
} from 'lucide-react';
import {
  ApiError,
  getCustomerOrder,
  getPublicConfig,
  getRecentOrders,
  saveRecentOrder,
  type RecentOrderEntry,
} from '../lib/api';
import { formatShortDate, formatSpecShort } from '../lib/format';
import { PublicLayout } from '../components/PublicLayout';

export function TrackOrderLookupPage() {
  const navigate = useNavigate();

  const [config, setConfig] = useState<PublicConfigDTO | null>(null);
  const [orderCode, setOrderCode] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recentOrders, setRecentOrders] = useState<RecentOrderEntry[]>([]);

  useEffect(() => {
    setRecentOrders(getRecentOrders());
    getPublicConfig()
      .then(setConfig)
      .catch(() => undefined);
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const code = orderCode.trim().toUpperCase();
    const cleanedPhone = phone.replace(/[\s.-]/g, '').trim();

    if (!code) {
      setError('Vui lòng nhập mã đơn hàng.');
      return;
    }
    if (!cleanedPhone) {
      setError('Vui lòng nhập số điện thoại đã đặt ảnh.');
      return;
    }

    setLoading(true);
    try {
      const order = await getCustomerOrder(code, { phone: cleanedPhone });
      saveRecentOrder({
        orderCode: order.orderCode,
        phone: cleanedPhone,
        photoSpecCode: order.photoSpecCode,
        createdAt: order.createdAt,
      });
      navigate(
        `/orders/${encodeURIComponent(order.orderCode)}`,
        { state: { auth: { phone: cleanedPhone } } }
      );
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Không tìm thấy đơn hàng khớp với mã đơn và số điện thoại này.'
      );
    } finally {
      setLoading(false);
    }
  }

  const contactHref = config?.zaloUrl || (config?.phone ? `tel:${config.phone}` : undefined);

  return (
    <PublicLayout shopName={config?.shopName || 'ID Photo Studio'} headerAction="create">
      <div className="space-y-6">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0D7A6F] underline underline-offset-4 hover:text-[#0B665C]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Trang chủ</span>
        </Link>

        <div className="space-y-1.5">
          <h1 className="text-2xl font-extrabold tracking-tight text-[#111827] sm:text-3xl">
            Tra cứu đơn hàng
          </h1>
          <p className="text-sm text-[#4B5563] sm:text-base">
            Nhập mã đơn và số điện thoại đã đặt ảnh.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="track-code" className="block text-sm font-bold text-[#111827]">
              Mã đơn hàng
            </label>
            <div className="relative">
              <Ticket className="pointer-events-none absolute top-1/2 left-3.5 h-4.5 w-4.5 -translate-y-1/2 text-[#6B7280]" />
              <input
                id="track-code"
                type="text"
                autoCapitalize="characters"
                autoComplete="off"
                value={orderCode}
                onChange={(e) => {
                  setOrderCode(e.target.value.toUpperCase());
                  setError(null);
                }}
                placeholder="VD: ID-20261219-8F2A"
                className="studio-input pl-10 font-medium uppercase"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="track-phone" className="block text-sm font-bold text-[#111827]">
              Số điện thoại
            </label>
            <div className="relative">
              <Phone className="pointer-events-none absolute top-1/2 left-3.5 h-4.5 w-4.5 -translate-y-1/2 text-[#6B7280]" />
              <input
                id="track-phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setError(null);
                }}
                placeholder="Nhập số điện thoại"
                className="studio-input pl-10"
              />
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#0D7A6F] px-5 py-3.5 text-base font-bold text-white shadow-sm transition hover:bg-[#0B665C] active:scale-[0.99] disabled:opacity-60"
          >
            {loading ? (
              <>
                <Loader2 className="h-4.5 w-4.5 animate-spin" />
                <span>Đang tìm đơn...</span>
              </>
            ) : (
              <>
                <Search className="h-4.5 w-4.5" />
                <span>Tra cứu đơn</span>
              </>
            )}
          </button>
        </form>

        <div className="text-center text-sm text-[#4B5563]">
          Cần hỗ trợ?{' '}
          {contactHref ? (
            <a
              href={contactHref}
              target={contactHref.startsWith('http') ? '_blank' : undefined}
              rel={contactHref.startsWith('http') ? 'noreferrer' : undefined}
              className="font-semibold text-[#0D7A6F] underline underline-offset-4 hover:text-[#0B665C]"
            >
              Liên hệ tiệm
            </a>
          ) : (
            <span className="font-semibold text-[#0D7A6F]">Liên hệ tiệm</span>
          )}
          {config?.phone && <span className="text-[#6B7280]"> ({config.phone})</span>}
        </div>

        {/* Recent orders saved on this device */}
        {recentOrders.length > 0 && (
          <section className="space-y-2.5 pt-2">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-[#374151]">
              <Clock className="h-4 w-4 text-[#6B7280]" />
              <span>Đơn gần đây trên thiết bị này</span>
            </h2>
            <div className="space-y-2">
              {recentOrders.map((entry) => {
                const auth = entry.token ? { token: entry.token } : { phone: entry.phone };

                return (
                  <Link
                    key={entry.orderCode}
                    to={`/orders/${encodeURIComponent(entry.orderCode)}`}
                    state={{ auth }}
                    className="studio-card flex items-center justify-between px-4 py-3 transition hover:border-[#0D7A6F]/50 hover:bg-[#FAF9F6]"
                  >
                    <div>
                      <p className="text-sm font-bold text-[#111827]">{entry.orderCode}</p>
                      <p className="text-xs text-[#6B7280]">
                        {entry.photoSpecCode ? `${formatSpecShort(entry.photoSpecCode)} · ` : ''}
                        {formatShortDate(entry.createdAt)}
                      </p>
                    </div>
                    <ChevronRight className="h-4 w-4 text-[#0D7A6F]" />
                  </Link>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </PublicLayout>
  );
}
