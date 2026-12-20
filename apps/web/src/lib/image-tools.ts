import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_ORIGINAL_FILE_SIZE,
  type ClientPhotoWarning,
  type PhotoSpec,
} from '@id-photo/shared';
import { formatRatio } from './format';

export interface AnalyzedPhoto {
  file: File;
  thumbnailFile: File;
  previewUrl: string;
  width: number;
  height: number;
  fileSize: number;
  mimeType: string;
  warnings: ClientPhotoWarning[];
}

export function evaluatePhotoWarnings(
  width: number,
  height: number,
  spec: PhotoSpec
): ClientPhotoWarning[] {
  const warnings: ClientPhotoWarning[] = [];

  const shortEdge = Math.min(width, height);
  const dpiW = width / (spec.widthMm / 25.4);
  const dpiH = height / (spec.heightMm / 25.4);
  const effectiveDpi = Math.min(dpiW, dpiH);

  if (shortEdge < spec.minShortEdgePx || effectiveDpi < 150) {
    warnings.push({
      code: 'LOW_RESOLUTION',
      message: `Ảnh hiện tại ${width} × ${height} px (${Math.round(effectiveDpi)} DPI), có thể bị mờ khi in khổ ${spec.label}. Khuyến nghị cạnh ngắn từ ${spec.minShortEdgePx} px trở lên.`,
    });
  }

  const targetRatio = spec.ratioWidth / spec.ratioHeight;
  const actualRatio = width / height;
  const relativeDeviation = Math.abs(actualRatio - targetRatio) / targetRatio;
  const isLandscapeForPortrait = spec.ratioWidth < spec.ratioHeight && width > height;

  if (isLandscapeForPortrait || relativeDeviation > 0.12) {
    const actualRatioLabel = formatRatio(width, height);
    const targetRatioLabel = `${spec.ratioWidth}:${spec.ratioHeight}`;
    warnings.push({
      code: 'WRONG_ASPECT_RATIO',
      message: isLandscapeForPortrait
        ? `Ảnh đang nằm ngang (${actualRatioLabel}) trong khi khổ ${spec.label} cần khung dọc (${targetRatioLabel}).`
        : `Tỉ lệ ảnh hiện tại (${actualRatioLabel}) chênh lệch so với khung ${targetRatioLabel} của khổ ${spec.label}.`,
    });
  }

  return warnings;
}

function loadImageElement(objectUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Không thể giải mã ảnh. Tệp có thể bị hỏng hoặc sai định dạng.'));
    img.src = objectUrl;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

async function generateThumbnailFromImage(
  img: HTMLImageElement,
  sourceWidth: number,
  sourceHeight: number,
  maxEdge = 640
): Promise<File> {
  const scale = Math.min(1, maxEdge / Math.max(sourceWidth, sourceHeight));
  const targetW = Math.max(1, Math.round(sourceWidth * scale));
  const targetH = Math.max(1, Math.round(sourceHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Trình duyệt không hỗ trợ xử lý ảnh.');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, targetW, targetH);

  // Prefer WebP 0.8 (fallback to JPEG if browser cannot encode WebP)
  let blob = await canvasToBlob(canvas, 'image/webp', 0.8);
  let mimeType = 'image/webp';
  let ext = 'webp';

  if (!blob || blob.type !== 'image/webp') {
    blob = await canvasToBlob(canvas, 'image/jpeg', 0.82);
    mimeType = 'image/jpeg';
    ext = 'jpg';
  }

  // Step down slightly if still above 180 KB to stay within target 50-150 KB
  if (blob && blob.size > 180 * 1024) {
    const smaller = await canvasToBlob(canvas, mimeType, 0.72);
    if (smaller && smaller.size < blob.size) {
      blob = smaller;
    }
  }

  if (!blob) {
    throw new Error('Không thể tạo ảnh thu nhỏ.');
  }

  return new File([blob], `thumb.${ext}`, { type: mimeType });
}

export async function analyzeImageFile(file: File, spec: PhotoSpec): Promise<AnalyzedPhoto> {
  if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.type as (typeof ALLOWED_IMAGE_MIME_TYPES)[number])) {
    throw new Error('Chỉ hỗ trợ tệp ảnh JPG, PNG hoặc WebP.');
  }

  if (file.size === 0) {
    throw new Error('Tệp ảnh trống, vui lòng chọn ảnh khác.');
  }

  if (file.size > MAX_ORIGINAL_FILE_SIZE) {
    throw new Error('Ảnh vượt quá dung lượng tối đa 20 MB. Vui lòng chọn tệp nhẹ hơn.');
  }

  const previewUrl = URL.createObjectURL(file);

  try {
    const img = await loadImageElement(previewUrl);
    const width = img.naturalWidth;
    const height = img.naturalHeight;

    if (!width || !height) {
      throw new Error('Không thể đọc kích thước ảnh. Tệp có thể bị hỏng.');
    }

    const warnings = evaluatePhotoWarnings(width, height, spec);
    const thumbnailFile = await generateThumbnailFromImage(img, width, height, 640);

    return {
      file,
      thumbnailFile,
      previewUrl,
      width,
      height,
      fileSize: file.size,
      mimeType: file.type,
      warnings,
    };
  } catch (err) {
    URL.revokeObjectURL(previewUrl);
    throw err;
  }
}
