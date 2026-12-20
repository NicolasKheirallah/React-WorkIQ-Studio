/** Flattens JSON into searchable `path = value` rows. */
export interface JsonLeaf {
  path: string;
  value: string;
}

const PLAIN = /^[A-Za-z_]\w*$/;

export function jsonLeaves(
  input: unknown,
  query = '',
  limit = 500,
): { rows: JsonLeaf[]; truncated: boolean } {
  const rows: JsonLeaf[] = [];
  const needle = query.trim().toLowerCase();
  let truncated = false;
  const walk = (value: unknown, path: string, depth: number) => {
    if (truncated) return;
    const entries =
      value && typeof value === 'object' && depth < 30 ? Object.entries(value) : null;
    if (entries && entries.length > 0) {
      for (const [key, child] of entries) {
        const step = Array.isArray(value)
          ? `[${key}]`
          : PLAIN.test(key)
            ? `.${key}`
            : `['${key.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}']`;
        walk(child, path + step, depth + 1);
      }
      return;
    }
    const text = (JSON.stringify(value) ?? 'undefined').slice(0, 200);
    if (needle && !`${path} ${text}`.toLowerCase().includes(needle)) return;
    if (rows.length === limit) truncated = true;
    else rows.push({ path, value: text });
  };
  walk(input, '$', 0);
  return { rows, truncated };
}
