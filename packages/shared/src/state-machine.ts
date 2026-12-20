import type {
  OrderStatus,
  OrderStatusMeta,
  StaffTabDefinition,
} from './types.js';

export const ORDER_STATUS_META: Record<OrderStatus, OrderStatusMeta> = {
  PENDING_REVIEW: {
    status: 'PENDING_REVIEW',
    label: 'Chờ duyệt',
    description: 'Có ảnh mới chờ kiểm tra',
    tone: 'blue',
  },
  NEEDS_REVISION: {
    status: 'NEEDS_REVISION',
    label: 'Cần sửa ảnh',
    description: 'Có nhận xét, chờ khách gửi lại',
    tone: 'amber',
  },
  APPROVED_WAITING_CONFIRM: {
    status: 'APPROVED_WAITING_CONFIRM',
    label: 'Đã duyệt · Chờ xác nhận',
    description: 'Đã chốt bản kỹ thuật, chờ khách chọn cách in',
    tone: 'emerald',
  },
  AWAITING_PAYMENT: {
    status: 'AWAITING_PAYMENT',
    label: 'Chờ chuyển khoản',
    description: 'Đã chọn trả trước',
    tone: 'amber',
  },
  PAYMENT_REPORTED: {
    status: 'PAYMENT_REPORTED',
    label: 'Chờ đối soát',
    description: 'Khách báo đã chuyển tiền, chưa xác nhận',
    tone: 'violet',
  },
  PRINTING: {
    status: 'PRINTING',
    label: 'Đang in',
    description: 'Đã đối soát hoặc khách đã tới tiệm',
    tone: 'blue',
  },
  READY_FOR_PICKUP: {
    status: 'READY_FOR_PICKUP',
    label: 'Sẵn sàng đến lấy',
    description: 'Đã in xong',
    tone: 'emerald',
  },
  RESERVED_AT_SHOP: {
    status: 'RESERVED_AT_SHOP',
    label: 'Giữ file tại tiệm',
    description: 'Chưa in, giữ file đến hạn',
    tone: 'violet',
  },
  COMPLETED: {
    status: 'COMPLETED',
    label: 'Hoàn tất',
    description: 'Đã giao ảnh và thanh toán',
    tone: 'emerald',
  },
  CANCELLED: {
    status: 'CANCELLED',
    label: 'Đã hủy',
    description: 'Kết thúc do tiệm xử lý',
    tone: 'slate',
  },
  EXPIRED: {
    status: 'EXPIRED',
    label: 'Đã hết hạn',
    description: 'Quá hạn theo chính sách giữ file',
    tone: 'rose',
  },
};

export const ALLOWED_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  PENDING_REVIEW: ['NEEDS_REVISION', 'APPROVED_WAITING_CONFIRM', 'CANCELLED'],
  NEEDS_REVISION: ['PENDING_REVIEW', 'EXPIRED', 'CANCELLED'],
  APPROVED_WAITING_CONFIRM: [
    'AWAITING_PAYMENT',
    'RESERVED_AT_SHOP',
    'EXPIRED',
    'CANCELLED',
  ],
  AWAITING_PAYMENT: ['PAYMENT_REPORTED', 'PRINTING', 'EXPIRED', 'CANCELLED'],
  PAYMENT_REPORTED: ['PRINTING', 'CANCELLED'],
  RESERVED_AT_SHOP: ['PRINTING', 'COMPLETED', 'EXPIRED', 'CANCELLED'],
  PRINTING: ['READY_FOR_PICKUP', 'COMPLETED'],
  READY_FOR_PICKUP: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
  EXPIRED: [],
};

const ALL_ORDER_STATUSES: readonly OrderStatus[] = [
  'PENDING_REVIEW',
  'NEEDS_REVISION',
  'APPROVED_WAITING_CONFIRM',
  'AWAITING_PAYMENT',
  'PAYMENT_REPORTED',
  'PRINTING',
  'READY_FOR_PICKUP',
  'RESERVED_AT_SHOP',
  'COMPLETED',
  'CANCELLED',
  'EXPIRED',
];

export const STAFF_STATUS_TABS: readonly StaffTabDefinition[] = [
  {
    key: 'pending',
    label: 'Chờ duyệt',
    statuses: ['PENDING_REVIEW'],
  },
  {
    key: 'payment',
    label: 'Chờ xác nhận tiền',
    statuses: ['AWAITING_PAYMENT', 'PAYMENT_REPORTED'],
  },
  {
    key: 'printing',
    label: 'Đang in / Chờ lấy',
    statuses: ['PRINTING', 'READY_FOR_PICKUP'],
  },
  {
    key: 'reserved',
    label: 'Đến tiệm in',
    statuses: ['RESERVED_AT_SHOP'],
  },
  {
    key: 'all',
    label: 'Tất cả',
    statuses: ALL_ORDER_STATUSES,
  },
];

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function assertTransition(from: OrderStatus, to: OrderStatus): void {
  if (!canTransition(from, to)) {
    throw new Error(`Không thể chuyển trạng thái đơn từ ${from} sang ${to}.`);
  }
}
