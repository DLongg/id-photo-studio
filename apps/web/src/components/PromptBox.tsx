import { MessageSquareText } from 'lucide-react';
import { CopyButton } from './CopyButton';

interface PromptBoxProps {
  title?: string;
  targetAspectRatio?: string;
  prompt: string;
  className?: string;
}

export function PromptBox({
  title = 'Hướng dẫn chỉnh ảnh',
  targetAspectRatio,
  prompt,
  className = '',
}: PromptBoxProps) {
  if (!prompt.trim()) return null;

  return (
    <div
      className={`rounded-2xl border border-[#0D7A6F]/20 bg-[#EBF7F4] p-4 text-[#111827] ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MessageSquareText className="h-4 w-4 text-[#0D7A6F]" />
          <h3 className="text-sm font-bold text-[#111827]">{title}</h3>
          {targetAspectRatio && (
            <span className="rounded-full bg-white/80 px-2 py-0.5 text-xs font-semibold text-[#0D7A6F] border border-[#0D7A6F]/20">
              Tỉ lệ đích {targetAspectRatio}
            </span>
          )}
        </div>
        <CopyButton value={prompt} label="Sao chép" copiedLabel="Đã sao chép" variant="subtle" />
      </div>
      <p className="mt-2.5 text-sm leading-relaxed text-[#1F2937] whitespace-pre-line">{prompt}</p>
    </div>
  );
}
