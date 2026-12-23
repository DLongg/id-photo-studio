import { createContext, useContext, useRef, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Camera, MessageCircle } from 'lucide-react';

export interface SocialSupport {
  zaloUrl?: string | null;
  facebookUrl?: string | null;
}

function socialLinks(support?: SocialSupport | null) {
  return ([['Zalo', support?.zaloUrl], ['Facebook / Messenger', support?.facebookUrl]] as const)
    .flatMap(([label, value]) => {
      if (!value) return [];
      try {
        const url = new URL(value);
        return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password
          ? [{ label, href: url.href }]
          : [];
      } catch {
        return [];
      }
    });
}

export function hasSocialSupport(support?: SocialSupport | null) {
  return socialLinks(support).length > 0;
}

const SupportContext = createContext<{ links: ReturnType<typeof socialLinks>; open: () => void } | null>(null);

export function SupportTrigger({ label = 'Hỗ trợ', className }: { label?: string; className?: string }) {
  const support = useContext(SupportContext);
  if (!support?.links.length) return null;
  const style = className ?? 'inline-flex min-h-10 items-center gap-1 rounded-lg px-1.5 text-sm font-semibold text-[#0D7A6F] hover:underline';
  const content = <><MessageCircle size={16} aria-hidden="true" />{label}</>;
  if (support.links.length === 1) return <a className={style} href={support.links[0].href} target="_blank" rel="noopener noreferrer">{content}</a>;
  return <button type="button" className={style} aria-haspopup="dialog" onClick={support.open}>{content}</button>;
}

interface PublicLayoutProps {
  shopName?: string;
  headerAction?: 'track' | 'create' | 'none';
  wide?: boolean;
  hasStickyFooter?: boolean;
  support?: SocialSupport | null;
  children: ReactNode;
}

export function PublicLayout({
  shopName = 'ID Photo Studio',
  headerAction = 'track',
  wide = false,
  hasStickyFooter = false,
  support,
  children,
}: PublicLayoutProps) {
  const links = socialLinks(support);
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <SupportContext.Provider value={{ links, open: () => dialog.current?.showModal() }}>
    <div className="flex min-h-dvh flex-col bg-[#FAF9F6] text-[#111827]">
      <header className="sticky top-0 z-30 border-b border-[#E5E7EB] bg-white/95 backdrop-blur-sm">
        <div
          className={`mx-auto flex h-14 items-center justify-between px-4 sm:px-6 ${
            wide ? 'max-w-5xl' : 'max-w-2xl'
          }`}
        >
          <Link to="/" className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#EBF7F4] text-[#0D7A6F]">
              <Camera className="h-5 w-5" />
            </span>
            <span className="truncate text-base font-bold tracking-tight text-[#111827] sm:text-lg">
              {shopName}
            </span>
          </Link>

          <div className="flex shrink-0 items-center gap-2">
          <SupportTrigger />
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
        </div>
      </header>

      <main
        className={`mx-auto w-full flex-1 px-4 pt-5 sm:px-6 sm:pt-7 ${
          wide ? 'max-w-5xl' : 'max-w-2xl'
        } ${hasStickyFooter ? 'pb-32' : 'pb-12'}`}
      >
        {children}
      </main>
      {links.length > 1 && (
        <dialog ref={dialog} aria-labelledby="support-heading" className="fixed inset-0 m-auto w-72 max-w-[90vw] rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-lg backdrop:bg-black/30" onClick={e => { if (e.target === dialog.current) dialog.current?.close(); }}>
          <h2 id="support-heading" className="text-lg font-bold">Nhắn cho tiệm</h2>
          <p className="mb-3 text-sm text-slate-600">Chọn kênh bạn muốn liên hệ.</p>
          {links.map(link => <a key={link.href + link.label} href={link.href} target="_blank" rel="noopener noreferrer" onClick={() => dialog.current?.close()} className="mb-2 block rounded-xl bg-[#EBF7F4] px-4 py-3 font-semibold text-[#0D7A6F]">{link.label}</a>)}
          <button type="button" onClick={() => dialog.current?.close()} className="mt-1 rounded-lg px-2 py-2 text-sm font-semibold">Đóng</button>
        </dialog>
      )}
    </div>
    </SupportContext.Provider>
  );
}
