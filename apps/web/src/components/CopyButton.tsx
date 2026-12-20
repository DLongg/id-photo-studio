import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface CopyButtonProps {
  value: string;
  label?: string;
  copiedLabel?: string;
  variant?: 'outline' | 'icon' | 'subtle';
  className?: string;
  ariaLabel?: string;
}

export function CopyButton({
  value,
  label = 'Sao chép',
  copiedLabel = 'Đã sao chép',
  variant = 'outline',
  className = '',
  ariaLabel,
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = value;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      } finally {
        document.body.removeChild(textarea);
      }
    }
  }

  if (variant === 'icon') {
    return (
      <button
        type="button"
        onClick={handleCopy}
        aria-label={ariaLabel || label}
        title={copied ? copiedLabel : label}
        className={`inline-flex items-center gap-1 rounded-lg p-1.5 text-[#0D7A6F] transition hover:bg-[#EBF7F4] active:scale-95 ${className}`}
      >
        {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
        {copied && <span className="text-xs font-medium text-emerald-700">{copiedLabel}</span>}
      </button>
    );
  }

  const base =
    variant === 'subtle'
      ? 'border border-[#0D7A6F]/30 bg-white text-[#0D7A6F] hover:bg-[#EBF7F4]'
      : 'border border-[#0D7A6F] bg-white text-[#0D7A6F] hover:bg-[#EBF7F4]';

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-semibold transition active:scale-[0.98] ${base} ${className}`}
    >
      {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
      <span>{copied ? copiedLabel : label}</span>
    </button>
  );
}
