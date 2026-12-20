import type { Context } from "hono";
import type { AppEnv } from "../env.js";
import type { Database } from "../db/client.js";
import { getReadRevision } from "../db/repository.js";

// Force a fresh representation well before the signed links' 15-minute TTL.
const MEDIA_REFRESH_INTERVAL_MS = 2 * 60 * 1000;

/** Call only after authorizing the requested resource. */
export async function conditionalRead(
  c: Context<AppEnv>, db: Database, scope: readonly unknown[], orderId?: string,
): Promise<Response | undefined> {
  const revision = await getReadRevision(db, orderId);
  if (!revision?.orderExists) return;
  const value = JSON.stringify([scope, revision, Math.floor(Date.now() / MEDIA_REFRESH_INTERVAL_MS)]);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  const opaque = '"' + Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("") + '"';
  c.header("ETag", `W/${opaque}`);
  c.header("Cache-Control", "private, no-store");
  const matches = c.req.header("If-None-Match")?.split(",").some((tag) => {
    const trimmed = tag.trim();
    return trimmed === "*" || trimmed.replace(/^W\//, "") === opaque;
  });
  if (matches) return c.body(null, 304);
}
