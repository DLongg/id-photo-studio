import type { MouseEvent, ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Camera, ClipboardList, Settings } from 'lucide-react';

interface StaffLayoutProps {
  shopName?: string;
  hideBottomNav?: boolean;
  wide?: boolean;
  workspace?: boolean;
  canLeave?: () => boolean;
  hasStickyFooter?: boolean;
  children: ReactNode;
}

export function StaffLayout({
  shopName = 'ID Photo Studio',
  hideBottomNav = false,
  wide = false,
  workspace = false,
  canLeave,
  hasStickyFooter = false,
  children,
}: StaffLayoutProps) {
  const { pathname } = useLocation();
  const isOrders = pathname === '/admin' || pathname.startsWith('/admin/orders');
  const isSettings = pathname.startsWith('/admin/settings');
  const maxWidth = workspace ? 'max-w-[100rem]' : wide ? 'max-w-6xl' : 'max-w-4xl';
  const guardLink = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && canLeave && !canLeave()) {
      event.preventDefault();
    }
  };

  return (
    <div className="min-h-dvh bg-[#FAF9F6] text-[#111827]">
      <header className="sticky top-0 z-30 border-b border-[#E5E7EB] bg-white/95 backdrop-blur-sm">
        <div
          className={`mx-auto flex h-14 items-center justify-between px-4 sm:px-6 ${
            maxWidth
          }`}
        >
          <Link to="/admin" onClick={guardLink} className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#EBF7F4] text-[#0D7A6F]">
              <Camera className="h-5 w-5" />
            </span>
            <span className="text-base font-bold tracking-tight text-[#111827] sm:text-lg">
              {shopName}
            </span>
          </Link>

          <nav className="hidden items-center gap-1.5 sm:flex" aria-label="Điều hướng nhân viên">
            <Link
              to="/admin"
              onClick={guardLink}
              aria-current={isOrders ? 'page' : undefined}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${
                isOrders
                  ? 'bg-[#EBF7F4] text-[#0D7A6F]'
                  : 'text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827]'
              }`}
            >
              <ClipboardList className="h-4 w-4" />
              <span>Đơn hàng</span>
            </Link>
            <Link
              to="/admin/settings"
              aria-current={isSettings ? 'page' : undefined}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${
                isSettings
                  ? 'bg-[#EBF7F4] text-[#0D7A6F]'
                  : 'text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827]'
              }`}
            >
              <Settings className="h-4 w-4" />
              <span>Cài đặt</span>
            </Link>
          </nav>
        </div>
      </header>

      <main
        className={`mx-auto px-4 pt-4 sm:px-6 sm:pt-6 ${maxWidth} ${
          hasStickyFooter
            ? 'pb-28'
            : hideBottomNav
              ? 'pb-12'
              : workspace ? 'pb-24 sm:pb-6 lg:pb-4' : 'pb-24 sm:pb-12'
        }`}
      >
        {children}
      </main>

      {!hideBottomNav && (
        <nav
          aria-label="Điều hướng dưới"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-[#E5E7EB] bg-white/95 backdrop-blur-sm sm:hidden safe-bottom"
        >
          <div className="mx-auto grid max-w-md grid-cols-2 gap-2 px-4 pt-2 pb-1">
            <Link
              to="/admin"
              onClick={guardLink}
              aria-current={isOrders ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-1 rounded-2xl py-2 text-xs font-semibold transition ${
                isOrders ? 'bg-[#EBF7F4] text-[#0D7A6F]' : 'text-[#6B7280]'
              }`}
            >
              <ClipboardList className="h-5 w-5" />
              <span>Đơn hàng</span>
            </Link>
            <Link
              to="/admin/settings"
              aria-current={isSettings ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-1 rounded-2xl py-2 text-xs font-semibold transition ${
                isSettings ? 'bg-[#EBF7F4] text-[#0D7A6F]' : 'text-[#6B7280]'
              }`}
            >
              <Settings className="h-5 w-5" />
              <span>Cài đặt</span>
            </Link>
          </div>
        </nav>
      )}
    </div>
  );
}
