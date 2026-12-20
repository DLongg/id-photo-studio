import { ORDER_STATUS_META, type OrderStatus } from '@id-photo/shared';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Printer,
  Store,
  XCircle,
  PackageCheck,
} from 'lucide-react';

interface StatusBadgeProps {
  status: OrderStatus;
  compact?: boolean;
  className?: string;
}

const TONE_CLASSES: Record<string, string> = {
  blue: 'bg-sky-50 text-sky-800 border-sky-200',
  amber: 'bg-[#FFF7E6] text-[#92400E] border-[#F59E0B]/40',
  emerald: 'bg-[#E6F7F1] text-[#0D7A6F] border-[#0D7A6F]/25',
  violet: 'bg-violet-50 text-violet-800 border-violet-200',
  slate: 'bg-slate-100 text-slate-700 border-slate-200',
  rose: 'bg-rose-50 text-rose-800 border-rose-200',
};

function getStatusIcon(status: OrderStatus) {
  switch (status) {
    case 'PENDING_REVIEW':
    case 'AWAITING_PAYMENT':
    case 'PAYMENT_REPORTED':
      return Clock;
    case 'NEEDS_REVISION':
      return AlertTriangle;
    case 'APPROVED_WAITING_CONFIRM':
    case 'COMPLETED':
      return CheckCircle2;
    case 'PRINTING':
      return Printer;
    case 'READY_FOR_PICKUP':
      return PackageCheck;
    case 'RESERVED_AT_SHOP':
      return Store;
    case 'CANCELLED':
    case 'EXPIRED':
      return XCircle;
  }
}

export function StatusBadge({ status, compact = false, className = '' }: StatusBadgeProps) {
  const meta = ORDER_STATUS_META[status];
  const Icon = getStatusIcon(status);
  const toneClass = TONE_CLASSES[meta?.tone || 'slate'] || TONE_CLASSES.slate;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-semibold ${
        compact ? 'px-2.5 py-0.5 text-xs' : 'px-3 py-1 text-xs'
      } ${toneClass} ${className}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span>{meta?.label || status}</span>
    </span>
  );
}
