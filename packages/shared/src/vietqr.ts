import type { VietQrBank, VietQrInfo } from './types.js';

export const VIETQR_BANKS: readonly VietQrBank[] = [
  { code: 'VCB', name: 'Ngân hàng TMCP Ngoại thương Việt Nam', shortName: 'Vietcombank' },
  { code: 'TCB', name: 'Ngân hàng TMCP Kỹ thương Việt Nam', shortName: 'Techcombank' },
  { code: 'MB', name: 'Ngân hàng TMCP Quân đội', shortName: 'MB Bank' },
  { code: 'ACB', name: 'Ngân hàng TMCP Á Châu', shortName: 'ACB' },
  { code: 'BIDV', name: 'Ngân hàng TMCP Đầu tư và Phát triển Việt Nam', shortName: 'BIDV' },
  { code: 'ICB', name: 'Ngân hàng TMCP Công thương Việt Nam', shortName: 'VietinBank' },
  { code: 'VPB', name: 'Ngân hàng TMCP Việt Nam Thịnh Vượng', shortName: 'VPBank' },
  { code: 'TPB', name: 'Ngân hàng TMCP Tiên Phong', shortName: 'TPBank' },
  { code: 'STB', name: 'Ngân hàng TMCP Sài Gòn Thương Tín', shortName: 'Sacombank' },
  { code: 'VIB', name: 'Ngân hàng TMCP Quốc tế Việt Nam', shortName: 'VIB' },
  { code: 'SHB', name: 'Ngân hàng TMCP Sài Gòn - Hà Nội', shortName: 'SHB' },
  { code: 'HDB', name: 'Ngân hàng TMCP Phát triển TP.HCM', shortName: 'HDBank' },
  { code: 'OCB', name: 'Ngân hàng TMCP Phương Đông', shortName: 'OCB' },
  { code: 'MSB', name: 'Ngân hàng TMCP Hàng Hải Việt Nam', shortName: 'MSB' },
  { code: 'VBA', name: 'Ngân hàng Nông nghiệp và Phát triển Nông thôn Việt Nam', shortName: 'Agribank' },
  { code: 'CAKE', name: 'Ngân hàng số CAKE by VPBank', shortName: 'CAKE' },
  { code: 'TIMO', name: 'Ngân hàng số Timo by BVBank', shortName: 'Timo' },
];

export interface BuildVietQrInput {
  bankCode: string;
  bankName?: string;
  accountNo: string;
  accountName: string;
  amount: number;
  orderCode: string;
  template?: 'compact' | 'compact2' | 'qr_only' | 'print';
}

export function buildVietQrInfo(input: BuildVietQrInput): VietQrInfo {
  const bankCode = input.bankCode.trim().toUpperCase();
  const accountNo = input.accountNo.replace(/\s+/g, '');
  const accountName = input.accountName.trim();
  const matchedBank = VIETQR_BANKS.find((bank) => bank.code === bankCode);
  const bankName = input.bankName?.trim() || matchedBank?.shortName || bankCode;
  const amount = Math.max(0, Math.round(input.amount));
  const orderCode = input.orderCode.trim();
  const transferContent = `IDPHOTO ${orderCode}`;
  const template = input.template ?? 'compact2';

  const params = new URLSearchParams({
    amount: String(amount),
    addInfo: transferContent,
    accountName,
  });

  const qrImageUrl = `https://img.vietqr.io/image/${encodeURIComponent(bankCode)}-${encodeURIComponent(accountNo)}-${template}.png?${params.toString()}`;

  return {
    bankCode,
    bankName,
    accountNo,
    accountName,
    amount,
    orderCode,
    transferContent,
    qrImageUrl,
  };
}

export function normalizePhone(raw: string): string {
  const cleaned = raw.trim().replace(/[\s.\-()]/g, '');
  if (cleaned.startsWith('+84')) {
    const rest = cleaned.slice(3);
    return rest.startsWith('0') ? rest : `0${rest}`;
  }
  if (cleaned.startsWith('84') && cleaned.length >= 10 && cleaned.length <= 12) {
    const rest = cleaned.slice(2);
    return rest.startsWith('0') ? rest : `0${rest}`;
  }
  return cleaned;
}

export function maskPhone(phone: string): string {
  const normalized = normalizePhone(phone);
  if (normalized.length < 7) {
    if (normalized.length <= 2) {
      return '***';
    }
    return `${'*'.repeat(normalized.length - 2)}${normalized.slice(-2)}`;
  }
  const head = normalized.slice(0, 3);
  const tail = normalized.slice(-3);
  const maskedCount = Math.max(3, normalized.length - 6);
  return `${head}${'*'.repeat(maskedCount)}${tail}`;
}
