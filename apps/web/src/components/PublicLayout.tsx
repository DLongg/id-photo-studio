import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Camera } from 'lucide-react';

interface PublicLayoutProps {
  shopName?: string;
  headerAction?: 'track' | 'create' | 'none';
  wide?: boolean;
  hasStickyFooter?: boolean;
  children: ReactNode;
}

export function PublicLayout({
  shopName = 'ID Photo Studio',
  headerAction = 'track',
  wide = false,
  hasStickyFooter = false,
  children,
}: PublicLayoutProps) {
  return (
    <div className="min-h-dvh bg-[#FAF9F6] text-[#111827]">
      <header className="sticky top-0 z-30 border-b border-[#E5E7EB] bg-white/95 backdrop-blur-sm">
        <div
          className={`mx-auto flex h-14 items-center justify-between px-4 sm:px-6 ${
            wide ? 'max-w-5xl' : 'max-w-2xl'
          }`}
        >
          <Link to="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#EBF7F4] text-[#0D7A6F]">
              <Camera className="h-5 w-5" />
            </span>
            <span className="text-base font-bold tracking-tight text-[#111827] sm:text-lg">
              {shopName}
            </span>
          </Link>

          {headerAction === 'track' && (
            <Link
              to="/track"
              className="rounded-xl border border-[#0D7A6F] bg-white px-3.5 py-1.5 text-sm font-semibold text-[#0D7A6F] transition hover:bg-[#EBF7F4]"
            >
              Tra cứu
            </Link>
          )}
          {headerAction === 'create' && (
            <Link
              to="/"
              className="rounded-xl border border-[#0D7A6F] bg-white px-3.5 py-1.5 text-sm font-semibold text-[#0D7A6F] transition hover:bg-[#EBF7F4]"
            >
              Tạo đơn
            </Link>
          )}
        </div>
      </header>

      <main
        className={`mx-auto px-4 pt-5 sm:px-6 sm:pt-7 ${
          wide ? 'max-w-5xl' : 'max-w-2xl'
        } ${hasStickyFooter ? 'pb-32' : 'pb-12'}`}
      >
        {children}
      </main>
    </div>
  );
}
