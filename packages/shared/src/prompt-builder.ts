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

  const framing = `Với mẫu ${spec.label}, bạn căn khung ${spec.widthMm}×${spec.heightMm} mm, tỉ lệ ${targetAspectRatio}.`;
  const backgroundAdvice =
    effectiveBg === 'ORIGINAL'
      ? 'Bạn giữ nguyên màu nền theo ảnh gốc nhé.'
      : `Bạn dùng nền ${BACKGROUND_COLOR_LABELS[effectiveBg].toLowerCase()} trơn, đều màu nhé.`;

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

  const parts = [`${framing} ${backgroundAdvice}`];
  const tips = ISSUE_TAG_DEFINITIONS.filter(({ code }) => tagSet.has(code)).map(
    ({ promptSnippet }) => `- ${promptSnippet}`,
  );
  if (tips.length > 0) {
    parts.push(tips.join('\n'));
  }

  const trimmedComment = staffComment?.trim();
  if (trimmedComment) {
    const punctuated = /[.!?…]$/.test(trimmedComment)
      ? trimmedComment
      : `${trimmedComment}.`;
    parts.push(`Tiệm nhắn thêm: ${punctuated}`);
  }

  parts.push(FACE_LOCK_SENTENCE);

  return {
    targetAspectRatio,
    prompt: parts.join('\n\n'),
  };
}
