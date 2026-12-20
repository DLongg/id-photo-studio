import type { OrderStatus } from '@id-photo/shared';
import { Check, Package, Printer, Search, Upload } from 'lucide-react';

interface OrderStepperProps {
  status: OrderStatus;
}

type StepState = 'done' | 'active' | 'warn' | 'pending';

interface StepItem {
  label: string;
  state: StepState;
  icon: typeof Upload;
}

function resolveSteps(status: OrderStatus): StepItem[] {
  const base: Array<{ label: string; icon: typeof Upload }> = [
    { label: 'Gửi ảnh', icon: Upload },
    { label: 'Kiểm tra', icon: Search },
    { label: 'In ảnh', icon: Printer },
    { label: 'Nhận ảnh', icon: Package },
  ];

  let states: [StepState, StepState, StepState, StepState];

  switch (status) {
    case 'PENDING_REVIEW':
      states = ['done', 'active', 'pending', 'pending'];
      break;
    case 'NEEDS_REVISION':
      states = ['done', 'warn', 'pending', 'pending'];
      break;
    case 'APPROVED_WAITING_CONFIRM':
    case 'AWAITING_PAYMENT':
    case 'PAYMENT_REPORTED':
    case 'RESERVED_AT_SHOP':
      states = ['done', 'done', 'pending', 'pending'];
      break;
    case 'PRINTING':
      states = ['done', 'done', 'active', 'pending'];
      break;
    case 'READY_FOR_PICKUP':
      states = ['done', 'done', 'done', 'active'];
      break;
    case 'COMPLETED':
      states = ['done', 'done', 'done', 'done'];
      break;
    case 'CANCELLED':
    case 'EXPIRED':
      states = ['done', 'warn', 'pending', 'pending'];
      break;
  }

  return base.map((item, idx) => ({
    ...item,
    state: states[idx],
  }));
}

export function OrderStepper({ status }: OrderStepperProps) {
  const steps = resolveSteps(status);

  return (
    <div className="py-1" aria-label="Tiến độ đơn hàng">
      <div className="grid grid-cols-4 items-start">
        {steps.map((step, idx) => {
          const Icon = step.icon;
          const isLast = idx === steps.length - 1;
          const nextDoneOrActive = !isLast && steps[idx + 1].state !== 'pending';

          const circleClass =
            step.state === 'done'
              ? 'border-[#16A34A] bg-[#2E8B57] text-white'
              : step.state === 'warn'
                ? 'border-[#F59E0B] bg-[#FFF7E6] text-[#B45309]'
                : step.state === 'active'
                  ? 'border-[#0D7A6F] bg-[#EBF7F4] text-[#0D7A6F]'
                  : 'border-[#D1D5DB] bg-white text-[#9CA3AF]';

          const labelClass =
            step.state === 'active' || step.state === 'warn'
              ? 'font-bold text-[#111827]'
              : step.state === 'done'
                ? 'font-medium text-[#111827]'
                : 'font-normal text-[#6B7280]';

          const lineClass =
            step.state === 'done' && nextDoneOrActive ? 'bg-[#0D7A6F]' : 'bg-[#E5E7EB]';

          return (
            <div key={step.label} className="relative flex flex-col items-center text-center">
              {!isLast && (
                <div
                  className={`absolute top-5 left-[calc(50%+20px)] right-[calc(-50%+20px)] h-0.5 ${lineClass}`}
                />
              )}
              <div
                className={`relative z-10 flex h-10 w-10 items-center justify-center rounded-full border-2 transition ${circleClass}`}
              >
                {step.state === 'done' ? (
                  <Check className="h-5 w-5 stroke-[2.5]" />
                ) : (
                  <Icon className="h-4 w-4" />
                )}
              </div>
              <span className={`mt-2 text-xs leading-tight sm:text-sm ${labelClass}`}>
                {step.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
