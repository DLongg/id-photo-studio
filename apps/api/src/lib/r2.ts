import { MAX_ORIGINAL_FILE_SIZE, MAX_THUMB_FILE_SIZE } from "@id-photo/shared";
import { AppError } from "./errors.js";

export type SupportedImageMime = "image/jpeg" | "image/png" | "image/webp";

export interface ValidatedImageFile {
  bytes: ArrayBuffer;
  mimeType: SupportedImageMime;
  ext: "jpg" | "png" | "webp";
  size: number;
}

export function detectImageMime(bytes: Uint8Array): SupportedImageMime | null {
  if (bytes.length < 12) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }

  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }

  return null;
}

export function mimeToExtension(mimeType: SupportedImageMime): "jpg" | "png" | "webp" {
  switch (mimeType) {
    case "image/jpeg":
      return "jpg";
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
  }
}

export async function validateUploadedImage(
  file: File,
  kind: "original" | "thumbnail"
): Promise<ValidatedImageFile> {
  const maxBytes = kind === "original" ? MAX_ORIGINAL_FILE_SIZE : MAX_THUMB_FILE_SIZE;

  if (file.size <= 0) {
    throw new AppError(
      400,
      "EMPTY_IMAGE",
      kind === "original" ? "Tệp ảnh gốc đang rỗng." : "Tệp ảnh thu nhỏ đang rỗng."
    );
  }

  if (file.size > maxBytes) {
    const limitMb = Math.round(maxBytes / (1024 * 1024));
    throw new AppError(
      413,
      "FILE_TOO_LARGE",
      kind === "original"
        ? `Ảnh gốc vượt quá giới hạn ${limitMb} MB.`
        : `Ảnh thu nhỏ vượt quá giới hạn ${limitMb} MB.`,
      { maxBytes, actualBytes: file.size, kind }
    );
  }

  const bytes = await file.arrayBuffer();
  if (bytes.byteLength <= 0) {
    throw new AppError(400, "EMPTY_IMAGE", "Không đọc được nội dung tệp ảnh.");
  }
  if (bytes.byteLength > maxBytes) {
    throw new AppError(413, "FILE_TOO_LARGE", "Tệp ảnh vượt quá dung lượng cho phép.");
  }

  const mimeType = detectImageMime(new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 16)));
  if (!mimeType) {
    throw new AppError(
      415,
      "UNSUPPORTED_MEDIA_TYPE",
      "Chỉ hỗ trợ ảnh định dạng JPEG, PNG hoặc WebP hợp lệ."
    );
  }

  return {
    bytes,
    mimeType,
    ext: mimeToExtension(mimeType),
    size: bytes.byteLength,
  };
}

export function buildVersionR2Keys(
  orderId: string,
  versionNumber: number,
  originalExt: string,
  thumbExt: string,
  uploadId?: string,
): { originalKey: string; thumbKey: string } {
  // Revision attempts use isolated keys so a losing concurrent upload never
  // overwrites or deletes the winner's objects.
  const prefix = `orders/${orderId}/v${versionNumber}${uploadId ? `/${uploadId}` : ""}`;
  return {
    originalKey: `${prefix}/original.${originalExt}`,
    thumbKey: `${prefix}/thumb.${thumbExt}`,
  };
}

export async function putImageObject(
  bucket: R2Bucket,
  key: string,
  bytes: ArrayBuffer,
  mimeType: string
): Promise<void> {
  await bucket.put(key, bytes, {
    httpMetadata: {
      contentType: mimeType,
      cacheControl: "private, max-age=300",
    },
  });
}

export async function uploadVersionPhotosToR2(
  bucket: R2Bucket,
  orderId: string,
  versionNumber: number,
  original: ValidatedImageFile,
  thumbnail: ValidatedImageFile | null,
  uploadId?: string,
): Promise<{ originalKey: string; thumbKey: string; uploadedKeys: string[] }> {
  const keys = buildVersionR2Keys(
    orderId,
    versionNumber,
    original.ext,
    thumbnail ? thumbnail.ext : original.ext,
    uploadId,
  );
  const uploadedKeys: string[] = [];

  try {
    await putImageObject(bucket, keys.originalKey, original.bytes, original.mimeType);
    uploadedKeys.push(keys.originalKey);

    if (thumbnail) {
      await putImageObject(bucket, keys.thumbKey, thumbnail.bytes, thumbnail.mimeType);
      uploadedKeys.push(keys.thumbKey);
      return {
        originalKey: keys.originalKey,
        thumbKey: keys.thumbKey,
        uploadedKeys,
      };
    }

    // Fallback when client omits thumbnail: point thumbKey to originalKey without duplicating bytes
    return {
      originalKey: keys.originalKey,
      thumbKey: keys.originalKey,
      uploadedKeys,
    };
  } catch (err) {
    await deleteR2Keys(bucket, uploadedKeys);
    throw err;
  }
}

export async function getImageObject(
  bucket: R2Bucket,
  key: string
): Promise<R2ObjectBody | null> {
  return bucket.get(key);
}

export async function deleteR2Keys(
  bucket: R2Bucket,
  keys: string[]
): Promise<number> {
  const uniqueKeys = Array.from(new Set(keys.filter((k) => k.length > 0)));
  if (uniqueKeys.length === 0) return 0;

  let existingCount = 0;
  for (const key of uniqueKeys) {
    const head = await bucket.head(key);
    if (head) existingCount++;
  }

  await bucket.delete(uniqueKeys);
  return existingCount;
}
