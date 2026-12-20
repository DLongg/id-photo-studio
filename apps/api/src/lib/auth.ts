import { sign, verify } from "hono/jwt";
import type { StaffRole } from "@id-photo/shared";
import type { StaffSession } from "../env.js";

const PBKDF2_PREFIX = "pbkdf2_sha256";
const DEFAULT_PBKDF2_ITERATIONS = 100_000;
const SALT_BYTES = 16;
const DERIVED_BITS = 256;
const JWT_EXPIRY_SECONDS = 7 * 24 * 60 * 60; // 7 days
const DEFAULT_MEDIA_TTL_SECONDS = 15 * 60; // 15 minutes

function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array | null {
  if (hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) {
    return null;
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function derivePbkdf2Bits(
  password: string,
  salt: Uint8Array,
  iterations: number
): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt,
      iterations,
    },
    keyMaterial,
    DERIVED_BITS
  );
  return new Uint8Array(derived);
}

export async function hashPassword(
  password: string,
  iterations: number = DEFAULT_PBKDF2_ITERATIONS
): Promise<string> {
  const salt = new Uint8Array(SALT_BYTES);
  crypto.getRandomValues(salt);
  const derived = await derivePbkdf2Bits(password, salt, iterations);
  return `${PBKDF2_PREFIX}$${iterations}$${bytesToHex(salt)}$${bytesToHex(derived)}`;
}

export async function verifyPassword(
  password: string,
  storedHash: string
): Promise<boolean> {
  const parts = storedHash.split("$");
  if (parts.length !== 4 || parts[0] !== PBKDF2_PREFIX) {
    return false;
  }
  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 10_000 || iterations > 1_000_000) {
    return false;
  }
  const salt = hexToBytes(parts[2]);
  const expected = hexToBytes(parts[3]);
  if (!salt || !expected) {
    return false;
  }
  const actual = await derivePbkdf2Bits(password, salt, iterations);
  return timingSafeEqual(actual, expected);
}

export async function signStaffJwt(
  staff: StaffSession,
  secret: string
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return sign(
    {
      sub: staff.id,
      username: staff.username,
      displayName: staff.displayName,
      role: staff.role,
      iat: now,
      exp: now + JWT_EXPIRY_SECONDS,
    },
    secret,
    "HS256"
  );
}

export async function verifyStaffJwt(
  token: string,
  secret: string
): Promise<StaffSession | null> {
  try {
    const payload = await verify(token, secret, "HS256");
    if (
      typeof payload.sub !== "string" ||
      typeof payload.username !== "string" ||
      typeof payload.displayName !== "string" ||
      (payload.role !== "admin" && payload.role !== "photographer")
    ) {
      return null;
    }
    return {
      id: payload.sub,
      username: payload.username,
      displayName: payload.displayName,
      role: payload.role as StaffRole,
    };
  } catch {
    return null;
  }
}

async function computeMediaHmacHex(
  key: string,
  exp: number,
  secret: string
): Promise<string> {
  const encoder = new TextEncoder();
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBuf = await crypto.subtle.sign(
    "HMAC",
    cryptoKey,
    encoder.encode(`${key}:${exp}`)
  );
  return bytesToHex(new Uint8Array(sigBuf));
}

export async function buildSignedMediaUrl(
  key: string,
  secret: string,
  ttlSeconds: number = DEFAULT_MEDIA_TTL_SECONDS
): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const sig = await computeMediaHmacHex(key, exp, secret);
  const params = new URLSearchParams({
    key,
    exp: String(exp),
    sig,
  });
  return `/api/v1/media?${params.toString()}`;
}

export async function verifyMediaSignature(
  key: string,
  expStr: string,
  sig: string,
  secret: string
): Promise<{ valid: boolean; expired: boolean; remainingSeconds: number }> {
  if (!key || !expStr || !sig || !/^\d+$/.test(expStr)) {
    return { valid: false, expired: false, remainingSeconds: 0 };
  }
  const exp = Number(expStr);
  if (!Number.isSafeInteger(exp)) {
    return { valid: false, expired: false, remainingSeconds: 0 };
  }
  const expectedHex = await computeMediaHmacHex(key, exp, secret);
  const providedBytes = hexToBytes(sig);
  const expectedBytes = hexToBytes(expectedHex);
  if (!providedBytes || !expectedBytes || !timingSafeEqual(providedBytes, expectedBytes)) {
    return { valid: false, expired: false, remainingSeconds: 0 };
  }
  const now = Math.floor(Date.now() / 1000);
  const remainingSeconds = exp - now;
  if (remainingSeconds <= 0) {
    return { valid: false, expired: true, remainingSeconds: 0 };
  }
  return { valid: true, expired: false, remainingSeconds };
}
