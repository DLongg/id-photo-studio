import {
  BACKGROUND_COLOR_LABELS,
  FACE_LOCK_SENTENCE,
  ISSUE_TAG_DEFINITIONS,
} from './constants.js';
import type {
  BackgroundColor,
  ClientPhotoWarning,
  IssueTagCode,
  PhotoSpec,
} from './types.js';

export interface BuildPhotoPromptInput {
  spec: Pick<
    PhotoSpec,
    'label' | 'widthMm' | 'heightMm' | 'ratioWidth' | 'ratioHeight' | 'requiredBg'
  >;
  backgroundColor: BackgroundColor;
  issueTags?: readonly IssueTagCode[];
  clientWarnings?: readonly ClientPhotoWarning[];
  staffComment?: string | null;
}

export interface BuildPhotoPromptResult {
  targetAspectRatio: string;
  prompt: string;
}

export function buildPhotoPrompt(
  input: BuildPhotoPromptInput,
): BuildPhotoPromptResult {
  const { spec, backgroundColor, issueTags, clientWarnings, staffComment } =
    input;
  const targetAspectRatio = `${spec.ratioWidth}:${spec.ratioHeight}`;
  const effectiveBg = spec.requiredBg ?? backgroundColor;

  const opening =
    effectiveBg === 'ORIGINAL'
      ? `Chỉnh ảnh thẻ quy cách ${spec.label} (${spec.widthMm}×${spec.heightMm}mm, tỉ lệ ${targetAspectRatio}), giữ nguyên màu phông nền theo file gốc.`
      : `Chỉnh ảnh thẻ quy cách ${spec.label} (${spec.widthMm}×${spec.heightMm}mm, tỉ lệ ${targetAspectRatio}), phông nền màu ${BACKGROUND_COLOR_LABELS[effectiveBg].toLowerCase()} trơn đều.`;

  const tagSet = new Set<IssueTagCode>();
  if (issueTags) {
    for (const code of issueTags) {
      tagSet.add(code);
    }
  }
  if (clientWarnings) {
    for (const warning of clientWarnings) {
      tagSet.add(warning.code);
    }
  }

  const parts: string[] = [opening];

  for (const definition of ISSUE_TAG_DEFINITIONS) {
    if (tagSet.has(definition.code)) {
      parts.push(definition.promptSnippet);
    }
  }

  const trimmedComment = staffComment?.trim();
  if (trimmedComment) {
    const punctuated = /[.!?…]$/.test(trimmedComment)
      ? trimmedComment
      : `${trimmedComment}.`;
    parts.push(`Lưu ý thêm từ thợ ảnh: ${punctuated}`);
  }

  parts.push(FACE_LOCK_SENTENCE);

  return {
    targetAspectRatio,
    prompt: parts.join(' '),
  };
}
