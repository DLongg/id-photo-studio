import { pbkdf2Sync, randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const API_DIR = path.resolve(__dirname, "..");
const TMP_DIR = path.join(API_DIR, ".wrangler", "seed-tmp");
const DB_NAME = "id-photo-studio-db";
const R2_BUCKET = "id-photo-studio-photos";

const isDemo = process.argv.includes("--demo");

const FACE_LOCK_SENTENCE =
  "Giữ nguyên đường nét khuôn mặt tự nhiên giống người thật, không làm biến dạng khuôn mặt.";

const DEFAULT_SHOP_SETTINGS = {
  shopName: "ID Photo Studio",
  tagline: "Khách tự chụp & cá nhân hóa ảnh – Tiệm duyệt chuẩn & in đẹp",
  address: "123 Nguyễn Huệ, Quận 1, TP. Hồ Chí Minh",
  openHours: "08:00 – 20:00 (Thứ 2 – Chủ nhật)",
  phone: "0901234567",
  zaloUrl: "https://zalo.me/0901234567",
  facebookUrl: "https://facebook.com/idphotostudio.demo",
  bankCode: "MB",
  bankName: "MB Bank",
  bankAccountNo: "0123456789",
  bankAccountName: "ID PHOTO STUDIO DEMO",
  maxRevisions: 3,
  holdDays: 5,
  cleanupCompletedAfterDays: 14,
  photoSpecs: [
    {
      code: "3X4",
      label: "Ảnh 3×4",
      widthMm: 30,
      heightMm: 40,
      ratioWidth: 3,
      ratioHeight: 4,
      minShortEdgePx: 600,
      requiredBg: null,
      unitPrice: 25000,
      photosPerSheet: 8,
    },
    {
      code: "4X6",
      label: "Ảnh 4×6",
      widthMm: 40,
      heightMm: 60,
      ratioWidth: 2,
      ratioHeight: 3,
      minShortEdgePx: 700,
      requiredBg: null,
      unitPrice: 30000,
      photosPerSheet: 4,
    },
    {
      code: "2X3",
      label: "Ảnh 2×3",
      widthMm: 20,
      heightMm: 30,
      ratioWidth: 2,
      ratioHeight: 3,
      minShortEdgePx: 500,
      requiredBg: null,
      unitPrice: 20000,
      photosPerSheet: 12,
    },
    {
      code: "PASSPORT_4X6",
      label: "Hộ chiếu 4×6",
      widthMm: 40,
      heightMm: 60,
      ratioWidth: 2,
      ratioHeight: 3,
      minShortEdgePx: 800,
      requiredBg: "WHITE",
      unitPrice: 35000,
      photosPerSheet: 4,
    },
    {
      code: "VISA_US_5X5",
      label: "Visa Mỹ 5×5",
      widthMm: 50,
      heightMm: 50,
      ratioWidth: 1,
      ratioHeight: 1,
      minShortEdgePx: 800,
      requiredBg: "WHITE",
      unitPrice: 40000,
      photosPerSheet: 2,
    },
  ],
};

function hashPassword(password) {
  const iterations = 100000;
  const salt = randomBytes(16);
  const derived = pbkdf2Sync(password, salt, iterations, 32, "sha256");
  return `pbkdf2_sha256$${iterations}$${salt.toString("hex")}$${derived.toString("hex")}`;
}

function sqlStr(value) {
  if (value === null || value === undefined) return "NULL";
  return `'${String(value).replace(/'/g, "''")}'`;
}

// --- Pure Node PNG Encoder (Zero external dependencies, zero PII) ---
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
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
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function generateSyntheticPortraitPng(width, height, bgStyle = "BLUE", variant = 0) {
  const bgColors = {
    WHITE: [246, 248, 250],
    BLUE: [52, 134, 214],
    ORIGINAL: [232, 236, 240],
  };
  const shirtPalette = [
    [35, 58, 92],
    [26, 98, 92],
    [62, 68, 84],
    [45, 76, 118],
  ];
  const bg = bgColors[bgStyle] || bgColors.BLUE;
  const shirt = shirtPalette[variant % shirtPalette.length];
  const skin = [232, 194, 166];
  const hair = [44, 38, 36];
  const collar = [248, 250, 252];

  const cx = width / 2;
  const headCy = height * 0.36;
  const headRx = Math.min(width, height) * 0.19;
  const headRy = headRx * 1.24;
  const neckW = headRx * 0.48;
  const neckTop = headCy + headRy * 0.78;
  const shoulderY = headCy + headRy * 1.28;
  const shoulderRx = Math.min(width * 0.44, headRx * 2.35);
  const shoulderRy = height * 0.38;

  // Raw scanlines: 1 filter byte (0) + width * 3 (RGB)
  const stride = 1 + width * 3;
  const raw = Buffer.alloc(stride * height);

  for (let y = 0; y < height; y++) {
    const rowOffset = y * stride;
    raw[rowOffset] = 0; // filter: None

    for (let x = 0; x < width; x++) {
      let r = bg[0];
      let g = bg[1];
      let b = bg[2];

      // Subtle vertical studio backdrop gradient
      const grad = Math.round(((y / height) - 0.5) * 14);
      r = Math.max(0, Math.min(255, r - grad));
      g = Math.max(0, Math.min(255, g - grad));
      b = Math.max(0, Math.min(255, b - grad));

      // Shoulders / torso
      const sdx = (x - cx) / shoulderRx;
      const sdy = (y - (shoulderY + shoulderRy * 0.45)) / shoulderRy;
      if (y >= shoulderY - headRy * 0.15 && sdx * sdx + sdy * sdy <= 1.0) {
        r = shirt[0];
        g = shirt[1];
        b = shirt[2];

        // Crisp white collar V near neck
        const collarDist = Math.abs(x - cx);
        if (y >= shoulderY - headRy * 0.12 && y <= shoulderY + headRy * 0.45 && collarDist < neckW * 1.35) {
          const vEdge = neckW * 1.25 - (y - shoulderY) * 0.65;
          if (collarDist < vEdge && collarDist > vEdge - headRx * 0.25) {
            r = collar[0];
            g = collar[1];
            b = collar[2];
          }
        }
      }

      // Neck
      if (
        y >= neckTop &&
        y <= shoulderY + headRy * 0.15 &&
        Math.abs(x - cx) <= neckW
      ) {
        r = skin[0] - 12;
        g = skin[1] - 12;
        b = skin[2] - 10;
      }

      // Hair silhouette (slightly above and wider at top of head)
      const hairDx = (x - cx) / (headRx * 1.07);
      const hairDy = (y - (headCy - headRy * 0.1)) / (headRy * 1.04);
      if (hairDx * hairDx + hairDy * hairDy <= 1.0 && y <= headCy + headRy * 0.25) {
        r = hair[0];
        g = hair[1];
        b = hair[2];
      }

      // Ears
      const earY = headCy + headRy * 0.04;
      const earRx = headRx * 0.16;
      const earRy = headRy * 0.22;
      const leftEar =
        ((x - (cx - headRx * 0.96)) / earRx) ** 2 + ((y - earY) / earRy) ** 2 <= 1;
      const rightEar =
        ((x - (cx + headRx * 0.96)) / earRx) ** 2 + ((y - earY) / earRy) ** 2 <= 1;
      if (leftEar || rightEar) {
        r = skin[0] - 8;
        g = skin[1] - 8;
        b = skin[2] - 8;
      }

      // Head oval
      const hdx = (x - cx) / headRx;
      const hdy = (y - headCy) / headRy;
      if (hdx * hdx + hdy * hdy <= 1.0) {
        // Forehead hairline band
        if (y < headCy - headRy * 0.56) {
          r = hair[0];
          g = hair[1];
          b = hair[2];
        } else {
          r = skin[0];
          g = skin[1];
          b = skin[2];
        }
      }

      const px = rowOffset + 1 + x * 3;
      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type: Truecolor (RGB)
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const idat = deflateSync(raw, { level: 6 });

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    makePngChunk("IHDR", ihdr),
    makePngChunk("IDAT", idat),
    makePngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function runWrangler(args) {
  const result = spawnSync("npx", ["wrangler", ...args], {
    cwd: API_DIR,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  if (result.status !== 0) {
    throw new Error(`wrangler ${args.join(" ")} failed with exit code ${result.status}`);
  }
}

function buildSqlAndR2Fixtures() {
  const now = new Date();
  const minutesAgo = (m) => new Date(now.getTime() - m * 60_000).toISOString();
  const hoursAgo = (h) => new Date(now.getTime() - h * 3_600_000).toISOString();
  const daysFromNow = (d) => new Date(now.getTime() + d * 86_400_000).toISOString();

  const adminId = "staff-admin-0001";
  const photoStaffId = "staff-photo-0001";

  const statements = [];
  const r2Uploads = [];

  // 1. Default staff accounts (idempotent)
  statements.push(`
    INSERT OR IGNORE INTO staff_users (id, username, password_hash, display_name, role, created_at)
    VALUES
      (${sqlStr(adminId)}, 'admin', ${sqlStr(hashPassword("admin123"))}, 'Quản trị viên', 'admin', ${sqlStr(hoursAgo(72))}),
      (${sqlStr(photoStaffId)}, 'thoanh', ${sqlStr(hashPassword("tho123"))}, 'Thợ ảnh Minh', 'photographer', ${sqlStr(hoursAgo(72))});
  `);

  // 2. Default shop settings (idempotent — never overwrites customized settings)
  statements.push(`
    INSERT OR IGNORE INTO shop_settings (key, value_json, updated_at)
    VALUES ('shop', ${sqlStr(JSON.stringify(DEFAULT_SHOP_SETTINGS))}, ${sqlStr(hoursAgo(72))});
  `);

  if (!isDemo) {
    return { sql: statements.join("\n"), r2Uploads };
  }

  // 3. Demo orders across all tabs (7 orders)
  const demoOrders = [
    // 1. PENDING_REVIEW v2 (with prior v1 + NEEDS_REVISION review)
    {
      id: "ord-demo-8f2a",
      orderCode: "ID-20261219-8F2A",
      trackingToken: "demo-token-8f2a-public",
      customerPhone: "0912345678",
      customerName: "Nguyễn Minh Anh",
      customerEmail: "minhanh@example.com",
      customerNote: "Liên hệ qua Zalo giúp mình",
      photoSpecCode: "3X4",
      backgroundColor: "BLUE",
      quantity: 1,
      unitPrice: 25000,
      totalPrice: 25000,
      status: "PENDING_REVIEW",
      revisionCount: 1,
      maxRevisions: 3,
      deliveryMode: null,
      approvedVersionId: null,
      disclaimerAcceptedAt: null,
      paymentConfirmedAt: null,
      paymentConfirmedBy: null,
      expiresAt: null,
      createdAt: hoursAgo(3),
      updatedAt: minutesAgo(25),
      versions: [
        {
          id: "ver-demo-8f2a-v1",
          versionNumber: 1,
          width: 960,
          height: 640,
          bg: "BLUE",
          variant: 0,
          warnings: [
            {
              code: "WRONG_ASPECT_RATIO",
              message: "Ảnh đang ở khung ngang, lệch tỉ lệ 3:4 chuẩn.",
            },
          ],
          createdAt: hoursAgo(3),
        },
        {
          id: "ver-demo-8f2a-v2",
          versionNumber: 2,
          width: 600,
          height: 800,
          bg: "BLUE",
          variant: 0,
          warnings: [],
          createdAt: minutesAgo(25),
        },
      ],
      reviews: [
        {
          id: "rev-demo-8f2a-1",
          photoVersionId: "ver-demo-8f2a-v1",
          staffId: photoStaffId,
          decision: "NEEDS_REVISION",
          issueTags: ["WRONG_ASPECT_RATIO"],
          comment: "Ảnh gốc đang chụp ngang, vui lòng cắt lại dọc 3:4 để thấy cân đối hai vai.",
          generatedPrompt: `Chỉnh ảnh thẻ quy cách Ảnh 3×4 (30×40mm, tỉ lệ 3:4), phông nền màu xanh dương trơn đều. Cắt khung đúng tỉ lệ đích, cân đối khoảng trống quanh đầu và vai. Lưu ý thêm từ thợ ảnh: Ảnh gốc đang chụp ngang, vui lòng cắt lại dọc 3:4 để thấy cân đối hai vai. ${FACE_LOCK_SENTENCE}`,
          createdAt: hoursAgo(2),
        },
      ],
      events: [
        {
          id: "evt-demo-8f2a-1",
          actorType: "CUSTOMER",
          actorId: null,
          eventType: "ORDER_CREATED",
          payload: { versionNumber: 1, photoSpecCode: "3X4", quantity: 1, totalPrice: 25000 },
          createdAt: hoursAgo(3),
        },
        {
          id: "evt-demo-8f2a-2",
          actorType: "STAFF",
          actorId: photoStaffId,
          eventType: "REVISION_REQUESTED",
          payload: { photoVersionId: "ver-demo-8f2a-v1", versionNumber: 1, issueTags: ["WRONG_ASPECT_RATIO"] },
          createdAt: hoursAgo(2),
        },
        {
          id: "evt-demo-8f2a-3",
          actorType: "CUSTOMER",
          actorId: null,
          eventType: "PHOTO_RESUBMITTED",
          payload: { versionNumber: 2 },
          createdAt: minutesAgo(25),
        },
      ],
    },
    // 2. PENDING_REVIEW v1 (new upload)
    {
      id: "ord-demo-k9p4",
      orderCode: "ID-20261219-K9P4",
      trackingToken: "demo-token-k9p4-public",
      customerPhone: "0987654321",
      customerName: "Trần Quốc Bảo",
      customerEmail: null,
      photoSpecCode: "PASSPORT_4X6",
      backgroundColor: "WHITE",
      quantity: 1,
      unitPrice: 35000,
      totalPrice: 35000,
      status: "PENDING_REVIEW",
      revisionCount: 0,
      maxRevisions: 3,
      deliveryMode: null,
      approvedVersionId: null,
      disclaimerAcceptedAt: null,
      paymentConfirmedAt: null,
      paymentConfirmedBy: null,
      expiresAt: null,
      createdAt: minutesAgo(12),
      updatedAt: minutesAgo(12),
      versions: [
        {
          id: "ver-demo-k9p4-v1",
          versionNumber: 1,
          width: 800,
          height: 1200,
          bg: "WHITE",
          variant: 1,
          warnings: [],
          createdAt: minutesAgo(12),
        },
      ],
      reviews: [],
      events: [
        {
          id: "evt-demo-k9p4-1",
          actorType: "CUSTOMER",
          actorId: null,
          eventType: "ORDER_CREATED",
          payload: { versionNumber: 1, photoSpecCode: "PASSPORT_4X6", quantity: 1, totalPrice: 35000 },
          createdAt: minutesAgo(12),
        },
      ],
    },
    // 3. NEEDS_REVISION v1 with tags + prompt
    {
      id: "ord-demo-rev1",
      orderCode: "ID-20261219-REV1",
      trackingToken: "demo-token-rev1-public",
      customerPhone: "0909112233",
      customerName: "Lê Thu Hà",
      customerEmail: null,
      photoSpecCode: "4X6",
      backgroundColor: "WHITE",
      quantity: 2,
      unitPrice: 30000,
      totalPrice: 60000,
      status: "NEEDS_REVISION",
      revisionCount: 0,
      maxRevisions: 3,
      deliveryMode: null,
      approvedVersionId: null,
      disclaimerAcceptedAt: null,
      paymentConfirmedAt: null,
      paymentConfirmedBy: null,
      expiresAt: null,
      createdAt: hoursAgo(5),
      updatedAt: hoursAgo(4),
      versions: [
        {
          id: "ver-demo-rev1-v1",
          versionNumber: 1,
          width: 900,
          height: 600,
          bg: "WHITE",
          variant: 2,
          warnings: [
            {
              code: "WRONG_ASPECT_RATIO",
              message: "Tỉ lệ ảnh lệch hơn 12% so với chuẩn 2:3.",
            },
          ],
          createdAt: hoursAgo(5),
        },
      ],
      reviews: [
        {
          id: "rev-demo-rev1-1",
          photoVersionId: "ver-demo-rev1-v1",
          staffId: photoStaffId,
          decision: "NEEDS_REVISION",
          issueTags: ["BAD_LIGHTING", "WRONG_ASPECT_RATIO"],
          comment: "Ánh sáng bên má phải hơi tối và khung đang ngang, bạn cân sáng đều rồi cắt đúng tỉ lệ 2:3 nhé.",
          generatedPrompt: `Chỉnh ảnh thẻ quy cách Ảnh 4×6 (40×60mm, tỉ lệ 2:3), phông nền màu trắng trơn đều. Cân bằng sáng đều trên khuôn mặt, giảm bóng gắt và giữ màu da tự nhiên. Cắt khung đúng tỉ lệ đích, cân đối khoảng trống quanh đầu và vai. Lưu ý thêm từ thợ ảnh: Ánh sáng bên má phải hơi tối và khung đang ngang, bạn cân sáng đều rồi cắt đúng tỉ lệ 2:3 nhé. ${FACE_LOCK_SENTENCE}`,
          createdAt: hoursAgo(4),
        },
      ],
      events: [
        {
          id: "evt-demo-rev1-1",
          actorType: "CUSTOMER",
          actorId: null,
          eventType: "ORDER_CREATED",
          payload: { versionNumber: 1, photoSpecCode: "4X6", quantity: 2, totalPrice: 60000 },
          createdAt: hoursAgo(5),
        },
        {
          id: "evt-demo-rev1-2",
          actorType: "STAFF",
          actorId: photoStaffId,
          eventType: "REVISION_REQUESTED",
          payload: {
            photoVersionId: "ver-demo-rev1-v1",
            versionNumber: 1,
            issueTags: ["BAD_LIGHTING", "WRONG_ASPECT_RATIO"],
          },
          createdAt: hoursAgo(4),
        },
      ],
    },
    // 4. APPROVED_WAITING_CONFIRM v1
    {
      id: "ord-demo-apr1",
      orderCode: "ID-20261219-APR1",
      trackingToken: "demo-token-apr1-public",
      customerPhone: "0938445566",
      customerName: "Phạm Đức Huy",
      customerEmail: "duchuy@example.com",
      customerNote: "Gọi ngoài giờ hành chính sau 18h",
      photoSpecCode: "3X4",
      backgroundColor: "BLUE",
      quantity: 1,
      unitPrice: 25000,
      totalPrice: 25000,
      status: "APPROVED_WAITING_CONFIRM",
      revisionCount: 0,
      maxRevisions: 3,
      deliveryMode: null,
      approvedVersionId: "ver-demo-apr1-v1",
      disclaimerAcceptedAt: null,
      paymentConfirmedAt: null,
      paymentConfirmedBy: null,
      expiresAt: null,
      createdAt: hoursAgo(4),
      updatedAt: hoursAgo(1),
      versions: [
        {
          id: "ver-demo-apr1-v1",
          versionNumber: 1,
          width: 600,
          height: 800,
          bg: "BLUE",
          variant: 3,
          warnings: [],
          createdAt: hoursAgo(4),
        },
      ],
      reviews: [
        {
          id: "rev-demo-apr1-1",
          photoVersionId: "ver-demo-apr1-v1",
          staffId: photoStaffId,
          decision: "APPROVED",
          issueTags: [],
          comment: "Ảnh rõ nét, sáng đều, chuẩn khung 3×4.",
          generatedPrompt: null,
          createdAt: hoursAgo(1),
        },
      ],
      events: [
        {
          id: "evt-demo-apr1-1",
          actorType: "CUSTOMER",
          actorId: null,
          eventType: "ORDER_CREATED",
          payload: { versionNumber: 1, photoSpecCode: "3X4", quantity: 1, totalPrice: 25000 },
          createdAt: hoursAgo(4),
        },
        {
          id: "evt-demo-apr1-2",
          actorType: "STAFF",
          actorId: photoStaffId,
          eventType: "PHOTO_APPROVED",
          payload: { photoVersionId: "ver-demo-apr1-v1", versionNumber: 1 },
          createdAt: hoursAgo(1),
        },
      ],
    },
    // 5. PAYMENT_REPORTED (Prepay VietQR waiting staff confirmation)
    {
      id: "ord-demo-pay1",
      orderCode: "ID-20261219-PAY1",
      trackingToken: "demo-token-pay1-public",
      customerPhone: "0977889900",
      customerName: "Võ Thị Lan",
      customerEmail: null,
      photoSpecCode: "VISA_US_5X5",
      backgroundColor: "WHITE",
      quantity: 1,
      unitPrice: 40000,
      totalPrice: 40000,
      status: "PAYMENT_REPORTED",
      revisionCount: 0,
      maxRevisions: 3,
      deliveryMode: "PREPAY_PRINT_NOW",
      approvedVersionId: "ver-demo-pay1-v1",
      disclaimerAcceptedAt: minutesAgo(40),
      paymentConfirmedAt: null,
      paymentConfirmedBy: null,
      expiresAt: null,
      createdAt: hoursAgo(6),
      updatedAt: minutesAgo(18),
      versions: [
        {
          id: "ver-demo-pay1-v1",
          versionNumber: 1,
          width: 800,
          height: 800,
          bg: "WHITE",
          variant: 1,
          warnings: [],
          createdAt: hoursAgo(6),
        },
      ],
      reviews: [
        {
          id: "rev-demo-pay1-1",
          photoVersionId: "ver-demo-pay1-v1",
          staffId: adminId,
          decision: "APPROVED",
          issueTags: [],
          comment: "Đạt chuẩn Visa Mỹ 5×5 nền trắng.",
          generatedPrompt: null,
          createdAt: hoursAgo(3),
        },
      ],
      events: [
        {
          id: "evt-demo-pay1-1",
          actorType: "CUSTOMER",
          actorId: null,
          eventType: "ORDER_CREATED",
          payload: { versionNumber: 1, photoSpecCode: "VISA_US_5X5", quantity: 1, totalPrice: 40000 },
          createdAt: hoursAgo(6),
        },
        {
          id: "evt-demo-pay1-2",
          actorType: "STAFF",
          actorId: adminId,
          eventType: "PHOTO_APPROVED",
          payload: { photoVersionId: "ver-demo-pay1-v1", versionNumber: 1 },
          createdAt: hoursAgo(3),
        },
        {
          id: "evt-demo-pay1-3",
          actorType: "CUSTOMER",
          actorId: null,
          eventType: "ORDER_CONFIRMED",
          payload: { deliveryMode: "PREPAY_PRINT_NOW", approvedVersionId: "ver-demo-pay1-v1" },
          createdAt: minutesAgo(40),
        },
        {
          id: "evt-demo-pay1-4",
          actorType: "CUSTOMER",
          actorId: null,
          eventType: "PAYMENT_REPORTED",
          payload: {},
          createdAt: minutesAgo(18),
        },
      ],
    },
    // 6. RESERVED_AT_SHOP (Pay at shop, held for 5 days)
    {
      id: "ord-demo-shp1",
      orderCode: "ID-20261219-SHP1",
      trackingToken: "demo-token-shp1-public",
      customerPhone: "0918223344",
      customerName: "Đặng Hoàng Nam",
      customerEmail: null,
      photoSpecCode: "4X6",
      backgroundColor: "BLUE",
      quantity: 1,
      unitPrice: 30000,
      totalPrice: 30000,
      status: "RESERVED_AT_SHOP",
      revisionCount: 0,
      maxRevisions: 3,
      deliveryMode: "PAY_AT_SHOP",
      approvedVersionId: "ver-demo-shp1-v1",
      disclaimerAcceptedAt: hoursAgo(2),
      paymentConfirmedAt: null,
      paymentConfirmedBy: null,
      expiresAt: daysFromNow(5),
      createdAt: hoursAgo(8),
      updatedAt: hoursAgo(2),
      versions: [
        {
          id: "ver-demo-shp1-v1",
          versionNumber: 1,
          width: 700,
          height: 1050,
          bg: "BLUE",
          variant: 2,
          warnings: [],
          createdAt: hoursAgo(8),
        },
      ],
      reviews: [
        {
          id: "rev-demo-shp1-1",
          photoVersionId: "ver-demo-shp1-v1",
          staffId: photoStaffId,
          decision: "APPROVED",
          issueTags: [],
          comment: "Đạt chuẩn in 4×6.",
          generatedPrompt: null,
          createdAt: hoursAgo(5),
        },
      ],
      events: [
        {
          id: "evt-demo-shp1-1",
          actorType: "CUSTOMER",
          actorId: null,
          eventType: "ORDER_CREATED",
          payload: { versionNumber: 1, photoSpecCode: "4X6", quantity: 1, totalPrice: 30000 },
          createdAt: hoursAgo(8),
        },
        {
          id: "evt-demo-shp1-2",
          actorType: "STAFF",
          actorId: photoStaffId,
          eventType: "PHOTO_APPROVED",
          payload: { photoVersionId: "ver-demo-shp1-v1", versionNumber: 1 },
          createdAt: hoursAgo(5),
        },
        {
          id: "evt-demo-shp1-3",
          actorType: "CUSTOMER",
          actorId: null,
          eventType: "ORDER_CONFIRMED",
          payload: { deliveryMode: "PAY_AT_SHOP", approvedVersionId: "ver-demo-shp1-v1" },
          createdAt: hoursAgo(2),
        },
      ],
    },
    // 7. READY_FOR_PICKUP (Prepay confirmed + printed)
    {
      id: "ord-demo-prt1",
      orderCode: "ID-20261219-PRT1",
      trackingToken: "demo-token-prt1-public",
      customerPhone: "0966554433",
      customerName: "Bùi Ngọc Mai",
      customerEmail: "ngocmai@example.com",
      photoSpecCode: "3X4",
      backgroundColor: "WHITE",
      quantity: 2,
      unitPrice: 25000,
      totalPrice: 50000,
      status: "READY_FOR_PICKUP",
      revisionCount: 0,
      maxRevisions: 3,
      deliveryMode: "PREPAY_PRINT_NOW",
      approvedVersionId: "ver-demo-prt1-v1",
      disclaimerAcceptedAt: hoursAgo(6),
      paymentConfirmedAt: hoursAgo(4),
      paymentConfirmedBy: adminId,
      expiresAt: null,
      createdAt: hoursAgo(10),
      updatedAt: hoursAgo(1),
      versions: [
        {
          id: "ver-demo-prt1-v1",
          versionNumber: 1,
          width: 600,
          height: 800,
          bg: "WHITE",
          variant: 3,
          warnings: [],
          createdAt: hoursAgo(10),
        },
      ],
      reviews: [
        {
          id: "rev-demo-prt1-1",
          photoVersionId: "ver-demo-prt1-v1",
          staffId: photoStaffId,
          decision: "APPROVED",
          issueTags: [],
          comment: "Đạt chuẩn in ngay.",
          generatedPrompt: null,
          createdAt: hoursAgo(8),
        },
      ],
      events: [
        {
          id: "evt-demo-prt1-1",
          actorType: "CUSTOMER",
          actorId: null,
          eventType: "ORDER_CREATED",
          payload: { versionNumber: 1, photoSpecCode: "3X4", quantity: 2, totalPrice: 50000 },
          createdAt: hoursAgo(10),
        },
        {
          id: "evt-demo-prt1-2",
          actorType: "STAFF",
          actorId: photoStaffId,
          eventType: "PHOTO_APPROVED",
          payload: { photoVersionId: "ver-demo-prt1-v1", versionNumber: 1 },
          createdAt: hoursAgo(8),
        },
        {
          id: "evt-demo-prt1-3",
          actorType: "CUSTOMER",
          actorId: null,
          eventType: "ORDER_CONFIRMED",
          payload: { deliveryMode: "PREPAY_PRINT_NOW", approvedVersionId: "ver-demo-prt1-v1" },
          createdAt: hoursAgo(6),
        },
        {
          id: "evt-demo-prt1-4",
          actorType: "STAFF",
          actorId: adminId,
          eventType: "PAYMENT_CONFIRMED",
          payload: { from: "PAYMENT_REPORTED", to: "PRINTING", amount: 50000 },
          createdAt: hoursAgo(4),
        },
        {
          id: "evt-demo-prt1-5",
          actorType: "STAFF",
          actorId: adminId,
          eventType: "STATUS_CHANGED",
          payload: { from: "PRINTING", to: "READY_FOR_PICKUP" },
          createdAt: hoursAgo(1),
        },
      ],
    },
  ];

  // Note: insert orders with approved_version_id = NULL first, then insert versions, then UPDATE approved_version_id
  // so foreign key constraints are respected cleanly regardless of PRAGMA foreign_keys state.
  for (const ord of demoOrders) {
    statements.push(`
      INSERT OR IGNORE INTO orders (
        id, order_code, tracking_token, customer_phone, customer_name, customer_email, customer_note,
        photo_spec_code, background_color, quantity, unit_price, total_price,
        status, revision_count, max_revisions, delivery_mode, approved_version_id,
        disclaimer_accepted_at, payment_confirmed_at, payment_confirmed_by, expires_at,
        created_at, updated_at
      ) VALUES (
        ${sqlStr(ord.id)}, ${sqlStr(ord.orderCode)}, ${sqlStr(ord.trackingToken)},
        ${sqlStr(ord.customerPhone)}, ${sqlStr(ord.customerName)}, ${sqlStr(ord.customerEmail)}, ${sqlStr(ord.customerNote)},
        ${sqlStr(ord.photoSpecCode)}, ${sqlStr(ord.backgroundColor)},
        ${ord.quantity}, ${ord.unitPrice}, ${ord.totalPrice},
        ${sqlStr(ord.status)}, ${ord.revisionCount}, ${ord.maxRevisions},
        ${sqlStr(ord.deliveryMode)}, NULL,
        ${sqlStr(ord.disclaimerAcceptedAt)}, ${sqlStr(ord.paymentConfirmedAt)},
        ${sqlStr(ord.paymentConfirmedBy)}, ${sqlStr(ord.expiresAt)},
        ${sqlStr(ord.createdAt)}, ${sqlStr(ord.updatedAt)}
      );
    `);

    for (const v of ord.versions) {
      const originalKey = `orders/${ord.id}/v${v.versionNumber}/original.png`;
      const thumbKey = `orders/${ord.id}/v${v.versionNumber}/thumb.png`;

      const originalPng = generateSyntheticPortraitPng(v.width, v.height, v.bg, v.variant);
      const scale = Math.min(1, 320 / Math.max(v.width, v.height));
      const thumbW = Math.max(64, Math.round(v.width * scale));
      const thumbH = Math.max(64, Math.round(v.height * scale));
      const thumbPng = generateSyntheticPortraitPng(thumbW, thumbH, v.bg, v.variant);

      r2Uploads.push({ key: originalKey, buffer: originalPng });
      r2Uploads.push({ key: thumbKey, buffer: thumbPng });

      statements.push(`
        INSERT OR IGNORE INTO order_photo_versions (
          id, order_id, version_number, original_r2_key, thumb_r2_key,
          width, height, file_size, mime_type, client_warnings_json, created_at
        ) VALUES (
          ${sqlStr(v.id)}, ${sqlStr(ord.id)}, ${v.versionNumber},
          ${sqlStr(originalKey)}, ${sqlStr(thumbKey)},
          ${v.width}, ${v.height}, ${originalPng.length}, 'image/png',
          ${sqlStr(JSON.stringify(v.warnings))}, ${sqlStr(v.createdAt)}
        );
      `);
    }

    if (ord.approvedVersionId) {
      statements.push(`
        UPDATE orders
        SET approved_version_id = ${sqlStr(ord.approvedVersionId)}
        WHERE id = ${sqlStr(ord.id)} AND approved_version_id IS NULL;
      `);
    }

    for (const r of ord.reviews) {
      statements.push(`
        INSERT OR IGNORE INTO order_reviews (
          id, order_id, photo_version_id, staff_id, decision,
          issue_tags_json, comment, generated_prompt, created_at
        ) VALUES (
          ${sqlStr(r.id)}, ${sqlStr(ord.id)}, ${sqlStr(r.photoVersionId)},
          ${sqlStr(r.staffId)}, ${sqlStr(r.decision)},
          ${sqlStr(JSON.stringify(r.issueTags))}, ${sqlStr(r.comment)},
          ${sqlStr(r.generatedPrompt)}, ${sqlStr(r.createdAt)}
        );
      `);
    }

    for (const e of ord.events) {
      statements.push(`
        INSERT OR IGNORE INTO order_events (
          id, order_id, actor_type, actor_id, event_type, payload_json, created_at
        ) VALUES (
          ${sqlStr(e.id)}, ${sqlStr(ord.id)}, ${sqlStr(e.actorType)},
          ${sqlStr(e.actorId)}, ${sqlStr(e.eventType)},
          ${sqlStr(JSON.stringify(e.payload))}, ${sqlStr(e.createdAt)}
        );
      `);
    }
  }

  return { sql: statements.join("\n"), r2Uploads };
}

function main() {
  mkdirSync(TMP_DIR, { recursive: true });
  try {
    const { sql, r2Uploads } = buildSqlAndR2Fixtures();
    const sqlPath = path.join(TMP_DIR, "seed.sql");
    writeFileSync(sqlPath, sql, "utf8");

    console.log(
      `[seed] Executing local D1 seed (${isDemo ? "default + 7 demo orders" : "default staff & settings"})...`
    );
    runWrangler(["d1", "execute", DB_NAME, "--local", "--file", sqlPath]);

    if (r2Uploads.length > 0) {
      console.log(`[seed] Uploading ${r2Uploads.length} synthetic PNG fixtures to local R2...`);
      for (let i = 0; i < r2Uploads.length; i++) {
        const item = r2Uploads[i];
        const filePath = path.join(TMP_DIR, `fixture-${i}.png`);
        writeFileSync(filePath, item.buffer);
        runWrangler([
          "r2",
          "object",
          "put",
          `${R2_BUCKET}/${item.key}`,
          "--file",
          filePath,
          "--content-type",
          "image/png",
          "--local",
        ]);
      }
    }

    console.log("[seed] Done! Default logins: admin/admin123 (admin), thoanh/tho123 (photographer).");
    if (isDemo) {
      console.log(
        "[seed] Demo order codes: ID-20261219-8F2A, ID-20261219-K9P4, ID-20261219-REV1, ID-20261219-APR1, ID-20261219-PAY1, ID-20261219-SHP1, ID-20261219-PRT1"
      );
    }
  } finally {
    rmSync(TMP_DIR, { recursive: true, force: true });
  }
}

main();
