import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";

const API_BASE = (process.env.API_URL || "http://127.0.0.1:8787").replace(/\/+$/, "");

// --- Pure Node PNG generator for deterministic byte-level E2E checks ---
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function makeSolidPng(width, height, rgb) {
  const stride = 1 + width * 3;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const row = y * stride;
    raw[row] = 0;
    for (let x = 0; x < width; x++) {
      const px = row + 1 + x * 3;
      raw[px] = rgb[0];
      raw[px + 1] = rgb[1];
      raw[px + 2] = rgb[2];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const idat = deflateSync(raw);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    makePngChunk("IHDR", ihdr),
    makePngChunk("IDAT", idat),
    makePngChunk("IEND", Buffer.alloc(0)),
  ]);
}

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  PASS  ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  FAIL  ${name}`);
    console.error(`        ${err instanceof Error ? err.message : String(err)}`);
  }
}

async function apiJson(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, options);
  const text = await res.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: res.status, headers: res.headers, body };
}

function authHeader(token) {
  return { Authorization: `Bearer ${token}` };
}

async function main() {
  console.log(`\nRunning ID Photo Studio E2E Verification against ${API_BASE}\n`);

  let adminToken = "";
  let photoToken = "";
  let initialSettings = null;

  // 1. Health, Public Config, Webhook 501
  await test("GET /api/v1/health returns { ok: true }", async () => {
    const { status, body } = await apiJson("/api/v1/health");
    assert.equal(status, 200);
    assert.deepEqual(body, { ok: true });
  });

  await test("GET /api/v1/public/config returns specs, 8 issue tags, disclaimer & face lock sentence", async () => {
    const { status, body } = await apiJson("/api/v1/public/config");
    assert.equal(status, 200);
    assert.ok(Array.isArray(body.photoSpecs) && body.photoSpecs.length >= 5);
    assert.equal(body.issueTags.length, 8);
    assert.ok(body.disclaimerText.includes("Tôi xác nhận file ảnh này"));
    assert.ok(body.faceLockSentence.includes("Giữ nguyên đường nét khuôn mặt"));
    assert.equal(body.hasPaymentConfig, true);
  });

  await test("POST /api/v1/webhooks/payment returns 501 PAYMENT_WEBHOOK_DISABLED", async () => {
    const { status, body } = await apiJson("/api/v1/webhooks/payment", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        orderCode: "ID-20261219-TEST",
        amount: 25000,
        transactionId: "tx-1",
      }),
    });
    assert.equal(status, 501);
    assert.equal(body?.error?.code, "PAYMENT_WEBHOOK_DISABLED");
  });

  // 2. Staff auth & role checks
  await test("POST /api/v1/staff/auth/login rejects invalid credentials with 401", async () => {
    const { status } = await apiJson("/api/v1/staff/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "admin", password: "wrong-password" }),
    });
    assert.equal(status, 401);
  });

  await test("Admin and Photographer login + /staff/auth/me succeed", async () => {
    const adminRes = await apiJson("/api/v1/staff/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "admin", password: "admin123" }),
    });
    assert.equal(adminRes.status, 200);
    assert.equal(adminRes.body.staff.role, "admin");
    adminToken = adminRes.body.token;

    const photoRes = await apiJson("/api/v1/staff/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "thoanh", password: "tho123" }),
    });
    assert.equal(photoRes.status, 200);
    assert.equal(photoRes.body.staff.role, "photographer");
    photoToken = photoRes.body.token;

    const meRes = await apiJson("/api/v1/staff/auth/me", {
      headers: authHeader(photoToken),
    });
    assert.equal(meRes.status, 200);
    assert.equal(meRes.body.username, "thoanh");
  });

  await test("Photographer cannot read/update settings or trigger cleanup (403)", async () => {
    const getRes = await apiJson("/api/v1/staff/settings", {
      headers: authHeader(photoToken),
    });
    assert.equal(getRes.status, 403);

    const putRes = await apiJson("/api/v1/staff/settings", {
      method: "PUT",
      headers: { ...authHeader(photoToken), "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    assert.equal(putRes.status, 403);

    const cleanRes = await apiJson("/api/v1/staff/maintenance/cleanup", {
      method: "POST",
      headers: authHeader(photoToken),
    });
    assert.equal(cleanRes.status, 403);
  });

  // 3. Upload validation & requiredBg checks
  await test("POST /api/v1/orders rejects fake image magic bytes (415)", async () => {
    const fd = new FormData();
    fd.append("original", new Blob(["not a real png file at all"], { type: "image/png" }), "fake.png");
    fd.append("customerPhone", "0901999111");
    fd.append("customerName", "Khach E2E");
    fd.append("photoSpecCode", "3X4");
    fd.append("backgroundColor", "BLUE");
    fd.append("quantity", "1");
    fd.append("width", "600");
    fd.append("height", "800");

    const { status, body } = await apiJson("/api/v1/orders", { method: "POST", body: fd });
    assert.equal(status, 415);
    assert.equal(body?.error?.code, "UNSUPPORTED_MEDIA_TYPE");
  });

  await test("POST /api/v1/orders enforces requiredBg=WHITE for PASSPORT_4X6 (400)", async () => {
    const png = makeSolidPng(80, 120, [50, 130, 210]);
    const fd = new FormData();
    fd.append("original", new Blob([png], { type: "image/png" }), "passport.png");
    fd.append("customerPhone", "0901999112");
    fd.append("customerName", "Khach E2E");
    fd.append("photoSpecCode", "PASSPORT_4X6");
    fd.append("backgroundColor", "BLUE");
    fd.append("quantity", "1");
    fd.append("width", "800");
    fd.append("height", "1200");

    const { status, body } = await apiJson("/api/v1/orders", { method: "POST", body: fd });
    assert.equal(status, 400);
    assert.equal(body?.error?.code, "INVALID_BACKGROUND_COLOR");
  });

  await test("POST /api/v1/orders rejects missing customerName (400)", async () => {
    const fd = new FormData();
    fd.append("original", new Blob([makeSolidPng(60, 80, [245, 245, 245])], { type: "image/png" }), "photo.png");
    for (const [key, value] of Object.entries({ customerPhone: "0901999113", photoSpecCode: "3X4",
      backgroundColor: "WHITE", quantity: "1", width: "60", height: "80" })) fd.append(key, value);
    const { status, body } = await apiJson("/api/v1/orders", { method: "POST", body: fd });
    assert.equal(status, 400);
    assert.ok(body?.error?.details?.issues?.some((issue) => issue.path[0] === "customerName"));
  });

  const exampleCustomerNote = "Please send a message before calling";

  // 4. Flow A: PREPAY_PRINT_NOW end-to-end
  const flowAV1Original = makeSolidPng(120, 80, [45, 110, 190]);
  const flowAV1Thumb = makeSolidPng(60, 40, [45, 110, 190]);
  let flowAV2Original = makeSolidPng(90, 120, [52, 134, 214]);
  const flowAV2Thumb = makeSolidPng(45, 60, [52, 134, 214]);

  let flowACode = "";
  let flowAToken = "";
  let flowAStaffId = "";
  let flowAV1Id = "";
  let flowAV2Id = "";

  await test("Flow A: Create order v1 with +84 phone -> 201, server price 50.000đ, returns trackingToken", async () => {
    const fd = new FormData();
    fd.append("original", new Blob([flowAV1Original], { type: "image/png" }), "v1.png");
    fd.append("thumbnail", new Blob([flowAV1Thumb], { type: "image/png" }), "v1-thumb.png");
    fd.append("customerPhone", "+84 901 999 888");
    fd.append("customerName", "Khách E2E Trả Trước");
    fd.append("customerNote", `  ${exampleCustomerNote}  `);
    fd.append("photoSpecCode", "3X4");
    fd.append("backgroundColor", "BLUE");
    fd.append("quantity", "2");
    fd.append("width", "1200");
    fd.append("height", "800");
    fd.append(
      "clientWarningsJson",
      JSON.stringify([{ code: "WRONG_ASPECT_RATIO", message: "Khung ảnh đang nằm ngang." }])
    );

    const { status, body } = await apiJson("/api/v1/orders", { method: "POST", body: fd });
    assert.equal(status, 201);
    assert.equal(body.status, "PENDING_REVIEW");
    assert.equal(body.unitPrice, 25000);
    assert.equal(body.totalPrice, 50000);
    assert.ok(body.orderCode.startsWith("ID-"));
    assert.ok(typeof body.trackingToken === "string" && body.trackingToken.length >= 16);
    assert.equal(body.versions.length, 1);

    flowACode = body.orderCode;
    flowAToken = body.trackingToken;
    flowAV1Id = body.versions[0].id;
  });

  await test("Flow A: Customer lookup by normalized phone succeeds (no token leaked) & wrong phone returns 403", async () => {
    const okRes = await apiJson(`/api/v1/orders/${flowACode}?phone=0901999888`);
    assert.equal(okRes.status, 200);
    assert.equal(okRes.body.orderCode, flowACode);
    assert.equal(okRes.body.customerNote, exampleCustomerNote);
    assert.equal(okRes.body.trackingToken, undefined);
    assert.equal(okRes.body.id, undefined);
    assert.ok(okRes.body.versions[0].thumbUrl);
    assert.equal(okRes.body.versions[0].originalUrl, undefined);

    const mediaRes = await fetch(`${API_BASE}${okRes.body.versions[0].thumbUrl}`);
    assert.equal(mediaRes.status, 200);
    assert.equal(mediaRes.headers.get("referrer-policy"), "no-referrer");

    // Tampered media signature -> 403
    const badMediaRes = await fetch(`${API_BASE}${okRes.body.versions[0].thumbUrl}deadbeef`);
    assert.equal(badMediaRes.status, 403);

    const wrongPhone = await apiJson(`/api/v1/orders/${flowACode}?phone=0999888777`);
    assert.equal(wrongPhone.status, 403);
  });

  await test("Flow A: Staff dashboard lists order with thumbUrl only (no originalUrl)", async () => {
    const { status, body } = await apiJson(
      `/api/v1/staff/orders?group=pending&q=${encodeURIComponent(flowACode)}`,
      { headers: authHeader(photoToken) }
    );
    assert.equal(status, 200);
    assert.equal(body.items.length, 1);
    const item = body.items[0];
    assert.equal(item.orderCode, flowACode);
    assert.equal(item.customerNote, exampleCustomerNote);
    assert.ok(item.thumbUrl);
    assert.equal("originalUrl" in item, false);
    assert.ok(item.customerPhoneMasked.includes("*"));
    flowAStaffId = item.id;
  });

  const customerDetail = () => `/api/v1/orders/${flowACode}?token=${encodeURIComponent(flowAToken)}`;
  const staffDetail = () => `/api/v1/staff/orders/${flowAStaffId}`;
  const staffQueue = () => `/api/v1/staff/orders?group=pending&q=${encodeURIComponent(flowACode)}`;
  let liveTags;

  await test("Live sync: authorized details and queue return ETag/304; no authorization bypass", async () => {
    const paths = [customerDetail(), staffDetail(), staffQueue()];
    const headers = [{}, authHeader(photoToken), authHeader(photoToken)];
    liveTags = await Promise.all(paths.map(async (path, i) => {
      const first = await apiJson(path, { headers: headers[i] });
      assert.equal(first.status, 200);
      const tag = first.headers.get("etag");
      assert.ok(tag);
      const next = await apiJson(path, { headers: { ...headers[i], "If-None-Match": tag } });
      assert.equal(next.status, 304);
      assert.equal(next.body, null);
      assert.equal(next.headers.get("etag"), tag);
      return tag;
    }));
    const wrongPhone = await apiJson(`/api/v1/orders/${flowACode}?phone=0999888777`, {
      headers: { "If-None-Match": liveTags[0] },
    });
    assert.equal(wrongPhone.status, 403);
    const noStaff = await apiJson(staffDetail(), { headers: { "If-None-Match": liveTags[1] } });
    assert.equal(noStaff.status, 401);
    const anotherGroup = await apiJson(staffQueue().replace("group=pending", "group=all"), {
      headers: { ...authHeader(photoToken), "If-None-Match": liveTags[2] },
    });
    assert.equal(anotherGroup.status, 200);
  });

  await test("Flow A: Staff requests revision on v1 -> NEEDS_REVISION with prompt & face lock sentence", async () => {
    const { status, body } = await apiJson(`/api/v1/staff/orders/${flowAStaffId}/review`, {
      method: "POST",
      headers: { ...authHeader(photoToken), "Content-Type": "application/json" },
      body: JSON.stringify({
        photoVersionId: flowAV1Id,
        decision: "NEEDS_REVISION",
        issueTags: ["WRONG_ASPECT_RATIO"],
        comment: "Khung ngang, cần cắt dọc 3:4",
      }),
    });
    assert.equal(status, 200);
    assert.equal(body.status, "NEEDS_REVISION");
    assert.equal(body.reviews.length, 1);
    assert.ok(body.reviews[0].generatedPrompt.includes("Giữ nguyên đường nét khuôn mặt"));
  });

  await test("Live sync: review changes customer representation and removes order from pending queue", async () => {
    const refreshed = await apiJson(customerDetail(), { headers: { "If-None-Match": liveTags[0] } });
    assert.equal(refreshed.status, 200);
    assert.equal(refreshed.body.status, "NEEDS_REVISION");
    assert.equal(refreshed.body.reviews.length, 1);
    const queue = await apiJson(staffQueue(), { headers: { ...authHeader(photoToken), "If-None-Match": liveTags[2] } });
    assert.equal(queue.status, 200);
    assert.equal(queue.body.pagination.total, 0);
  });

  await test("Flow A: Concurrent v2 submissions commit one version and keep the winning original", async () => {
    const submit = (original) => {
      const fd = new FormData();
      fd.append("original", new Blob([original], { type: "image/png" }), "v2.png");
      fd.append("thumbnail", new Blob([flowAV2Thumb], { type: "image/png" }), "v2-thumb.png");
      fd.append("width", "90");
      fd.append("height", "120");
      return apiJson(`/api/v1/orders/${flowACode}/photos?token=${encodeURIComponent(flowAToken)}`, {
        method: "POST", body: fd,
      });
    };
    const originals = [flowAV2Original, makeSolidPng(90, 120, [54, 132, 213])];
    const responses = await Promise.all(originals.map(submit));
    assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
    const winner = responses.findIndex((r) => r.status === 200);
    const { body } = responses[winner];
    flowAV2Original = originals[winner];
    assert.equal(body.status, "PENDING_REVIEW");
    assert.equal(body.revisionCount, 1);
    assert.equal(body.versions.length, 2);
    assert.equal(body.events.filter((e) => e.eventType === "PHOTO_RESUBMITTED").length, 1);
    flowAV2Id = body.versions[1].id;
  });

  await test("Live sync: new version invalidates validators even when order returns to its original status", async () => {
    const detail = await apiJson(staffDetail(), { headers: { ...authHeader(photoToken), "If-None-Match": liveTags[1] } });
    assert.equal(detail.status, 200);
    assert.equal(detail.body.status, "PENDING_REVIEW");
    assert.equal(detail.body.customerNote, exampleCustomerNote);
    assert.deepEqual(detail.body.versions.map((v) => v.id), [flowAV1Id, flowAV2Id]);
    const queue = await apiJson(staffQueue(), { headers: { ...authHeader(photoToken), "If-None-Match": liveTags[2] } });
    assert.equal(queue.status, 200);
    assert.equal(queue.body.items[0].versionCount, 2);
  });

  await test("Flow A: Staff cannot review stale v1 (409), succeeds approving latest v2", async () => {
    const staleRes = await apiJson(`/api/v1/staff/orders/${flowAStaffId}/review`, {
      method: "POST",
      headers: { ...authHeader(photoToken), "Content-Type": "application/json" },
      body: JSON.stringify({
        photoVersionId: flowAV1Id,
        decision: "APPROVED",
      }),
    });
    assert.equal(staleRes.status, 409);

    const okRes = await apiJson(`/api/v1/staff/orders/${flowAStaffId}/review`, {
      method: "POST",
      headers: { ...authHeader(photoToken), "Content-Type": "application/json" },
      body: JSON.stringify({
        photoVersionId: flowAV2Id,
        decision: "APPROVED",
        comment: "Đạt chuẩn in 3×4",
      }),
    });
    assert.equal(okRes.status, 200);
    assert.equal(okRes.body.status, "APPROVED_WAITING_CONFIRM");
    assert.equal(okRes.body.approvedVersionId, flowAV2Id);
  });

  await test("Flow A: Confirm rejects missing disclaimer (400) & wrong versionId (409), succeeds with valid payload", async () => {
    const noDisclaimer = await apiJson(
      `/api/v1/orders/${flowACode}/confirm?token=${encodeURIComponent(flowAToken)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          disclaimerAccepted: false,
          approvedVersionId: flowAV2Id,
          deliveryMode: "PREPAY_PRINT_NOW",
        }),
      }
    );
    assert.equal(noDisclaimer.status, 400);

    const wrongVersion = await apiJson(
      `/api/v1/orders/${flowACode}/confirm?token=${encodeURIComponent(flowAToken)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          disclaimerAccepted: true,
          approvedVersionId: flowAV1Id,
          deliveryMode: "PREPAY_PRINT_NOW",
        }),
      }
    );
    assert.equal(wrongVersion.status, 409);

    const okRes = await apiJson(
      `/api/v1/orders/${flowACode}/confirm?token=${encodeURIComponent(flowAToken)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          disclaimerAccepted: true,
          approvedVersionId: flowAV2Id,
          deliveryMode: "PREPAY_PRINT_NOW",
        }),
      }
    );
    assert.equal(okRes.status, 200);
    assert.equal(okRes.body.status, "AWAITING_PAYMENT");
    assert.ok(okRes.body.vietQr);
    assert.equal(okRes.body.vietQr.amount, 50000);
    assert.ok(okRes.body.vietQr.qrImageUrl.includes(flowACode));
  });

  await test("Flow A: Download locked before payment confirm, PATCH /status cannot bypass payment confirm", async () => {
    const dlBeforeReport = await apiJson(`/api/v1/staff/orders/${flowAStaffId}/download`, {
      headers: authHeader(adminToken),
    });
    assert.equal(dlBeforeReport.status, 409);

    const bypassRes = await apiJson(`/api/v1/staff/orders/${flowAStaffId}/status`, {
      method: "PATCH",
      headers: { ...authHeader(adminToken), "Content-Type": "application/json" },
      body: JSON.stringify({ status: "PRINTING" }),
    });
    assert.equal(bypassRes.status, 409);

    const reportRes = await apiJson(
      `/api/v1/orders/${flowACode}/payment-report?token=${encodeURIComponent(flowAToken)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      }
    );
    assert.equal(reportRes.status, 200);
    assert.equal(reportRes.body.status, "PAYMENT_REPORTED");
    assert.equal(reportRes.body.paymentConfirmedAt, null);

    // Still locked after customer reports payment!
    const dlAfterReport = await apiJson(`/api/v1/staff/orders/${flowAStaffId}/download`, {
      headers: authHeader(adminToken),
    });
    assert.equal(dlAfterReport.status, 409);
  });

  await test("Flow A: Confirm payment unlocks exact-byte download, then READY_FOR_PICKUP -> COMPLETED", async () => {
    const confirmPay = await apiJson(
      `/api/v1/staff/orders/${flowAStaffId}/confirm-payment`,
      {
        method: "POST",
        headers: { ...authHeader(adminToken), "Content-Type": "application/json" },
        body: JSON.stringify({}),
      }
    );
    assert.equal(confirmPay.status, 200);
    assert.equal(confirmPay.body.status, "PRINTING");
    assert.ok(confirmPay.body.paymentConfirmedAt);
    assert.equal(confirmPay.body.canDownloadPrint, true);

    // Downloading unapproved v1 should be rejected (409)
    const badVerDl = await apiJson(
      `/api/v1/staff/orders/${flowAStaffId}/download?versionId=${encodeURIComponent(flowAV1Id)}`,
      { headers: authHeader(adminToken) }
    );
    assert.equal(badVerDl.status, 409);

    // Downloading approved v2 succeeds with exact byte match & filename
    const dlRes = await fetch(`${API_BASE}/api/v1/staff/orders/${flowAStaffId}/download`, {
      headers: authHeader(adminToken),
    });
    assert.equal(dlRes.status, 200);
    const cd = dlRes.headers.get("content-disposition") || "";
    assert.ok(cd.includes(`${flowACode}_v2_3X4.png`), `Unexpected Content-Disposition: ${cd}`);
    const downloadedBuf = Buffer.from(await dlRes.arrayBuffer());
    assert.equal(Buffer.compare(downloadedBuf, flowAV2Original), 0, "Downloaded bytes must match uploaded v2 original");

    const readyRes = await apiJson(`/api/v1/staff/orders/${flowAStaffId}/status`, {
      method: "PATCH",
      headers: { ...authHeader(adminToken), "Content-Type": "application/json" },
      body: JSON.stringify({ status: "READY_FOR_PICKUP" }),
    });
    assert.equal(readyRes.status, 200);
    assert.equal(readyRes.body.status, "READY_FOR_PICKUP");

    const completeRes = await apiJson(`/api/v1/staff/orders/${flowAStaffId}/status`, {
      method: "PATCH",
      headers: { ...authHeader(adminToken), "Content-Type": "application/json" },
      body: JSON.stringify({ status: "COMPLETED" }),
    });
    assert.equal(completeRes.status, 200);
    assert.equal(completeRes.body.status, "COMPLETED");

    // Invalid transition from terminal COMPLETED -> CANCELLED (409)
    const invalidRes = await apiJson(`/api/v1/staff/orders/${flowAStaffId}/status`, {
      method: "PATCH",
      headers: { ...authHeader(adminToken), "Content-Type": "application/json" },
      body: JSON.stringify({ status: "CANCELLED" }),
    });
    assert.equal(invalidRes.status, 409);
  });

  // 5. Flow B: PAY_AT_SHOP end-to-end
  const flowBOriginal = makeSolidPng(80, 120, [245, 247, 250]);
  const flowBThumb = makeSolidPng(40, 60, [245, 247, 250]);
  let flowBCode = "";
  let flowBToken = "";
  let flowBStaffId = "";
  let flowBV1Id = "";

  await test("Flow B: Create order, approve, confirm PAY_AT_SHOP -> RESERVED_AT_SHOP with hold expiry", async () => {
    const fd = new FormData();
    fd.append("original", new Blob([flowBOriginal], { type: "image/png" }), "shop.png");
    fd.append("thumbnail", new Blob([flowBThumb], { type: "image/png" }), "shop-thumb.png");
    fd.append("customerPhone", "0912000777");
    fd.append("customerName", "Khách E2E Tại Tiệm");
    fd.append("photoSpecCode", "4X6");
    fd.append("backgroundColor", "WHITE");
    fd.append("quantity", "1");
    fd.append("width", "700");
    fd.append("height", "1050");

    const createRes = await apiJson("/api/v1/orders", { method: "POST", body: fd });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.body.totalPrice, 30000);
    assert.equal(createRes.body.customerNote, null);
    flowBCode = createRes.body.orderCode;
    flowBToken = createRes.body.trackingToken;
    flowBV1Id = createRes.body.versions[0].id;

    const listRes = await apiJson(
      `/api/v1/staff/orders?group=pending&q=${encodeURIComponent(flowBCode)}`,
      { headers: authHeader(photoToken) }
    );
    assert.equal(listRes.status, 200);
    flowBStaffId = listRes.body.items[0].id;

    const approveRes = await apiJson(`/api/v1/staff/orders/${flowBStaffId}/review`, {
      method: "POST",
      headers: { ...authHeader(photoToken), "Content-Type": "application/json" },
      body: JSON.stringify({ photoVersionId: flowBV1Id, decision: "APPROVED" }),
    });
    assert.equal(approveRes.status, 200);

    const confirmRes = await apiJson(
      `/api/v1/orders/${flowBCode}/confirm?token=${encodeURIComponent(flowBToken)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          disclaimerAccepted: true,
          approvedVersionId: flowBV1Id,
          deliveryMode: "PAY_AT_SHOP",
        }),
      }
    );
    assert.equal(confirmRes.status, 200);
    assert.equal(confirmRes.body.status, "RESERVED_AT_SHOP");
    assert.ok(confirmRes.body.expiresAt);
    assert.ok(confirmRes.body.shopInfo?.address);
  });

  await test("Flow B: Download locked while RESERVED_AT_SHOP (409), unlocks after customer arrives (PRINTING) -> COMPLETED", async () => {
    const reservedTab = await apiJson(
      `/api/v1/staff/orders?group=reserved&q=${encodeURIComponent(flowBCode)}`,
      { headers: authHeader(photoToken) }
    );
    assert.equal(reservedTab.status, 200);
    assert.equal(reservedTab.body.items.length, 1);

    const lockedDl = await apiJson(`/api/v1/staff/orders/${flowBStaffId}/download`, {
      headers: authHeader(photoToken),
    });
    assert.equal(lockedDl.status, 409);

    const arriveRes = await apiJson(`/api/v1/staff/orders/${flowBStaffId}/status`, {
      method: "PATCH",
      headers: { ...authHeader(photoToken), "Content-Type": "application/json" },
      body: JSON.stringify({ status: "PRINTING" }),
    });
    assert.equal(arriveRes.status, 200);
    assert.equal(arriveRes.body.status, "PRINTING");
    assert.equal(arriveRes.body.canDownloadPrint, true);

    const dlRes = await fetch(`${API_BASE}/api/v1/staff/orders/${flowBStaffId}/download`, {
      headers: authHeader(photoToken),
    });
    assert.equal(dlRes.status, 200);
    const downloadedBuf = Buffer.from(await dlRes.arrayBuffer());
    assert.equal(Buffer.compare(downloadedBuf, flowBOriginal), 0);

    const doneRes = await apiJson(`/api/v1/staff/orders/${flowBStaffId}/status`, {
      method: "PATCH",
      headers: { ...authHeader(photoToken), "Content-Type": "application/json" },
      body: JSON.stringify({ status: "COMPLETED" }),
    });
    assert.equal(doneRes.status, 200);
    assert.equal(doneRes.body.status, "COMPLETED");
  });

  // 6. Admin settings update + immutability of existing order snapshot + restore
  await test("Admin settings update reflects in public config without changing existing order price, then restores", async () => {
    const getRes = await apiJson("/api/v1/staff/settings", {
      headers: authHeader(adminToken),
    });
    assert.equal(getRes.status, 200);
    initialSettings = getRes.body;

    const updatedSettings = {
      ...initialSettings,
      photoSpecs: initialSettings.photoSpecs.map((spec) =>
        spec.code === "3X4" ? { ...spec, unitPrice: 29000 } : spec
      ),
    };

    try {
      const putRes = await apiJson("/api/v1/staff/settings", {
        method: "PUT",
        headers: { ...authHeader(adminToken), "Content-Type": "application/json" },
        body: JSON.stringify(updatedSettings),
      });
      assert.equal(putRes.status, 200);

      const pubRes = await apiJson("/api/v1/public/config");
      const spec3x4 = pubRes.body.photoSpecs.find((s) => s.code === "3X4");
      assert.equal(spec3x4.unitPrice, 29000);

      const oldOrderRes = await apiJson(`/api/v1/staff/orders/${flowAStaffId}`, {
        headers: authHeader(adminToken),
      });
      assert.equal(oldOrderRes.body.unitPrice, 25000);
      assert.equal(oldOrderRes.body.totalPrice, 50000);
    } finally {
      const restoreRes = await apiJson("/api/v1/staff/settings", {
        method: "PUT",
        headers: { ...authHeader(adminToken), "Content-Type": "application/json" },
        body: JSON.stringify(initialSettings),
      });
      assert.equal(restoreRes.status, 200);
    }
  });

  // 7. Maintenance cleanup endpoint
  await test("Admin maintenance cleanup runs cleanly and is idempotent", async () => {
    const run1 = await apiJson("/api/v1/staff/maintenance/cleanup", {
      method: "POST",
      headers: authHeader(adminToken),
    });
    assert.equal(run1.status, 200);
    assert.equal(typeof run1.body.expiredOrders, "number");
    assert.equal(typeof run1.body.purgedOrders, "number");

    const run2 = await apiJson("/api/v1/staff/maintenance/cleanup", {
      method: "POST",
      headers: authHeader(adminToken),
    });
    assert.equal(run2.status, 200);
    assert.equal(run2.body.expiredOrders, 0);
    assert.equal(run2.body.purgedOrders, 0);
  });

  console.log(`\nE2E Result: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("E2E script crashed:", err);
  process.exit(1);
});
