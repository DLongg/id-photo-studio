import {
  DEFAULT_PHOTO_SPECS,
  buildVietQrInfo,
  maskPhone,
  type BackgroundColor,
  type ClientPhotoWarning,
  type DeliveryMode,
  type IssueTagCode,
  type OrderDetailDTO,
  type OrderEventDTO,
  type OrderReviewDTO,
  type OrderStatus,
  type OrderSummaryDTO,
  type PhotoSpec,
  type PhotoVersionDTO,
  type ReviewDecision,
  type ShopPickupInfo,
  type ShopSettings,
  type VietQrInfo,
} from "@id-photo/shared";
import type { OrderBundle } from "../db/repository.js";
import type { OrderRow } from "../db/schema.js";
import { buildSignedMediaUrl } from "./auth.js";

export function hasValidPaymentConfig(settings: ShopSettings): boolean {
  return Boolean(
    settings.bankCode.trim() &&
      settings.bankAccountNo.trim() &&
      settings.bankAccountName.trim()
  );
}

export function findPhotoSpec(
  settings: ShopSettings,
  code: string
): PhotoSpec | undefined {
  return (
    settings.photoSpecs.find((s) => s.code === code) ??
    DEFAULT_PHOTO_SPECS.find((s) => s.code === code)
  );
}

export function canDownloadOrderForPrint(
  order: OrderRow,
  isPurged: boolean
): boolean {
  if (isPurged) return false;
  if (!order.approvedVersionId) return false;
  if (order.status === "EXPIRED" || order.status === "CANCELLED") return false;

  if (order.deliveryMode === "PREPAY_PRINT_NOW") {
    return Boolean(order.paymentConfirmedAt);
  }

  if (order.deliveryMode === "PAY_AT_SHOP") {
    return (
      order.status === "PRINTING" ||
      order.status === "READY_FOR_PICKUP" ||
      order.status === "COMPLETED"
    );
  }

  return false;
}

function safeParseJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function buildShopPickupInfo(settings: ShopSettings): ShopPickupInfo {
  return {
    shopName: settings.shopName,
    address: settings.address,
    openHours: settings.openHours,
    phone: settings.phone,
    zaloUrl: settings.zaloUrl,
    facebookUrl: settings.facebookUrl,
  };
}

export async function toOrderDetailDTO(
  bundle: OrderBundle,
  settings: ShopSettings,
  mediaSignSecret: string,
  options: {
    audience: "customer" | "staff";
    includeTrackingToken?: boolean;
  }
): Promise<OrderDetailDTO> {
  const { order, versions, reviews, events } = bundle;
  const isStaff = options.audience === "staff";
  const isPurged = events.some((e) => e.eventType === "R2_PURGED");

  const matchedSpec = findPhotoSpec(settings, order.photoSpecCode);

  const versionDtos: PhotoVersionDTO[] = await Promise.all(
    versions.map(async (v) => {
      const thumbUrl = isPurged
        ? null
        : await buildSignedMediaUrl(v.thumbR2Key, mediaSignSecret);
      const base: PhotoVersionDTO = {
        id: v.id,
        versionNumber: v.versionNumber,
        width: v.width,
        height: v.height,
        fileSize: v.fileSize,
        mimeType: v.mimeType,
        clientWarnings: safeParseJson<ClientPhotoWarning[]>(
          v.clientWarningsJson,
          []
        ),
        createdAt: v.createdAt,
        thumbUrl,
      };
      if (isStaff) {
        base.originalUrl = isPurged
          ? null
          : await buildSignedMediaUrl(v.originalR2Key, mediaSignSecret);
      }
      return base;
    })
  );

  const reviewDtos: OrderReviewDTO[] = reviews.map((r) => {
    const dto: OrderReviewDTO = {
      id: r.id,
      photoVersionId: r.photoVersionId,
      decision: r.decision as ReviewDecision,
      issueTags: safeParseJson<IssueTagCode[]>(r.issueTagsJson, []),
      comment: r.comment,
      generatedPrompt: r.generatedPrompt,
      createdAt: r.createdAt,
    };
    if (isStaff) {
      dto.staffDisplayName = r.staffDisplayName;
    }
    return dto;
  });

  const eventDtos: OrderEventDTO[] = events.map((e) => ({
    id: e.id,
    eventType: e.eventType,
    actorType: e.actorType as OrderEventDTO["actorType"],
    payload: safeParseJson<Record<string, unknown>>(e.payloadJson, {}),
    createdAt: e.createdAt,
  }));

  let vietQr: VietQrInfo | null = null;
  if (
    order.deliveryMode === "PREPAY_PRINT_NOW" &&
    hasValidPaymentConfig(settings)
  ) {
    vietQr = buildVietQrInfo({
      bankCode: settings.bankCode,
      bankName: settings.bankName,
      accountNo: settings.bankAccountNo,
      accountName: settings.bankAccountName,
      amount: order.totalPrice,
      orderCode: order.orderCode,
    });
  }

  const dto: OrderDetailDTO = {
    orderCode: order.orderCode,
    customerName: order.customerName,
    customerNote: order.customerNote,
    customerPhoneMasked: maskPhone(order.customerPhone),
    photoSpecCode: order.photoSpecCode,
    photoSpecLabel: matchedSpec?.label ?? order.photoSpecCode,
    photoSpec: matchedSpec,
    backgroundColor: order.backgroundColor as BackgroundColor,
    quantity: order.quantity,
    unitPrice: order.unitPrice,
    totalPrice: order.totalPrice,
    status: order.status as OrderStatus,
    deliveryMode: order.deliveryMode as DeliveryMode | null,
    revisionCount: order.revisionCount,
    maxRevisions: order.maxRevisions,
    approvedVersionId: order.approvedVersionId,
    disclaimerAcceptedAt: order.disclaimerAcceptedAt,
    paymentConfirmedAt: order.paymentConfirmedAt,
    expiresAt: order.expiresAt,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    versions: versionDtos,
    reviews: reviewDtos,
    events: eventDtos,
    vietQr,
    shopInfo: buildShopPickupInfo(settings),
  };

  if (options.includeTrackingToken && !isStaff) {
    dto.trackingToken = order.trackingToken;
  }

  if (isStaff) {
    dto.id = order.id;
    dto.customerPhone = order.customerPhone;
    dto.customerEmail = order.customerEmail;
    dto.canDownloadPrint = canDownloadOrderForPrint(order, isPurged);
  }

  return dto;
}

export async function toOrderSummaryDTO(
  row: {
    order: OrderRow;
    versionCount: number;
    latestThumbR2Key: string | null;
    isPurged: boolean;
  },
  settings: ShopSettings,
  mediaSignSecret: string
): Promise<OrderSummaryDTO> {
  const { order, versionCount, latestThumbR2Key, isPurged } = row;
  const matchedSpec = findPhotoSpec(settings, order.photoSpecCode);
  const thumbUrl =
    !isPurged && latestThumbR2Key
      ? await buildSignedMediaUrl(latestThumbR2Key, mediaSignSecret)
      : null;

  return {
    id: order.id,
    orderCode: order.orderCode,
    customerName: order.customerName,
    customerNote: order.customerNote,
    customerPhoneMasked: maskPhone(order.customerPhone),
    photoSpecCode: order.photoSpecCode,
    photoSpecLabel: matchedSpec?.label ?? order.photoSpecCode,
    backgroundColor: order.backgroundColor as BackgroundColor,
    quantity: order.quantity,
    unitPrice: order.unitPrice,
    totalPrice: order.totalPrice,
    status: order.status as OrderStatus,
    deliveryMode: order.deliveryMode as DeliveryMode | null,
    revisionCount: order.revisionCount,
    maxRevisions: order.maxRevisions,
    versionCount,
    thumbUrl,
    expiresAt: order.expiresAt,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  };
}
