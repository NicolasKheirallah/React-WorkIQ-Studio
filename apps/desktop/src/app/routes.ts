import { useEffect, useState } from 'react';

export const ROUTE_IDS = [
  'dashboard',
  'mcp',
  'workiq',
  'chat',
  'workiq-rest',
  'retrieval',
  'graph',
  'a2a',
  'compare',
  'protocol-contracts',
  'permissions',
  'privacy',
  'traces',
  'collections',
  'connections',
  'settings',
  'roadmap',
] as const;
export type RouteId = (typeof ROUTE_IDS)[number];

export const ROUTE_META: Record<RouteId, { label: string; eyebrow: string }> = {
  dashboard: { label: 'Dashboard', eyebrow: 'Home' },
  mcp: { label: 'MCP Playground', eyebrow: 'MCP workspace' },
  workiq: { label: 'Work IQ Explorer', eyebrow: 'Ask, retrieve, discover' },
  chat: { label: 'Copilot Chat', eyebrow: 'Graph beta preview' },
  'workiq-rest': { label: 'Work IQ REST', eyebrow: 'Work IQ REST chat' },
  retrieval: { label: 'Retrieval Inspector', eyebrow: 'Copilot Retrieval API' },
  graph: { label: 'Graph Explorer', eyebrow: 'Microsoft Graph' },
  a2a: { label: 'A2A Playground', eyebrow: 'Agent to agent' },
  compare: { label: 'Compare surfaces', eyebrow: 'One question, several APIs' },
  'protocol-contracts': { label: 'Protocol contracts', eyebrow: 'Auth, shapes and limits' },
  permissions: { label: 'Permission inspector', eyebrow: 'Scope-derived capability checks' },
  privacy: { label: 'Privacy & data', eyebrow: 'Local data inventory' },
  traces: { label: 'Trace Inspector', eyebrow: 'Local trace history' },
  collections: { label: 'Collections', eyebrow: 'Saved MCP requests' },
  connections: { label: 'Connections', eyebrow: 'Microsoft Entra ID' },
  settings: { label: 'Settings', eyebrow: 'Local preferences' },
  roadmap: { label: 'Capability map', eyebrow: 'Build status' },
};

export interface RouteLocation {
  route: RouteId;
  focus?: string;
}

export function parseHash(hash: string): RouteLocation {
  const cleaned = hash.replace(/^#\/?/, '').replace(/\/+$/, '');
  const [pathPart, queryPart] = cleaned.split('?');
  const candidate = (pathPart || 'dashboard') as RouteId;
  const route: RouteId = ROUTE_IDS.includes(candidate) ? candidate : 'dashboard';
  const params = new URLSearchParams(queryPart ?? '');
  const focus = params.get('focus') ?? undefined;
  return { route, focus };
}

export function routeHref(route: RouteId, focus?: string): string {
  return `#/${route}${focus ? `?focus=${encodeURIComponent(focus)}` : ''}`;
}

export function navigate(route: RouteId, options: { focus?: string } = {}): void {
  const next = routeHref(route, options.focus);
  if (window.location.hash !== next) window.location.hash = next;
}

export function useRoute(): RouteLocation {
  const [location, setLocation] = useState<RouteLocation>(() => parseHash(window.location.hash));
  useEffect(() => {
    const onChange = () => setLocation(parseHash(window.location.hash));
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return location;
}
