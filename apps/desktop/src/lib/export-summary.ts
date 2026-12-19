/** What to tell the user after an export. Redaction is pattern-based, so it never promises "clean". */
export function maskedSummary(masked: number): string {
  const found =
    masked === 0
      ? 'No secret-shaped values were found'
      : `${masked} value${masked === 1 ? ' is' : 's are'} masked`;
  return `${found}. Check the file before sharing it.`;
}
