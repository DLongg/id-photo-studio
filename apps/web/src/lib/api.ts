import type {
  ApiErrorDTO,
  BackgroundColor,
  ClientPhotoWarning,
  DeliveryMode,
  IssueTagCode,
  OrderDetailDTO,
  OrderStatus,
  PublicConfigDTO,
  ReviewDecision,
  ShopSettings,
  StaffOrdersListDTO,
  StaffTabKey,
  StaffUserDTO,
} from '@id-photo/shared';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') || '';

export const STAFF_TOKEN_KEY = 'idphoto_staff_token';
export const RECENT_ORDERS_KEY = 'idphoto_recent_orders';

export class ApiError extends Error {
  status: number;
  code: string;
  details?: Record<string, unknown>;

  constructor(status: number, code: string, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface CustomerAuth {
  token?: string;
  phone?: string;
}

export interface RecentOrderEntry {
  orderCode: string;
  token?: string;
  phone?: string;
  photoSpecCode?: string;
  createdAt: string;
}

export interface CreateOrderResponse extends OrderDetailDTO {
  trackingToken: string;
}

export function getStaffToken(): string | null {
  try {
    return localStorage.getItem(STAFF_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStaffToken(token: string | null): void {
  conditionalCache.clear();
  try {
    if (token) {
      localStorage.setItem(STAFF_TOKEN_KEY, token);
    } else {
      localStorage.removeItem(STAFF_TOKEN_KEY);
    }
  } catch {
    // Ignore storage quota / private mode issues
  }
}

export function getRecentOrders(): RecentOrderEntry[] {
  try {
    const raw = localStorage.getItem(RECENT_ORDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveRecentOrder(entry: RecentOrderEntry): void {
  try {
    const existing = getRecentOrders().filter(
      (item) => item.orderCode.toUpperCase() !== entry.orderCode.toUpperCase()
    );
    const previous = getRecentOrders().find((item) => item.orderCode.toUpperCase() === entry.orderCode.toUpperCase());
    const next = [{ ...entry, token: entry.token ?? previous?.token, phone: entry.phone ?? previous?.phone }, ...existing].slice(0, 10);
    localStorage.setItem(RECENT_ORDERS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage issues
  }
}

export function resolveMediaUrl(url: string | null | undefined): string {
  if (!url) return '';
  if (/^https?:\/\//i.test(url) || url.startsWith('blob:') || url.startsWith('data:')) {
    return url;
  }
  return `${API_BASE}${url}`;
}

function buildCustomerQuery(auth: CustomerAuth): string {
  const params = new URLSearchParams();
  if (auth.token) {
    params.set('token', auth.token);
  } else if (auth.phone) {
    params.set('phone', auth.phone.trim());
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

function fallbackErrorMessage(status: number): string {
  switch (status) {
    case 400:
      return 'Thông tin gửi lên chưa hợp lệ. Vui lòng kiểm tra lại.';
    case 401:
      return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
    case 403:
      return 'Bạn không có quyền thực hiện thao tác này hoặc thông tin tra cứu không khớp.';
    case 404:
      return 'Không tìm thấy đơn hàng hoặc tệp ảnh.';
    case 409:
      return 'Trạng thái đơn hàng đã thay đổi. Vui lòng tải lại trang.';
    case 413:
      return 'Tệp ảnh vượt quá dung lượng cho phép.';
    case 415:
      return 'Định dạng ảnh không được hỗ trợ. Vui lòng dùng JPG, PNG hoặc WebP.';
    case 429:
      return 'Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.';
    default:
      return 'Có lỗi kết nối máy chủ. Vui lòng thử lại.';
  }
}

async function parseErrorResponse(res: Response): Promise<ApiError> {
  try {
    const data = (await res.json()) as Partial<ApiErrorDTO>;
    if (data?.error?.message) {
      return new ApiError(
        res.status,
        data.error.code || 'API_ERROR',
        data.error.message,
        data.error.details
      );
    }
  } catch {
    // Non-JSON response
  }
  return new ApiError(res.status, `HTTP_${res.status}`, fallbackErrorMessage(res.status));
}

const conditionalCache = new Map<string, { etag: string; data: unknown }>();

async function requestJson<T>(
  path: string,
  options: RequestInit & { requireStaffAuth?: boolean; conditional?: boolean } = {}
): Promise<T> {
  const { requireStaffAuth, conditional, headers: customHeaders, ...rest } = options;
  const headers = new Headers(customHeaders);

  if (requireStaffAuth) {
    const token = getStaffToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  if (rest.body && !(rest.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const cacheKey = conditional ? `${headers.get('Authorization') ?? ''}:${path}` : undefined;
  const cached = cacheKey ? conditionalCache.get(cacheKey) : undefined;
  if (cached) headers.set('If-None-Match', cached.etag);

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, { ...rest, headers, cache: 'no-store' });
  } catch (error) {
    if (rest.signal?.aborted) throw error;
    throw new ApiError(0, 'NETWORK_ERROR', 'Không thể kết nối đến máy chủ. Vui lòng kiểm tra mạng.');
  }

  if (res.status === 304 && cached) return cached.data as T;
  if (!res.ok) {
    if (cacheKey && [401, 403, 404].includes(res.status)) conditionalCache.delete(cacheKey);
    const err = await parseErrorResponse(res);
    if (requireStaffAuth && res.status === 401) {
      setStaffToken(null);
    }
    throw err;
  }

  const data = (await res.json()) as T;
  if (cacheKey && !rest.signal?.aborted) {
    const etag = res.headers.get('ETag');
    conditionalCache.delete(cacheKey);
    if (etag) {
      conditionalCache.set(cacheKey, { etag, data });
      if (conditionalCache.size > 32) conditionalCache.delete(conditionalCache.keys().next().value!);
    }
  }
  return data;
}

export function getPublicConfig(): Promise<PublicConfigDTO> {
  return requestJson<PublicConfigDTO>('/api/v1/public/config');
}

export interface CreateOrderPayload {
  original: File;
  thumbnail: File;
  width: number;
  height: number;
  clientWarnings: ClientPhotoWarning[];
  customerPhone: string;
  customerName?: string;
  customerEmail?: string;
  photoSpecCode: string;
  backgroundColor: BackgroundColor;
  quantity: number;
}

export function createOrder(payload: CreateOrderPayload): Promise<CreateOrderResponse> {
  const form = new FormData();
  form.append('original', payload.original);
  form.append('thumbnail', payload.thumbnail);
  form.append('width', String(payload.width));
  form.append('height', String(payload.height));
  form.append('clientWarningsJson', JSON.stringify(payload.clientWarnings));
  form.append('customerPhone', payload.customerPhone.trim());
  if (payload.customerName?.trim()) {
    form.append('customerName', payload.customerName.trim());
  }
  if (payload.customerEmail?.trim()) {
    form.append('customerEmail', payload.customerEmail.trim());
  }
  form.append('photoSpecCode', payload.photoSpecCode);
  form.append('backgroundColor', payload.backgroundColor);
  form.append('quantity', String(payload.quantity));

  return requestJson<CreateOrderResponse>('/api/v1/orders', {
    method: 'POST',
    body: form,
  });
}

export function getCustomerOrder(code: string, auth: CustomerAuth, signal?: AbortSignal): Promise<OrderDetailDTO> {
  const encoded = encodeURIComponent(code.trim().toUpperCase());
  return requestJson<OrderDetailDTO>(`/api/v1/orders/${encoded}${buildCustomerQuery(auth)}`, { conditional: true, signal });
}

export interface UploadRevisionPayload {
  original: File;
  thumbnail: File;
  width: number;
  height: number;
  clientWarnings: ClientPhotoWarning[];
}

export function uploadOrderRevision(
  code: string,
  auth: CustomerAuth,
  payload: UploadRevisionPayload
): Promise<OrderDetailDTO> {
  const encoded = encodeURIComponent(code.trim().toUpperCase());
  const form = new FormData();
  form.append('original', payload.original);
  form.append('thumbnail', payload.thumbnail);
  form.append('width', String(payload.width));
  form.append('height', String(payload.height));
  form.append('clientWarningsJson', JSON.stringify(payload.clientWarnings));

  return requestJson<OrderDetailDTO>(`/api/v1/orders/${encoded}/photos${buildCustomerQuery(auth)}`, {
    method: 'POST',
    body: form,
  });
}

export function confirmCustomerOrder(
  code: string,
  auth: CustomerAuth,
  body: {
    disclaimerAccepted: boolean;
    approvedVersionId: string;
    deliveryMode: DeliveryMode;
  }
): Promise<OrderDetailDTO> {
  const encoded = encodeURIComponent(code.trim().toUpperCase());
  return requestJson<OrderDetailDTO>(`/api/v1/orders/${encoded}/confirm${buildCustomerQuery(auth)}`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function reportCustomerPayment(code: string, auth: CustomerAuth): Promise<OrderDetailDTO> {
  const encoded = encodeURIComponent(code.trim().toUpperCase());
  return requestJson<OrderDetailDTO>(
    `/api/v1/orders/${encoded}/payment-report${buildCustomerQuery(auth)}`,
    {
      method: 'POST',
      body: JSON.stringify({}),
    }
  );
}

// Staff / Admin endpoints

export function staffLogin(
  username: string,
  password: string
): Promise<{ token: string; staff: StaffUserDTO }> {
  return requestJson<{ token: string; staff: StaffUserDTO }>('/api/v1/staff/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: username.trim(), password }),
  });
}

export function getStaffMe(): Promise<StaffUserDTO> {
  return requestJson<StaffUserDTO>('/api/v1/staff/auth/me', {
    requireStaffAuth: true,
  });
}

export function getStaffOrders(params: {
  group?: StaffTabKey;
  status?: OrderStatus;
  q?: string;
  page?: number;
  limit?: number;
  sort?: 'oldest' | 'newest';
}, signal?: AbortSignal): Promise<StaffOrdersListDTO> {
  const qs = new URLSearchParams();
  if (params.group) qs.set('group', params.group);
  if (params.status) qs.set('status', params.status);
  if (params.q?.trim()) qs.set('q', params.q.trim());
  if (params.page) qs.set('page', String(params.page));
  if (params.limit) qs.set('limit', String(params.limit));
  if (params.sort) qs.set('sort', params.sort);

  const query = qs.toString();
  return requestJson<StaffOrdersListDTO>(`/api/v1/staff/orders${query ? `?${query}` : ''}`, {
    requireStaffAuth: true, conditional: true, signal,
  });
}

export function getStaffOrder(id: string, signal?: AbortSignal): Promise<OrderDetailDTO> {
  return requestJson<OrderDetailDTO>(`/api/v1/staff/orders/${encodeURIComponent(id)}`, {
    requireStaffAuth: true, conditional: true, signal,
  });
}

export function submitStaffReview(
  id: string,
  body: {
    photoVersionId: string;
    decision: ReviewDecision;
    issueTags: IssueTagCode[];
    comment?: string;
  }
): Promise<OrderDetailDTO> {
  return requestJson<OrderDetailDTO>(`/api/v1/staff/orders/${encodeURIComponent(id)}/review`, {
    method: 'POST',
    requireStaffAuth: true,
    body: JSON.stringify(body),
  });
}

export function confirmStaffPayment(id: string): Promise<OrderDetailDTO> {
  return requestJson<OrderDetailDTO>(
    `/api/v1/staff/orders/${encodeURIComponent(id)}/confirm-payment`,
    {
      method: 'POST',
      requireStaffAuth: true,
      body: JSON.stringify({}),
    }
  );
}

export function patchStaffOrderStatus(id: string, status: OrderStatus): Promise<OrderDetailDTO> {
  return requestJson<OrderDetailDTO>(`/api/v1/staff/orders/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    requireStaffAuth: true,
    body: JSON.stringify({ status }),
  });
}

export async function downloadStaffPrintPhoto(
  id: string,
  versionId?: string
): Promise<{ blob: Blob; filename: string }> {
  const token = getStaffToken();
  const qs = versionId ? `?versionId=${encodeURIComponent(versionId)}` : '';
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api/v1/staff/orders/${encodeURIComponent(id)}/download${qs}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Không thể tải ảnh in. Vui lòng kiểm tra kết nối.');
  }

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  const disposition = res.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename\*?=(?:UTF-8''|")?([^";]+)/i);
  const filename = match ? decodeURIComponent(match[1].replace(/"/g, '')) : `id-photo-${id}.jpg`;
  const blob = await res.blob();
  return { blob, filename };
}

export function getStaffSettings(): Promise<ShopSettings> {
  return requestJson<ShopSettings>('/api/v1/staff/settings', {
    requireStaffAuth: true,
  });
}

export function updateStaffSettings(settings: ShopSettings): Promise<ShopSettings> {
  return requestJson<ShopSettings>('/api/v1/staff/settings', {
    method: 'PUT',
    requireStaffAuth: true,
    body: JSON.stringify(settings),
  });
}

export function runStaffMaintenanceCleanup(): Promise<{
  expiredOrders: number;
  purgedOrders: number;
}> {
  return requestJson<{ expiredOrders: number; purgedOrders: number }>(
    '/api/v1/staff/maintenance/cleanup',
    {
      method: 'POST',
      requireStaffAuth: true,
      body: JSON.stringify({}),
    }
  );
}
