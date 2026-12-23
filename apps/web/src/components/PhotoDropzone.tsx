import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  buildPhotoPrompt,
  type BackgroundColor,
  type PhotoSpec,
} from '@id-photo/shared';
import { AlertTriangle, CheckCircle2, Loader2, Upload } from 'lucide-react';
import { analyzeImageFile, type AnalyzedPhoto } from '../lib/image-tools';
import { formatFileSize } from '../lib/format';
import { PromptBox } from './PromptBox';

interface PhotoDropzoneProps {
  spec: PhotoSpec;
  backgroundColor: BackgroundColor;
  photo: AnalyzedPhoto | null;
  onPhotoChange: (photo: AnalyzedPhoto | null) => void;
  emptyTitle?: string;
  emptySubtitle?: string;
  showPromptOnWarning?: boolean;
  disabled?: boolean;
}

export function PhotoDropzone({
  spec,
  backgroundColor,
  photo,
  onPhotoChange,
  emptyTitle = 'Tải ảnh từ thiết bị',
  emptySubtitle = 'JPG, PNG, WebP · Tối đa 20 MB',
  showPromptOnWarning = true,
  disabled = false,
}: PhotoDropzoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);
  useEffect(() => () => { requestId.current += 1; }, []);

  async function handleFile(file: File | undefined) {
    if (!file || disabled) return;
    const id = ++requestId.current;
    setError(null);
    onPhotoChange(null);
    setIsAnalyzing(true);
    try {
      const analyzed = await analyzeImageFile(file, spec);
      if (requestId.current !== id) {
        URL.revokeObjectURL(analyzed.previewUrl);
        return;
      }
      onPhotoChange(analyzed);
    } catch (err) {
      if (requestId.current === id) setError(err instanceof Error ? err.message : 'Không thể đọc tệp ảnh.');
    } finally {
      if (requestId.current === id) {
        setIsAnalyzing(false);
        if (inputRef.current) inputRef.current.value = '';
      }
    }
  }

  function handleInputChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    void handleFile(file);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(false);
    if (disabled) return;
    const file = e.dataTransfer.files?.[0];
    void handleFile(file);
  }

  const promptResult =
    photo && photo.warnings.length > 0 && showPromptOnWarning
      ? buildPhotoPrompt({
          spec,
          backgroundColor,
          clientWarnings: photo.warnings,
        })
      : null;

  return (
    <div className="space-y-3">
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={handleInputChange}
        className="hidden"
        disabled={disabled}
      />

      {!photo ? (
        <div
          role="button"
          tabIndex={disabled ? -1 : 0}
          onClick={() => !disabled && inputRef.current?.click()}
          onKeyDown={(e) => {
            if (!disabled && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            if (!disabled) setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-8 text-center transition ${
            isDragging
              ? 'border-[#0D7A6F] bg-[#EBF7F4]'
              : 'border-[#D1D5DB] bg-white hover:border-[#0D7A6F]/60 hover:bg-[#FAF9F6]'
          } ${disabled ? 'cursor-not-allowed opacity-60' : ''}`}
        >
          {isAnalyzing ? (
            <Loader2 className="h-7 w-7 animate-spin text-[#0D7A6F]" />
          ) : (
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#EBF7F4] text-[#0D7A6F]">
              <Upload className="h-5 w-5" />
            </div>
          )}
          <p className="mt-3 text-base font-bold text-[#111827]">
            {isAnalyzing ? 'Đang kiểm tra ảnh...' : emptyTitle}
          </p>
          <p className="mt-1 text-sm text-[#6B7280]">{emptySubtitle}</p>
        </div>
      ) : (
        <div className="studio-card p-3.5 sm:p-4">
          <div className="flex items-start gap-3.5">
            <div className="h-28 w-22 shrink-0 overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] sm:h-32 sm:w-24">
              <img
                src={photo.previewUrl}
                alt="Ảnh xem trước"
                className="h-full w-full object-cover"
              />
            </div>

            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="truncate text-base font-bold text-[#111827]">{photo.file.name}</p>
              <p className="text-sm text-[#6B7280]">
                {photo.width} × {photo.height} px · {formatFileSize(photo.fileSize)}
              </p>

              {photo.warnings.length === 0 ? (
                <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span>Ảnh đủ độ phân giải và đúng tỉ lệ</span>
                </div>
              ) : (
                <div className="space-y-1.5 pt-0.5">
                  {photo.warnings.map((w) => (
                    <div
                      key={w.code}
                      className="flex items-start gap-2 rounded-xl border border-[#F59E0B]/50 bg-[#FFF7E6] px-2.5 py-2 text-xs leading-relaxed text-[#92400E]"
                    >
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#D97706]" />
                      <span>{w.message}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="pt-1">
                <button
                  type="button"
                  disabled={disabled || isAnalyzing}
                  onClick={() => inputRef.current?.click()}
                  className="text-sm font-semibold text-[#0D7A6F] underline underline-offset-4 transition hover:text-[#0B665C] disabled:opacity-50"
                >
                  {isAnalyzing ? 'Đang kiểm tra...' : 'Đổi ảnh'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {promptResult && (
        <div className="space-y-1.5">
          <PromptBox
            title="Gợi ý chỉnh ảnh trước khi gửi (tuỳ chọn)"
            targetAspectRatio={promptResult.targetAspectRatio}
            prompt={promptResult.prompt}
          />
          <p className="text-xs text-[#6B7280]">
            Cảnh báo kỹ thuật không chặn gửi ảnh — bạn vẫn có thể gửi để tiệm kiểm tra trực tiếp.
          </p>
        </div>
      )}
    </div>
  );
}
