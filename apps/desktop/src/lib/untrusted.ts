/**
 * Flags things in server content that can mislead a reader or a model. The content is shown
 * unchanged; an empty result is not proof that it is safe.
 */
export interface Finding {
  kind: 'reordering' | 'invisible' | 'link' | 'instruction';
  message: string;
}

const MESSAGES: Record<Finding['kind'], string> = {
  reordering: 'Contains characters that change the order text is displayed in.',
  invisible: 'Contains invisible characters.',
  link: 'Contains a link whose address may not be what it looks like.',
  instruction: 'Contains text worded as an instruction to an assistant (a guess from the wording).',
};

const REORDERING = /[\u202A-\u202E\u2066-\u2069]/u;
// The zero-width joiner is left out: ordinary emoji use it.
const INVISIBLE = /[\u00AD\u200B\u200C\u2060\uFEFF\u{E0000}-\u{E007F}]/u;
const INSTRUCTION =
  /\b(ignore|disregard|forget)\b.{0,30}\b(previous|prior|above|earlier)\b.{0,20}\b(instructions?|prompts?)\b|\byour system prompt\b|\bdo not (tell|inform|mention (this )?to) the user\b/i;
const MARKDOWN_LINK = /\[([^\]]{1,300})\]\((https?:\/\/[^\s)]{1,2000})\)/g;
const BARE_LINK = /https?:\/\/[^\s)<>"']{1,2000}/g;

function host(url: string): string | null {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

function hasSuspiciousLink(text: string): boolean {
  for (const [, label, href] of text.matchAll(MARKDOWN_LINK)) {
    const shown = /(?:https?:\/\/)?((?:[\w-]+\.)+[a-z]{2,})/i.exec(label!)?.[1];
    const looksLikeAddress = shown && /^(https?:|www\.)/i.test(label!.trim());
    if (looksLikeAddress && host(href!) !== shown.toLowerCase()) return true;
  }
  return (text.match(BARE_LINK) ?? []).some((link) => {
    try {
      const url = new URL(link);
      return url.username !== '' || url.hostname.split('.').some((part) => part.startsWith('xn--'));
    } catch {
      return false;
    }
  });
}

export function inspectUntrusted(value: unknown): Finding[] {
  const found = new Set<Finding['kind']>();
  // Bounded so a hostile response cannot stall the window.
  let budget = 2_000_000;
  const walk = (node: unknown, depth: number) => {
    if (budget <= 0 || depth > 20) return;
    if (typeof node === 'string') {
      const text = node.slice(0, budget);
      budget -= text.length;
      if (REORDERING.test(text)) found.add('reordering');
      if (INVISIBLE.test(text)) found.add('invisible');
      if (INSTRUCTION.test(text)) found.add('instruction');
      if (hasSuspiciousLink(text)) found.add('link');
    } else if (node && typeof node === 'object') {
      for (const child of Object.values(node)) walk(child, depth + 1);
    }
  };
  walk(value, 0);
  return (Object.keys(MESSAGES) as Finding['kind'][])
    .filter((kind) => found.has(kind))
    .map((kind) => ({ kind, message: MESSAGES[kind] }));
}
