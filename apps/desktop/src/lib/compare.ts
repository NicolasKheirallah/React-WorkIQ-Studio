/**
 * The same question through several surfaces. The replies are not equivalent (an answer, a list of
 * grounding extracts, an agent task), so only their text and source links are put side by side.
 */
export interface SurfaceAnswer {
  text: string;
  urls: string[];
}

const MAX_TEXT = 4000;

function parseObject(value: string): object | null {
  if (!value.trimStart().startsWith('{')) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function readAnswer(raw: unknown): SurfaceAnswer {
  const texts: string[] = [];
  const walk = (value: unknown, key: string, depth: number) => {
    if (depth > 12) return;
    if (typeof value === 'string') {
      // MCP tools often put a JSON document in a text block; read the answer inside it.
      const nested = parseObject(value);
      if (nested) walk(nested, '', depth + 1);
      else if (/^(text|response|answer|content|markdown)$/i.test(key) && value) texts.push(value);
    } else if (value && typeof value === 'object') {
      for (const [name, child] of Object.entries(value)) walk(child, name, depth + 1);
    }
  };
  walk(raw, '', 0);
  const urls = (JSON.stringify(raw) ?? '').match(/https:\/\/[^\s"'\\<>()\]]+/g) ?? [];
  return {
    text: texts.join('\n').slice(0, MAX_TEXT),
    urls: [...new Set(urls.map((url) => url.replace(/[.,;:]+$/, '')))].slice(0, 50),
  };
}

export function sourceOverlap(answers: ReadonlyArray<{ name: string; urls: string[] }>) {
  const count = new Map<string, number>();
  for (const answer of answers) {
    for (const url of answer.urls) count.set(url, (count.get(url) ?? 0) + 1);
  }
  return {
    shared: [...count].filter(([, seen]) => seen > 1).map(([url]) => url),
    only: answers
      .map((answer) => ({
        name: answer.name,
        urls: answer.urls.filter((url) => count.get(url) === 1),
      }))
      .filter((answer) => answer.urls.length > 0),
  };
}
