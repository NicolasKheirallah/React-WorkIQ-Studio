/** Facts about a set of retrieval hits, and plain hints about the query that produced them. */
import type { RetrievalHitView } from './retrieval';

const YEAR = 365 * 24 * 60 * 60 * 1000;

function tally(values: string[]): Array<[string, number]> {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]);
}

export function summariseHits(hits: readonly RetrievalHitView[], now = new Date()) {
  const urls = hits.flatMap((hit) => (hit.webUrl ? [hit.webUrl] : []));
  return {
    duplicates: urls.length - new Set(urls).size,
    missingUrl: hits.length - urls.length,
    unlabelled: hits.filter((hit) => !hit.sensitivityLabelDisplayName).length,
    stale: hits.filter((hit) => {
      const modified = Object.entries(hit.resourceMetadata).find(([key]) =>
        /^lastModified/i.test(key),
      )?.[1];
      return modified !== undefined && now.getTime() - Date.parse(modified) > YEAR;
    }).length,
    hosts: tally(
      urls.flatMap((url) => {
        try {
          return [new URL(url).hostname];
        } catch {
          return [];
        }
      }),
    ),
    types: tally(hits.map((hit) => hit.resourceType ?? 'unknown')),
  };
}

/** Where each source sits: site, then the document, with how many extracts came from it. */
export function provenance(hits: readonly RetrievalHitView[]) {
  const sites = new Map<string, Map<string, number>>();
  for (const hit of hits) {
    let url: URL;
    try {
      url = new URL(hit.webUrl ?? '');
    } catch {
      continue;
    }
    const parts = url.pathname.split('/').filter(Boolean);
    // SharePoint sites live under /sites/{name} or /teams/{name}; anything else is the host.
    const depth = /^(sites|teams|personal)$/i.test(parts[0] ?? '') ? 2 : 0;
    const site = [url.hostname, ...parts.slice(0, depth)].join('/');
    const document = parts.slice(depth).join('/') || '/';
    const documents = sites.get(site) ?? new Map<string, number>();
    documents.set(document, (documents.get(document) ?? 0) + hit.extracts.length);
    sites.set(site, documents);
  }
  return [...sites].map(([site, documents]) => ({
    site,
    documents: [...documents].map(([path, extracts]) => ({ path, extracts })),
  }));
}

export function queryHints(query: string, filter: string): string[] {
  const text = query.trim();
  if (!text) return [];
  const hints: string[] = [];
  if (text.split(/\s+/).length < 3 && !filter.trim()) {
    hints.push('A full sentence with names or dates usually finds more relevant text.');
  }
  if ((text.match(/[.?!](\s|$)/g)?.length ?? 0) > 1) {
    hints.push('Microsoft advises one sentence per query; ask the second question separately.');
  }
  return hints;
}
