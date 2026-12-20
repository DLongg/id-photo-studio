export function formatVnd(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `${new Intl.NumberFormat('vi-VN').format(safe)} đ`;
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${min} · ${formatShortDate(iso)}`;
}

export function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const diffMs = Date.now() - date.getTime();
  if (diffMs < 0) return formatShortDate(iso);

  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) return 'Vừa xong';
  if (minutes < 60) return `${minutes} phút trước`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} giờ trước`;

  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} ngày trước`;

  return formatShortDate(iso);
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1).replace('.', ',')} MB`;
}

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

const COMMON_RATIOS: Array<{ w: number; h: number }> = [
  { w: 1, h: 1 },
  { w: 2, h: 3 },
  { w: 3, h: 4 },
  { w: 4, h: 5 },
  { w: 3, h: 2 },
  { w: 4, h: 3 },
  { w: 16, h: 9 },
  { w: 9, h: 16 },
];

export function formatRatio(width: number, height: number): string {
  if (!width || !height) return '—';
  const actual = width / height;
  for (const r of COMMON_RATIOS) {
    const target = r.w / r.h;
    if (Math.abs(actual - target) / target <= 0.025) {
      return `${r.w}:${r.h}`;
    }
  }
  const d = gcd(width, height);
  const rw = Math.round(width / d);
  const rh = Math.round(height / d);
  if (rw <= 20 && rh <= 20) {
    return `${rw}:${rh}`;
  }
  if (width >= height) {
    return `${(width / height).toFixed(2).replace(/\.00$/, '')}:1`;
  }
  return `1:${(height / width).toFixed(2).replace(/\.00$/, '')}`;
}

export function formatMimeShort(mimeType: string): string {
  switch (mimeType.toLowerCase()) {
    case 'image/jpeg':
    case 'image/jpg':
      return 'JPG';
    case 'image/png':
      return 'PNG';
    case 'image/webp':
      return 'WebP';
    default:
      return mimeType.replace('image/', '').toUpperCase() || 'IMG';
  }
}

export function formatSpecShort(code: string, label?: string): string {
  switch (code) {
    case '3X4':
      return '3×4';
    case '4X6':
      return '4×6';
    case '2X3':
      return '2×3';
    case 'PASSPORT_4X6':
      return 'Hộ chiếu 4×6';
    case 'VISA_US_5X5':
      return 'Visa Mỹ 5×5';
    default:
      return label || code;
  }
}
