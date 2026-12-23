import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
  type AnySQLiteColumn,
} from "drizzle-orm/sqlite-core";

export const staffUsers = sqliteTable("staff_users", {
  id: text("id").primaryKey(),
  username: text("username").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  displayName: text("display_name").notNull(),
  role: text("role").notNull(),
  createdAt: text("created_at").notNull(),
});

export const shopSettings = sqliteTable("shop_settings", {
  key: text("key").primaryKey(),
  valueJson: text("value_json").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const orders = sqliteTable(
  "orders",
  {
    id: text("id").primaryKey(),
    orderCode: text("order_code").notNull().unique(),
    trackingToken: text("tracking_token").notNull().unique(),
    customerPhone: text("customer_phone").notNull(),
    customerName: text("customer_name"),
    customerEmail: text("customer_email"),
    customerNote: text("customer_note"),
    photoSpecCode: text("photo_spec_code").notNull(),
    backgroundColor: text("background_color").notNull(),
    quantity: integer("quantity").notNull(),
    unitPrice: integer("unit_price").notNull(),
    totalPrice: integer("total_price").notNull(),
    status: text("status").notNull().default("PENDING_REVIEW"),
    revisionCount: integer("revision_count").notNull().default(0),
    maxRevisions: integer("max_revisions").notNull(),
    deliveryMode: text("delivery_mode"),
    approvedVersionId: text("approved_version_id").references(
      (): AnySQLiteColumn => orderPhotoVersions.id
    ),
    disclaimerAcceptedAt: text("disclaimer_accepted_at"),
    paymentConfirmedAt: text("payment_confirmed_at"),
    paymentConfirmedBy: text("payment_confirmed_by").references(
      () => staffUsers.id
    ),
    expiresAt: text("expires_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("idx_orders_status_updated_at").on(table.status, table.updatedAt),
    index("idx_orders_customer_phone").on(table.customerPhone),
    index("idx_orders_expires_at").on(table.expiresAt),
  ]
);

export const orderPhotoVersions = sqliteTable(
  "order_photo_versions",
  {
    id: text("id").primaryKey(),
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id),
    versionNumber: integer("version_number").notNull(),
    originalR2Key: text("original_r2_key").notNull(),
    thumbR2Key: text("thumb_r2_key").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    fileSize: integer("file_size").notNull(),
    mimeType: text("mime_type").notNull(),
    clientWarningsJson: text("client_warnings_json").notNull().default("[]"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("idx_order_photo_versions_order_version").on(
      table.orderId,
      table.versionNumber
    ),
  ]
);

export const orderReviews = sqliteTable(
  "order_reviews",
  {
    id: text("id").primaryKey(),
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id),
    photoVersionId: text("photo_version_id")
      .notNull()
      .references(() => orderPhotoVersions.id),
    staffId: text("staff_id")
      .notNull()
      .references(() => staffUsers.id),
    decision: text("decision").notNull(),
    issueTagsJson: text("issue_tags_json").notNull().default("[]"),
    comment: text("comment"),
    generatedPrompt: text("generated_prompt"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("idx_order_reviews_order_created_at").on(
      table.orderId,
      table.createdAt
    ),
  ]
);

export const orderEvents = sqliteTable(
  "order_events",
  {
    id: text("id").primaryKey(),
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id),
    actorType: text("actor_type").notNull(),
    actorId: text("actor_id"),
    eventType: text("event_type").notNull(),
    payloadJson: text("payload_json").notNull().default("{}"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("idx_order_events_order_created_at").on(
      table.orderId,
      table.createdAt
    ),
  ]
);

export type StaffUserRow = typeof staffUsers.$inferSelect;
export type ShopSettingsRow = typeof shopSettings.$inferSelect;
export type OrderRow = typeof orders.$inferSelect;
export type OrderPhotoVersionRow = typeof orderPhotoVersions.$inferSelect;
export type OrderReviewRow = typeof orderReviews.$inferSelect;
export type OrderEventRow = typeof orderEvents.$inferSelect;
