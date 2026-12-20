/**
 * How Microsoft documents each surface, reviewed against docs/research/API_CAPABILITIES.md. It says
 * nothing about what a particular tenant has enabled.
 */
import type { RouteId } from '@/app/routes';

export const SURFACE_STATUS: Partial<Record<RouteId, { label: string; note: string }>> = {
  mcp: {
    label: 'GA',
    note: 'The Work IQ MCP server is generally available; retrieve is public preview.',
  },
  workiq: { label: 'GA · retrieve preview', note: 'The retrieve tool is public preview.' },
  a2a: { label: 'GA', note: 'Work IQ A2A is documented as generally available.' },
  'workiq-rest': {
    label: 'Documented · beta paths preview',
    note: 'Paths under /rest/beta are preview.',
  },
  retrieval: {
    label: 'GA · beta preview',
    note: 'Copilot Retrieval is GA on Graph v1.0; beta is preview.',
  },
  chat: { label: 'Preview', note: 'The Copilot Chat API exists on Graph beta only.' },
};
