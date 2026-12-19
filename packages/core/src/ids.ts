let fallbackCounter = 0;

/** Generate a collision-resistant local identifier. `crypto.randomUUID` is available in browsers and Node 22. */
export function newId(prefix: string): string {
  const randomPart =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : `${Date.now().toString(36)}-${(fallbackCounter += 1).toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  return `${prefix}_${randomPart}`;
}

/** Short stable display form of an id, safe for table columns. */
export function shortId(id: string): string {
  const withoutPrefix = id.includes('_') ? id.slice(id.indexOf('_') + 1) : id;
  return withoutPrefix.length <= 12 ? withoutPrefix : withoutPrefix.slice(0, 8);
}

/** Turn any string into a slug suitable for a filename. Never used as a filesystem path without a directory. */
export function slugify(value: string): string {
  return (
    value
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'untitled'
  );
}
