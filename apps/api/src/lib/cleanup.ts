import type { OrderStatus } from "@id-photo/shared";
import type { Database } from "../db/client.js";
import {
  expireOrderConditionally,
  findOrdersPendingR2Purge,
  findOverdueOrders,
  getOrderPhotoVersions,
  getShopSettings,
  hasOrderBeenPurged,
  insertOrderEvent,
} from "../db/repository.js";
import { deleteR2Keys } from "./r2.js";

export interface CleanupResult {
  expiredOrders: number;
  purgedOrders: number;
}

export async function runMaintenanceCleanup(
  db: Database,
  bucket: R2Bucket,
  now: Date = new Date()
): Promise<CleanupResult> {
  const nowIso = now.toISOString();
  const settings = await getShopSettings(db);

  let expiredOrders = 0;
  let purgedOrders = 0;

  // 1. Expire overdue orders (NEEDS_REVISION, APPROVED_WAITING_CONFIRM, AWAITING_PAYMENT, RESERVED_AT_SHOP)
  const overdue = await findOverdueOrders(db, nowIso, 100);
  for (const order of overdue) {
    const expired = await expireOrderConditionally(
      db,
      order.id,
      order.status as OrderStatus,
      nowIso
    );
    if (!expired) continue;
    expiredOrders += 1;

    // Immediately clean up R2 objects for the expired order
    const alreadyPurged = await hasOrderBeenPurged(db, order.id);
    if (!alreadyPurged) {
      const versions = await getOrderPhotoVersions(db, order.id);
      const keys = versions.flatMap((v) => [v.originalR2Key, v.thumbR2Key]);
      const objectsDeleted = await deleteR2Keys(bucket, keys);
      await insertOrderEvent(db, {
        orderId: order.id,
        actorType: "SYSTEM",
        eventType: "R2_PURGED",
        payload: { objectsDeleted, reason: "ORDER_EXPIRED" },
        nowIso,
      });
    }
  }

  // 2. Purge R2 objects for terminal orders older than cleanupCompletedAfterDays
  //    (plus any EXPIRED orders whose R2 purge did not finish on a prior run)
  const cutoffMs =
    now.getTime() - settings.cleanupCompletedAfterDays * 24 * 60 * 60 * 1000;
  const cutoffIso = new Date(cutoffMs).toISOString();

  const pendingPurge = await findOrdersPendingR2Purge(db, cutoffIso, 100);
  for (const order of pendingPurge) {
    const versions = await getOrderPhotoVersions(db, order.id);
    const keys = versions.flatMap((v) => [v.originalR2Key, v.thumbR2Key]);
    const objectsDeleted = await deleteR2Keys(bucket, keys);
    const recorded = await insertOrderEvent(db, {
      orderId: order.id,
      actorType: "SYSTEM",
      eventType: "R2_PURGED",
      payload: {
        objectsDeleted,
        reason: order.status === "EXPIRED" ? "EXPIRED_RETRY" : "RETENTION_WINDOW",
      },
      nowIso,
    });
    if (recorded) purgedOrders += 1;
  }

  return { expiredOrders, purgedOrders };
}
