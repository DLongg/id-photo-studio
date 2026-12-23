import {
  and,
  asc,
  desc,
  eq,
  inArray,
  lte,
  sql,
  type SQL,
} from "drizzle-orm";
import {
  DEFAULT_SHOP_SETTINGS,
  STAFF_STATUS_TABS,
  normalizePhone,
  type ActorType,
  type BackgroundColor,
  type ClientPhotoWarning,
  type DeliveryMode,
  type IssueTagCode,
  type OrderStatus,
  type ReviewDecision,
  type ShopSettings,
  type StaffTabKey,
} from "@id-photo/shared";
import type { Database } from "./client.js";
import {
  orderEvents,
  orderPhotoVersions,
  orderReviews,
  orders,
  shopSettings,
  staffUsers,
  type OrderEventRow,
  type OrderPhotoVersionRow,
  type OrderReviewRow,
  type OrderRow,
  type StaffUserRow,
} from "./schema.js";
import { AppError } from "../lib/errors.js";
import { generateId } from "../lib/id.js";

const SHOP_SETTINGS_KEY = "shop";
const ORDER_CODE_SEQ_KEY = "order_code_seq";
const ORDER_CODE_START = 100;

export async function allocateNextOrderCode(db: Database, nowIso: string): Promise<string> {
  const row = await db.get<{ nextCode: number }>(sql`
    INSERT INTO shop_settings (key, value_json, updated_at)
    VALUES (${ORDER_CODE_SEQ_KEY}, CAST(MAX(${ORDER_CODE_START}, COALESCE((
      SELECT MAX(CAST(order_code AS INTEGER)) + 1 FROM orders
      WHERE order_code GLOB '[0-9]*' AND order_code NOT GLOB '*[^0-9]*'
    ), ${ORDER_CODE_START})) AS TEXT), ${nowIso})
    ON CONFLICT(key) DO UPDATE SET
      value_json = CAST(MAX(COALESCE(CAST(shop_settings.value_json AS INTEGER), ${ORDER_CODE_START - 1}) + 1,
        CAST(excluded.value_json AS INTEGER)) AS TEXT),
      updated_at = excluded.updated_at
    RETURNING CAST(value_json AS INTEGER) AS nextCode
  `);
  if (!row || !Number.isInteger(row.nextCode) || row.nextCode < ORDER_CODE_START) {
    throw new AppError(500, "ORDER_CODE_GENERATION_FAILED", "Không thể tạo mã đơn hàng. Vui lòng thử lại.");
  }
  return String(row.nextCode);
}

export interface OrderReviewWithStaff extends OrderReviewRow {
  staffDisplayName: string | null;
}

export interface OrderBundle {
  order: OrderRow;
  versions: OrderPhotoVersionRow[];
  reviews: OrderReviewWithStaff[];
  events: OrderEventRow[];
}

export interface CreateOrderInput {
  id: string;
  orderCode: string;
  trackingToken: string;
  customerPhone: string;
  customerName: string;
  customerNote: string | null;
  customerEmail: string | null;
  photoSpecCode: string;
  backgroundColor: BackgroundColor;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  maxRevisions: number;
  version: {
    id: string;
    originalR2Key: string;
    thumbR2Key: string;
    width: number;
    height: number;
    fileSize: number;
    mimeType: string;
    clientWarnings: ClientPhotoWarning[];
  };
  nowIso: string;
}

export interface ResubmitPhotoInput {
  orderId: string;
  expectedRevisionCount: number;
  versionId: string;
  nextVersionNumber: number;
  originalR2Key: string;
  thumbR2Key: string;
  width: number;
  height: number;
  fileSize: number;
  mimeType: string;
  clientWarnings: ClientPhotoWarning[];
  nowIso: string;
}

export interface ReviewOrderInput {
  orderId: string;
  photoVersionId: string;
  versionNumber: number;
  staffId: string;
  decision: ReviewDecision;
  issueTags: IssueTagCode[];
  comment: string | null;
  generatedPrompt: string | null;
  nowIso: string;
}

export interface ConfirmOrderInput {
  orderId: string;
  approvedVersionId: string;
  deliveryMode: DeliveryMode;
  nextStatus: "AWAITING_PAYMENT" | "RESERVED_AT_SHOP";
  expiresAt: string;
  nowIso: string;
}

export interface ListStaffOrdersQuery {
  group: StaffTabKey;
  status?: OrderStatus;
  q?: string;
  sort?: "oldest" | "newest";
  page: number;
  limit: number;
}

export interface ListStaffOrdersResult {
  rows: Array<{
    order: OrderRow;
    versionCount: number;
    latestThumbR2Key: string | null;
    isPurged: boolean;
  }>;
  total: number;
  counts: Record<StaffTabKey, number>;
}

export async function findStaffByUsername(
  db: Database,
  username: string
): Promise<StaffUserRow | null> {
  const normalized = username.trim().toLowerCase();
  const rows = await db
    .select()
    .from(staffUsers)
    .where(eq(staffUsers.username, normalized))
    .limit(1);
  return rows[0] ?? null;
}

export async function findStaffById(
  db: Database,
  id: string
): Promise<StaffUserRow | null> {
  const rows = await db
    .select()
    .from(staffUsers)
    .where(eq(staffUsers.id, id))
    .limit(1);
  return rows[0] ?? null;
}

export async function getShopSettings(db: Database): Promise<ShopSettings> {
  const rows = await db
    .select()
    .from(shopSettings)
    .where(eq(shopSettings.key, SHOP_SETTINGS_KEY))
    .limit(1);

  if (!rows[0]) {
    return DEFAULT_SHOP_SETTINGS;
  }

  try {
    const parsed = JSON.parse(rows[0].valueJson) as ShopSettings;
    // Older rows did not configure Facebook. Keep it hidden rather than exposing a demo contact.
    return { ...DEFAULT_SHOP_SETTINGS, ...parsed, facebookUrl: parsed.facebookUrl ?? "" };
  } catch {
    return DEFAULT_SHOP_SETTINGS;
  }
}

export async function saveShopSettings(
  db: Database,
  settings: ShopSettings,
  nowIso: string = new Date().toISOString()
): Promise<ShopSettings> {
  const valueJson = JSON.stringify(settings);
  await db
    .insert(shopSettings)
    .values({
      key: SHOP_SETTINGS_KEY,
      valueJson,
      updatedAt: nowIso,
    })
    .onConflictDoUpdate({
      target: shopSettings.key,
      set: {
        valueJson,
        updatedAt: nowIso,
      },
    });
  return settings;
}

export async function findOrderByCode(
  db: Database,
  orderCode: string
): Promise<OrderRow | null> {
  const normalized = orderCode.trim().toUpperCase();
  const rows = await db
    .select()
    .from(orders)
    .where(eq(orders.orderCode, normalized))
    .limit(1);
  return rows[0] ?? null;
}

export async function findOrderById(
  db: Database,
  orderId: string
): Promise<OrderRow | null> {
  const rows = await db
    .select()
    .from(orders)
    .where(eq(orders.id, orderId))
    .limit(1);
  return rows[0] ?? null;
}

export async function getOrderPhotoVersions(
  db: Database,
  orderId: string
): Promise<OrderPhotoVersionRow[]> {
  return db
    .select()
    .from(orderPhotoVersions)
    .where(eq(orderPhotoVersions.orderId, orderId))
    .orderBy(asc(orderPhotoVersions.versionNumber));
}

export async function getOrderReviews(
  db: Database,
  orderId: string
): Promise<OrderReviewWithStaff[]> {
  const rows = await db
    .select({
      id: orderReviews.id,
      orderId: orderReviews.orderId,
      photoVersionId: orderReviews.photoVersionId,
      staffId: orderReviews.staffId,
      decision: orderReviews.decision,
      issueTagsJson: orderReviews.issueTagsJson,
      comment: orderReviews.comment,
      generatedPrompt: orderReviews.generatedPrompt,
      createdAt: orderReviews.createdAt,
      staffDisplayName: staffUsers.displayName,
    })
    .from(orderReviews)
    .leftJoin(staffUsers, eq(orderReviews.staffId, staffUsers.id))
    .where(eq(orderReviews.orderId, orderId))
    .orderBy(asc(orderReviews.createdAt));

  return rows;
}

export async function getOrderEvents(
  db: Database,
  orderId: string
): Promise<OrderEventRow[]> {
  return db
    .select()
    .from(orderEvents)
    .where(eq(orderEvents.orderId, orderId))
    .orderBy(asc(orderEvents.createdAt));
}

export async function getOrderBundleById(db: Database, orderId: string): Promise<OrderBundle | null> {
  const [orderRows, versions, reviewRows, events] = await db.batch([
    db.select().from(orders).where(eq(orders.id, orderId)).limit(1),
    db.select().from(orderPhotoVersions).where(eq(orderPhotoVersions.orderId, orderId))
      .orderBy(asc(orderPhotoVersions.versionNumber)),
    db.select({ review: orderReviews, staffDisplayName: staffUsers.displayName })
      .from(orderReviews).leftJoin(staffUsers, eq(orderReviews.staffId, staffUsers.id))
      .where(eq(orderReviews.orderId, orderId)).orderBy(asc(orderReviews.createdAt)),
    db.select().from(orderEvents).where(eq(orderEvents.orderId, orderId)).orderBy(asc(orderEvents.createdAt)),
  ]);
  const order = orderRows[0];
  if (!order) return null;
  return { order, versions, reviews: reviewRows.map(({ review, staffDisplayName }) => ({ ...review, staffDisplayName })), events };
}

// The local event rowid advances with every committed order mutation (including
// purge). Details scope it to one order; the queue also contains global counts.
export function getReadRevision(db: Database, orderId?: string) {
  return db.get<{ eventRevision: number; settingsRevision: string | null; orderExists: number }>(sql`
    SELECT ${orderId ? sql`EXISTS(SELECT 1 FROM orders WHERE id = ${orderId})` : 1} AS orderExists,
      coalesce((SELECT max(rowid) FROM order_events ${orderId ? sql`WHERE order_id = ${orderId}` : sql``}), 0) AS eventRevision,
      (SELECT updated_at FROM shop_settings WHERE key = ${SHOP_SETTINGS_KEY}) AS settingsRevision
  `);
}

export async function createOrderWithV1(
  db: Database,
  input: CreateOrderInput
): Promise<void> {
  const eventId = generateId();
  await db.batch([
    db.insert(orders).values({
      id: input.id,
      orderCode: input.orderCode,
      trackingToken: input.trackingToken,
      customerPhone: input.customerPhone,
      customerName: input.customerName,
      customerNote: input.customerNote,
      customerEmail: input.customerEmail,
      photoSpecCode: input.photoSpecCode,
      backgroundColor: input.backgroundColor,
      quantity: input.quantity,
      unitPrice: input.unitPrice,
      totalPrice: input.totalPrice,
      status: "PENDING_REVIEW",
      revisionCount: 0,
      maxRevisions: input.maxRevisions,
      deliveryMode: null,
      approvedVersionId: null,
      disclaimerAcceptedAt: null,
      paymentConfirmedAt: null,
      paymentConfirmedBy: null,
      expiresAt: null,
      createdAt: input.nowIso,
      updatedAt: input.nowIso,
    }),
    db.insert(orderPhotoVersions).values({
      id: input.version.id,
      orderId: input.id,
      versionNumber: 1,
      originalR2Key: input.version.originalR2Key,
      thumbR2Key: input.version.thumbR2Key,
      width: input.version.width,
      height: input.version.height,
      fileSize: input.version.fileSize,
      mimeType: input.version.mimeType,
      clientWarningsJson: JSON.stringify(input.version.clientWarnings),
      createdAt: input.nowIso,
    }),
    db.insert(orderEvents).values({
      id: eventId,
      orderId: input.id,
      actorType: "CUSTOMER",
      actorId: null,
      eventType: "ORDER_CREATED",
      payloadJson: JSON.stringify({
        versionNumber: 1,
        photoSpecCode: input.photoSpecCode,
        quantity: input.quantity,
        totalPrice: input.totalPrice,
      }),
      createdAt: input.nowIso,
    }),
  ]);
}

// Each conditional update and its dependent writes run on one D1 connection
// in one atomic batch. changes() gates each dependent insert on its predecessor.
function guardedEvent(db: Database, orderId: string, actorType: ActorType,
  actorId: string | null, type: string, payload: Record<string, unknown>, now: string) {
  return db.insert(orderEvents).select(sql`SELECT ${generateId()}, ${orderId}, ${actorType}, ${actorId}, ${type},
      ${JSON.stringify(payload)}, ${now} WHERE changes() = 1`);
}

function unexpired(nowIso: string) {
  return sql`(${orders.expiresAt} IS NULL OR ${orders.expiresAt} > ${nowIso})`;
}

export async function recordOrderResubmission(db: Database, input: ResubmitPhotoInput): Promise<boolean> {
  const [updated] = await db.batch([
    db.update(orders).set({ status: "PENDING_REVIEW", revisionCount: input.expectedRevisionCount + 1,
      expiresAt: null, updatedAt: input.nowIso }).where(and(
        eq(orders.id, input.orderId), eq(orders.status, "NEEDS_REVISION"),
        eq(orders.revisionCount, input.expectedRevisionCount),
        sql`${orders.revisionCount} < ${orders.maxRevisions}`, unexpired(input.nowIso),
      )).returning({ id: orders.id }),
    db.insert(orderPhotoVersions).select(sql`SELECT ${input.versionId}, ${input.orderId}, ${input.nextVersionNumber}, ${input.originalR2Key},
        ${input.thumbR2Key}, ${input.width}, ${input.height}, ${input.fileSize}, ${input.mimeType},
        ${JSON.stringify(input.clientWarnings)}, ${input.nowIso} WHERE changes() = 1`),
    guardedEvent(db, input.orderId, "CUSTOMER", null, "PHOTO_RESUBMITTED",
      { versionNumber: input.nextVersionNumber }, input.nowIso),
  ]);
  return updated.length === 1;
}

export async function recordStaffReview(db: Database, input: ReviewOrderInput): Promise<boolean> {
  const approved = input.decision === "APPROVED";
  const [updated] = await db.batch([
    db.update(orders).set({ status: approved ? "APPROVED_WAITING_CONFIRM" : "NEEDS_REVISION",
      approvedVersionId: approved ? input.photoVersionId : null, updatedAt: input.nowIso,
    }).where(and(eq(orders.id, input.orderId), eq(orders.status, "PENDING_REVIEW"),
      sql`${input.photoVersionId} = (SELECT id FROM order_photo_versions
        WHERE order_id = ${input.orderId} ORDER BY version_number DESC LIMIT 1)`
    )).returning({ id: orders.id }),
    db.insert(orderReviews).select(sql`SELECT ${generateId()}, ${input.orderId}, ${input.photoVersionId}, ${input.staffId},
        ${input.decision}, ${JSON.stringify(input.issueTags)}, ${input.comment},
        ${input.generatedPrompt}, ${input.nowIso} WHERE changes() = 1`),
    guardedEvent(db, input.orderId, "STAFF", input.staffId, approved ? "PHOTO_APPROVED" : "REVISION_REQUESTED",
      { photoVersionId: input.photoVersionId, versionNumber: input.versionNumber, issueTags: input.issueTags }, input.nowIso),
  ]);
  return updated.length === 1;
}

export async function recordOrderConfirm(db: Database, input: ConfirmOrderInput): Promise<boolean> {
  const [updated] = await db.batch([
    db.update(orders).set({ status: input.nextStatus, deliveryMode: input.deliveryMode,
      disclaimerAcceptedAt: input.nowIso, expiresAt: input.expiresAt, updatedAt: input.nowIso,
    }).where(and(eq(orders.id, input.orderId), eq(orders.status, "APPROVED_WAITING_CONFIRM"),
      eq(orders.approvedVersionId, input.approvedVersionId), unexpired(input.nowIso),
    )).returning({ id: orders.id }),
    guardedEvent(db, input.orderId, "CUSTOMER", null, "ORDER_CONFIRMED", {
      deliveryMode: input.deliveryMode, approvedVersionId: input.approvedVersionId, expiresAt: input.expiresAt,
    }, input.nowIso),
  ]);
  return updated.length === 1;
}

export async function recordPaymentReport(db: Database, orderId: string, nowIso: string, note?: string): Promise<boolean> {
  const [updated] = await db.batch([
    db.update(orders).set({ status: "PAYMENT_REPORTED", expiresAt: null, updatedAt: nowIso })
      .where(and(eq(orders.id, orderId), eq(orders.status, "AWAITING_PAYMENT"), unexpired(nowIso)))
      .returning({ id: orders.id }),
    guardedEvent(db, orderId, "CUSTOMER", null, "PAYMENT_REPORTED", note ? { note } : {}, nowIso),
  ]);
  return updated.length === 1;
}

export async function recordPaymentConfirm(db: Database, orderId: string, previousStatus: OrderStatus,
  staffId: string, amount: number, nowIso: string): Promise<boolean> {
  const [updated] = await db.batch([
    db.update(orders).set({ status: "PRINTING", paymentConfirmedAt: nowIso,
      paymentConfirmedBy: staffId, expiresAt: null, updatedAt: nowIso,
    }).where(and(eq(orders.id, orderId), eq(orders.status, previousStatus),
      inArray(orders.status, ["AWAITING_PAYMENT", "PAYMENT_REPORTED"]), unexpired(nowIso),
    )).returning({ id: orders.id }),
    guardedEvent(db, orderId, "STAFF", staffId, "PAYMENT_CONFIRMED",
      { from: previousStatus, to: "PRINTING", amount }, nowIso),
  ]);
  return updated.length === 1;
}

export async function recordStatusChange(db: Database, orderId: string, fromStatus: OrderStatus,
  toStatus: OrderStatus, staffId: string, nowIso: string, note?: string): Promise<boolean> {
  const [updated] = await db.batch([
    db.update(orders).set({ status: toStatus, expiresAt: null, updatedAt: nowIso }).where(and(
      eq(orders.id, orderId), eq(orders.status, fromStatus),
      fromStatus === "RESERVED_AT_SHOP" && toStatus !== "CANCELLED" ? unexpired(nowIso) : undefined,
    )).returning({ id: orders.id }),
    guardedEvent(db, orderId, "STAFF", staffId, "STATUS_CHANGED", {
      from: fromStatus, to: toStatus, ...(note ? { note } : {}),
    }, nowIso),
  ]);
  return updated.length === 1;
}

export async function insertOrderEvent(db: Database, input: {
  orderId: string; actorType: ActorType; actorId?: string | null; eventType: string;
  payload: Record<string, unknown>; nowIso: string;
}): Promise<boolean> {
  const rows = await db.insert(orderEvents).values({
    id: input.eventType === "R2_PURGED" ? `purge:${input.orderId}` : generateId(),
    orderId: input.orderId, actorType: input.actorType, actorId: input.actorId ?? null,
    eventType: input.eventType, payloadJson: JSON.stringify(input.payload), createdAt: input.nowIso,
  }).onConflictDoNothing({ target: orderEvents.id }).returning({ id: orderEvents.id });
  return rows.length === 1;
}

export async function listStaffOrders(
  db: Database,
  query: ListStaffOrdersQuery
): Promise<ListStaffOrdersResult> {
  // 1. Global tab counts across entire queue
  const statusCountRows = await db
    .select({
      status: orders.status,
      count: sql<number>`count(*)`,
    })
    .from(orders)
    .groupBy(orders.status);

  const countByStatus = new Map<string, number>();
  for (const row of statusCountRows) {
    countByStatus.set(row.status, Number(row.count));
  }

  const counts: Record<StaffTabKey, number> = {
    pending: 0,
    payment: 0,
    printing: 0,
    reserved: 0,
    all: 0,
  };

  for (const tab of STAFF_STATUS_TABS) {
    let sum = 0;
    for (const s of tab.statuses) {
      sum += countByStatus.get(s) ?? 0;
    }
    counts[tab.key] = sum;
  }

  // 2. Resolve allowed statuses from group + status filter intersection
  const tabDef =
    STAFF_STATUS_TABS.find((t) => t.key === query.group) ??
    STAFF_STATUS_TABS[STAFF_STATUS_TABS.length - 1];
  let allowedStatuses: OrderStatus[] = [...tabDef.statuses];

  if (query.status) {
    allowedStatuses = allowedStatuses.filter((s) => s === query.status);
    if (allowedStatuses.length === 0) {
      return { rows: [], total: 0, counts };
    }
  }

  const conditions: SQL[] = [];
  if (query.group !== "all" || query.status) {
    conditions.push(inArray(orders.status, allowedStatuses));
  }

  const trimmedQ = query.q?.trim();
  if (trimmedQ) {
    const codeLike = `%${trimmedQ.toUpperCase()}%`;
    const normalizedPhoneQ = normalizePhone(trimmedQ);
    const digitsOnly = trimmedQ.replace(/\D/g, "");
    const phonePatterns = Array.from(
      new Set([normalizedPhoneQ, digitsOnly].filter((p) => p.length > 0))
    );

    if (phonePatterns.length > 0) {
      const phoneChecks = phonePatterns.map(
        (p) => sql`${orders.customerPhone} LIKE ${`%${p}%`}`
      );
      conditions.push(
        sql`(UPPER(${orders.orderCode}) LIKE ${codeLike} OR ${sql.join(phoneChecks, sql` OR `)})`
      );
    } else {
      conditions.push(sql`UPPER(${orders.orderCode}) LIKE ${codeLike}`);
    }
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const totalRows = await db
    .select({ count: sql<number>`count(*)` })
    .from(orders)
    .where(whereClause);
  const total = Number(totalRows[0]?.count ?? 0);

  if (total === 0) {
    return { rows: [], total: 0, counts };
  }

  const effectiveSort =
    query.sort ?? (query.group === "pending" ? "oldest" : "newest");
  const orderByClauses =
    effectiveSort === "oldest"
      ? [asc(orders.updatedAt), asc(orders.createdAt), asc(orders.id)]
      : [desc(orders.updatedAt), desc(orders.createdAt), desc(orders.id)];

  const offset = (query.page - 1) * query.limit;

  const pageOrders = await db
    .select()
    .from(orders)
    .where(whereClause)
    .orderBy(...orderByClauses)
    .limit(query.limit)
    .offset(offset);

  if (pageOrders.length === 0) {
    return { rows: [], total, counts };
  }

  const orderIds = pageOrders.map((o) => o.id);

  const [versionRows, purgedEventRows] = await Promise.all([
    db
      .select({
        orderId: orderPhotoVersions.orderId,
        versionNumber: orderPhotoVersions.versionNumber,
        thumbR2Key: sql<string | null>`nullif(${orderPhotoVersions.thumbR2Key}, ${orderPhotoVersions.originalR2Key})`,
      })
      .from(orderPhotoVersions)
      .where(inArray(orderPhotoVersions.orderId, orderIds))
      .orderBy(asc(orderPhotoVersions.versionNumber)),
    db
      .select({
        orderId: orderEvents.orderId,
      })
      .from(orderEvents)
      .where(
        and(
          inArray(orderEvents.orderId, orderIds),
          eq(orderEvents.eventType, "R2_PURGED")
        )
      ),
  ]);

  const purgedSet = new Set(purgedEventRows.map((r) => r.orderId));
  const versionMap = new Map<
    string,
    { count: number; latestThumbR2Key: string | null }
  >();

  for (const v of versionRows) {
    const existing = versionMap.get(v.orderId);
    if (!existing) {
      versionMap.set(v.orderId, { count: 1, latestThumbR2Key: v.thumbR2Key });
    } else {
      existing.count += 1;
      existing.latestThumbR2Key = v.thumbR2Key;
    }
  }

  const rows = pageOrders.map((order) => {
    const info = versionMap.get(order.id);
    const isPurged = purgedSet.has(order.id);
    return {
      order,
      versionCount: info?.count ?? 0,
      latestThumbR2Key: isPurged ? null : (info?.latestThumbR2Key ?? null),
      isPurged,
    };
  });

  return { rows, total, counts };
}

export const EXPIRABLE_STATUSES: readonly OrderStatus[] = [
  "NEEDS_REVISION",
  "APPROVED_WAITING_CONFIRM",
  "AWAITING_PAYMENT",
  "RESERVED_AT_SHOP",
];

export async function findOverdueOrders(
  db: Database,
  nowIso: string,
  limit: number = 100
): Promise<OrderRow[]> {
  return db
    .select()
    .from(orders)
    .where(
      and(
        inArray(orders.status, [...EXPIRABLE_STATUSES]),
        sql`${orders.expiresAt} IS NOT NULL`,
        lte(orders.expiresAt, nowIso)
      )
    )
    .limit(limit);
}

export async function expireOrderConditionally(
  db: Database,
  orderId: string,
  previousStatus: OrderStatus,
  nowIso: string
): Promise<boolean> {
  const [updated] = await db.batch([
    db.update(orders).set({ status: "EXPIRED", updatedAt: nowIso }).where(and(
      eq(orders.id, orderId), eq(orders.status, previousStatus),
      inArray(orders.status, [...EXPIRABLE_STATUSES]), lte(orders.expiresAt, nowIso),
    )).returning({ id: orders.id }),
    guardedEvent(db, orderId, "SYSTEM", null, "ORDER_EXPIRED", { previousStatus }, nowIso),
  ]);
  return updated.length === 1;
}

export async function findOrdersPendingR2Purge(
  db: Database,
  cutoffIso: string,
  limit: number = 100
): Promise<OrderRow[]> {
  return db
    .select()
    .from(orders)
    .where(
      and(
        sql`(
          ${orders.status} = 'EXPIRED'
          OR (${orders.status} IN ('COMPLETED', 'CANCELLED') AND ${orders.updatedAt} <= ${cutoffIso})
        )`,
        sql`NOT EXISTS (
          SELECT 1 FROM order_events e
          WHERE e.order_id = ${orders.id}
            AND e.event_type = 'R2_PURGED'
        )`
      )
    )
    .limit(limit);
}

export async function hasOrderBeenPurged(
  db: Database,
  orderId: string
): Promise<boolean> {
  const rows = await db
    .select({ id: orderEvents.id })
    .from(orderEvents)
    .where(
      and(
        eq(orderEvents.orderId, orderId),
        eq(orderEvents.eventType, "R2_PURGED")
      )
    )
    .limit(1);
  return rows.length > 0;
}

export function isUniqueConstraintError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.includes("UNIQUE constraint failed") || msg.includes("SQLITE_CONSTRAINT_UNIQUE");
}

export function ensureNotExpired(expiresAt: string | null, nowMs: number = Date.now()): void {
  if (expiresAt && new Date(expiresAt).getTime() <= nowMs) {
    throw new AppError(
      409,
      "ORDER_EXPIRED",
      "Đơn hàng đã quá hạn xử lý. Vui lòng tạo đơn mới hoặc liên hệ tiệm."
    );
  }
}
