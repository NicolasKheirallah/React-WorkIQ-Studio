/**
 * A backup as a folder of small, stably ordered JSON files that diff well in git, and back again.
 */
import { buildBackup, readBackup, type Backup } from '@/lib/backup';

const MARKER = 'workspace.json';
const FOLDERS = ['profiles', 'requests', 'environments'] as const;

const sorted = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(sorted)
    : value && typeof value === 'object'
      ? Object.fromEntries(
          Object.entries(value)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([key, child]) => [key, sorted(child)]),
        )
      : value;

const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'item';

/** Relative path to file content. */
export function toWorkspace(backupText: string): Map<string, string> {
  const backup = readBackup(backupText);
  const files = new Map<string, string>([
    [MARKER, `${JSON.stringify({ kind: 'workiq-studio-workspace', schemaVersion: 1 }, null, 2)}\n`],
  ]);
  for (const folder of FOLDERS) {
    for (const entry of backup[folder]) {
      // The id keeps two items with one name apart, and survives a rename of the other.
      const id = slug(entry.id).slice(-8);
      files.set(
        `${folder}/${slug(entry.name)}-${id}.json`,
        `${JSON.stringify(sorted(entry), null, 2)}\n`,
      );
    }
  }
  return files;
}

export function fromWorkspace(files: ReadonlyMap<string, string>): string {
  const marker = JSON.parse(files.get(MARKER) ?? 'null') as { kind?: string } | null;
  if (marker?.kind !== 'workiq-studio-workspace') {
    throw new Error('This folder is not a WorkIQ Studio workspace.');
  }
  const read = (folder: (typeof FOLDERS)[number]) =>
    [...files]
      .filter(([path]) => path.startsWith(`${folder}/`) && path.endsWith('.json'))
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, text]) => JSON.parse(text) as unknown);
  const data = {
    profiles: read('profiles'),
    requests: read('requests'),
    environments: read('environments'),
  } as unknown as Backup;
  // Round-trip through the backup reader so hand-edited files are validated the same way.
  return buildBackup(readBackup(buildBackup(data)));
}
