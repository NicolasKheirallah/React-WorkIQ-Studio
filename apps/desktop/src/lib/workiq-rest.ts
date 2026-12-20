import {
  buildChatTurnBody,
  chatDraftProblem,
  DEFAULT_CHAT_DRAFT,
  parseFileUris,
  type ChatDraft,
} from './chat';
import type { CopilotChatResult, CopilotChatStreamResult } from './chat';
import type { AuthRequest } from './ipc-types';

export type WorkIqRestVersion = 'production' | 'beta';
export const WORKIQ_REST_SCOPE = 'WorkIQAgent.Ask';
export const WORKIQ_REST_BASE = 'https://workiq.svc.cloud.microsoft/rest';
export const WORKIQ_REST_BETA_BASE = 'https://workiq.svc.cloud.microsoft/rest/beta';
export const WORKIQ_REST_MAX_CONTEXT_ITEMS = 25;
export const WORKIQ_REST_MAX_CONTEXT_ITEM_CHARS = 4000;

export interface WorkIqRestDraft extends ChatDraft {
  /** One additionalContext `{ text }` or `{ text, description }` (using `text | description`) item per non-empty line. */
  additionalContextText: string;
  latitude?: string;
  longitude?: string;
  countryOrRegion?: string;
}

export const DEFAULT_WORKIQ_REST_DRAFT: WorkIqRestDraft = {
  ...DEFAULT_CHAT_DRAFT,
  additionalContextText: '',
  latitude: '',
  longitude: '',
  countryOrRegion: '',
};

export interface WorkIqRestCreateRequest {
  auth: AuthRequest;
  version: WorkIqRestVersion;
}

export interface WorkIqRestTurnRequest {
  auth: AuthRequest;
  version: WorkIqRestVersion;
  conversationId: string;
  message: string;
  timeZone: string;
  fileUris: string[];
  webEnabled: boolean;
  additionalContext: string[];
  latitude?: number;
  longitude?: number;
  countryOrRegion?: string;
}

export type WorkIqRestResult = CopilotChatResult;
export type WorkIqRestStreamResult = CopilotChatStreamResult;

export function restBase(version: WorkIqRestVersion): string {
  return version === 'beta' ? WORKIQ_REST_BETA_BASE : WORKIQ_REST_BASE;
}

export function parseAdditionalContext(text: string): string[] {
  const seen = new Set<string>();
  const items: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const value = line.trim();
    if (!value || seen.has(value)) continue;
    seen.add(value);
    items.push(value);
  }
  return items;
}

/**
 * Shared chat draft checks cover message, time zone, file URI bounds and web grounding.
 * Additional context has only a clearly-labelled local guard; the reviewed docs publish no limit.
 */
export function workIqRestDraftProblem(draft: WorkIqRestDraft): string | null {
  const base = chatDraftProblem(draft);
  if (base) return base;
  const items = parseAdditionalContext(draft.additionalContextText);
  if (items.length > WORKIQ_REST_MAX_CONTEXT_ITEMS) {
    return `At most ${WORKIQ_REST_MAX_CONTEXT_ITEMS} additional-context lines can be sent in one turn. This is a Studio local guard, not a documented Microsoft limit.`;
  }
  const tooLong = items.findIndex(
    (item) => Array.from(item).length > WORKIQ_REST_MAX_CONTEXT_ITEM_CHARS,
  );
  if (tooLong >= 0) {
    const length = Array.from(items[tooLong]!).length;
    return `Additional-context item ${tooLong + 1} is ${length.toLocaleString()} characters; this client's local guard is ${WORKIQ_REST_MAX_CONTEXT_ITEM_CHARS.toLocaleString()}.`;
  }
  const latRaw = (draft.latitude ?? '').trim();
  if (latRaw) {
    const lat = Number(latRaw);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      return 'locationHint.latitude must be a number between -90 and 90.';
    }
  }
  const lonRaw = (draft.longitude ?? '').trim();
  if (lonRaw) {
    const lon = Number(lonRaw);
    if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
      return 'locationHint.longitude must be a number between -180 and 180.';
    }
  }
  return null;
}

/** Work IQ REST chat uses the same documented message/location/contextual shape as Chat API. */
export function buildWorkIqRestTurnBody(draft: WorkIqRestDraft): Record<string, unknown> {
  const body = buildChatTurnBody({ ...draft, additionalContextText: '' });
  const hint = body.locationHint as Record<string, unknown>;
  const latRaw = (draft.latitude ?? '').trim();
  const lonRaw = (draft.longitude ?? '').trim();
  const country = (draft.countryOrRegion ?? '').trim();
  if (latRaw && Number.isFinite(Number(latRaw))) hint.latitude = Number(latRaw);
  if (lonRaw && Number.isFinite(Number(lonRaw))) hint.longitude = Number(lonRaw);
  if (country) hint.countryOrRegion = country;

  const context = parseAdditionalContext(draft.additionalContextText);
  if (context.length > 0) {
    body.additionalContext = context.map((line) => {
      const split = line.indexOf(' | ');
      if (split > 0) {
        const text = line.slice(0, split).trim();
        const description = line.slice(split + 3).trim();
        return description ? { text, description } : { text };
      }
      return { text: line };
    });
  }
  return body;
}

export function workIqRestFileCount(draft: WorkIqRestDraft): number {
  return parseFileUris(draft.fileUrisText).length;
}
