/**
 * Checks a Retrieval `filterExpression` before sending. Microsoft documents that a query with
 * invalid KQL runs as if it had no filter, so a mistake widens the search without any error.
 * These are warnings, not a full KQL parser.
 */

/** SharePoint and OneDrive properties listed in the Retrieval API reference. */
export const KQL_PROPERTIES = [
  'Author',
  'FileExtension',
  'Filename',
  'FileType',
  'InformationProtectionLabelId',
  'LastModifiedTime',
  'ModifiedBy',
  'Path',
  'SiteID',
  'Title',
] as const;

const KNOWN = new Set<string>(KQL_PROPERTIES.map((name) => name.toLowerCase()));

export function kqlWarnings(filter: string, dataSource: string): string[] {
  const text = filter.trim();
  if (!text) return [];
  const warnings: string[] = [];
  if (/[“”„‘’]/.test(text)) warnings.push('Replace curly quotes with straight quotes (").');
  if ((text.match(/"/g)?.length ?? 0) % 2 !== 0) warnings.push('A quote is not closed.');

  // Everything below ignores what is inside quoted values.
  const bare = text.replace(/"[^"]*"?/g, '""');
  let depth = 0;
  for (const char of bare) {
    if (char === '(') depth += 1;
    if (char === ')') depth -= 1;
    if (depth < 0) break;
  }
  if (depth !== 0) warnings.push('The parentheses do not match.');
  if (/^(AND|OR)\b|\b(AND|OR|NOT)$/.test(bare)) {
    warnings.push('An operator has nothing on one side.');
  }
  if (/(^|\s)(and|or|not)(\s|$)/.test(bare))
    warnings.push('Write AND, OR and NOT in capital letters.');
  if (/(:|[<>]=?|=)\s*($|\)|(AND|OR|NOT)\b)/.test(bare)) warnings.push('A property has no value.');

  if (dataSource !== 'externalItem') {
    const unknown = [...bare.matchAll(/(?:^|[\s(-])([A-Za-z_]\w*)\s*(?::|<>|[<>]=?|=)/g)]
      .map((match) => match[1]!)
      .filter((name) => !KNOWN.has(name.toLowerCase()));
    for (const name of new Set(unknown)) {
      warnings.push(`${name} is not a documented filter property for this data source.`);
    }
  }
  return warnings;
}

export function appendTerm(filter: string, property: string, value: string): string {
  const term = `${property}:"${value.replaceAll('"', '').trim()}"`;
  const current = filter.trim();
  if (!current) return term;
  return `${/\bOR\b/.test(current) ? `(${current})` : current} AND ${term}`;
}
