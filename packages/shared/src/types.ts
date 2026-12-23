export type OrderStatus =
  | 'PENDING_REVIEW'
  | 'NEEDS_REVISION'
  | 'APPROVED_WAITING_CONFIRM'
  | 'AWAITING_PAYMENT'
  | 'PAYMENT_REPORTED'
  | 'PRINTING'
  | 'READY_FOR_PICKUP'
  | 'RESERVED_AT_SHOP'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'EXPIRED';

export type DeliveryMode = 'PREPAY_PRINT_NOW' | 'PAY_AT_SHOP';

export type BackgroundColor = 'WHITE' | 'BLUE' | 'ORIGINAL';

export type IssueTagCode =
  | 'LOW_RESOLUTION'
  | 'BAD_LIGHTING'
  | 'UNEVEN_BACKGROUND'
  | 'WRONG_ASPECT_RATIO'
  | 'TILTED_POSE'
  | 'COVERED_EARS_FOREHEAD'
  | 'UNSUITABLE_ATTIRE'
  | 'OVER_EDITED';

export type StaffRole = 'admin' | 'photographer';

export type ActorType = 'CUSTOMER' | 'STAFF' | 'SYSTEM';

export type ReviewDecision = 'NEEDS_REVISION' | 'APPROVED';

export type StaffTabKey = 'pending' | 'payment' | 'printing' | 'reserved' | 'all';

export type ClientWarningCode = 'LOW_RESOLUTION' | 'WRONG_ASPECT_RATIO';

export type StatusTone = 'blue' | 'amber' | 'emerald' | 'violet' | 'slate' | 'rose';

export interface ClientPhotoWarning {
  code: ClientWarningCode;
  message: string;
}

export interface IssueTagDefinition {
  code: IssueTagCode;
  label: string;
  promptSnippet: string;
}

export interface VietQrBank {
  code: string;
  name: string;
  shortName: string;
}

export interface PhotoSpec {
  code: string;
  label: string;
  widthMm: number;
  heightMm: number;
  ratioWidth: number;
  ratioHeight: number;
  minShortEdgePx: number;
  requiredBg: BackgroundColor | null;
  unitPrice: number;
  photosPerSheet: number;
}

export interface ShopSettings {
  shopName: string;
  tagline: string;
  address: string;
  openHours: string;
  phone: string;
  zaloUrl: string;
  facebookUrl: string;
  bankCode: string;
  bankName: string;
  bankAccountNo: string;
  bankAccountName: string;
  maxRevisions: number;
  holdDays: number;
  cleanupCompletedAfterDays: number;
  photoSpecs: PhotoSpec[];
}

export interface ShopPickupInfo {
  shopName: string;
  address: string;
  openHours: string;
  phone: string;
  zaloUrl: string;
  facebookUrl: string;
}

export interface VietQrInfo {
  bankCode: string;
  bankName: string;
  accountNo: string;
  accountName: string;
  amount: number;
  orderCode: string;
  transferContent: string;
  qrImageUrl: string;
}

export interface OrderStatusMeta {
  status: OrderStatus;
  label: string;
  description: string;
  tone: StatusTone;
}

export interface StaffTabDefinition {
  key: StaffTabKey;
  label: string;
  statuses: readonly OrderStatus[];
}

export interface PhotoVersionDTO {
  id: string;
  versionNumber: number;
  width: number;
  height: number;
  fileSize: number;
  mimeType: string;
  clientWarnings: ClientPhotoWarning[];
  createdAt: string;
  thumbUrl: string | null;
  originalUrl?: string | null;
}

export interface OrderReviewDTO {
  id: string;
  photoVersionId: string;
  decision: ReviewDecision;
  issueTags: IssueTagCode[];
  comment: string | null;
  generatedPrompt: string | null;
  createdAt: string;
  staffDisplayName?: string | null;
}

export interface OrderEventDTO {
  id: string;
  eventType: string;
  actorType: ActorType;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface OrderSummaryDTO {
  id: string;
  orderCode: string;
  customerName: string | null;
  customerNote: string | null;
  customerPhoneMasked: string;
  photoSpecCode: string;
  photoSpecLabel: string;
  backgroundColor: BackgroundColor;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  status: OrderStatus;
  deliveryMode: DeliveryMode | null;
  revisionCount: number;
  maxRevisions: number;
  versionCount: number;
  thumbUrl: string | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OrderDetailDTO {
  id?: string;
  orderCode: string;
  trackingToken?: string;
  customerName: string | null;
  customerNote: string | null;
  customerPhone?: string;
  customerPhoneMasked: string;
  customerEmail?: string | null;
  photoSpecCode: string;
  photoSpecLabel: string;
  photoSpec?: PhotoSpec;
  backgroundColor: BackgroundColor;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  status: OrderStatus;
  deliveryMode: DeliveryMode | null;
  revisionCount: number;
  maxRevisions: number;
  approvedVersionId: string | null;
  disclaimerAcceptedAt: string | null;
  paymentConfirmedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
  versions: PhotoVersionDTO[];
  reviews: OrderReviewDTO[];
  events: OrderEventDTO[];
  vietQr?: VietQrInfo | null;
  shopInfo?: ShopPickupInfo;
  canDownloadPrint?: boolean;
}

export interface PublicConfigDTO {
  shopName: string;
  tagline: string;
  address: string;
  openHours: string;
  phone: string;
  zaloUrl: string;
  facebookUrl: string;
  holdDays: number;
  maxRevisions: number;
  photoSpecs: PhotoSpec[];
  issueTags: IssueTagDefinition[];
  backgroundColors: Record<BackgroundColor, string>;
  banks: VietQrBank[];
  quickCaptureTips: string[];
  uploadGentleHint: string;
  disclaimerText: string;
  faceLockSentence: string;
  maxOriginalFileSize: number;
  hasPaymentConfig: boolean;
}

export interface StaffUserDTO {
  id: string;
  username: string;
  displayName: string;
  role: StaffRole;
}

export interface StaffOrdersListDTO {
  items: OrderSummaryDTO[];
  pagination: {
    page: number;
    limit: number;
    total: number;
  };
  counts: Record<StaffTabKey, number>;
}

export interface ApiErrorDTO {
  error: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
}
