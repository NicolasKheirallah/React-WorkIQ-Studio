import { Button, Input, Textarea } from '@fluentui/react-components';
import { newId } from '@workiq-studio/core';
import { useLibraryStore } from '@/app/library-store';
import { useAppStore } from '@/app/store';
import { codeSnippet, type SnippetLanguage } from '@/lib/code-snippets';
import { copyText } from '@/lib/download';
import type { SavedRequest } from '@/lib/ipc-types';

const LANGUAGES: Array<[SnippetLanguage, string]> = [
  ['curl', 'curl'],
  ['http', '.http'],
  ['typescript', 'TypeScript'],
  ['python', 'Python'],
];

/** Organise a saved request and copy it as code. */
export function SavedRequestTools({ request }: { request: SavedRequest }) {
  const saveRequest = useLibraryStore((state) => state.saveRequest);
  const addToast = useAppStore((state) => state.addToast);
  const update = (patch: Partial<SavedRequest>) => void saveRequest({ ...request, ...patch });

  const copy = async (language: SnippetLanguage) => {
    const ok = await copyText(codeSnippet(request, language) ?? '');
    addToast({
      tone: ok ? 'success' : 'error',
      title: ok ? 'Code copied' : 'Clipboard unavailable',
    });
  };

  return (
    <div className="env-row">
      <Button
        size="small"
        appearance={request.favorite ? 'primary' : 'secondary'}
        aria-pressed={request.favorite ?? false}
        onClick={() => update({ favorite: !request.favorite })}
      >
        Favorite
      </Button>
      <Input
        size="small"
        aria-label={`Folder for ${request.name}`}
        placeholder="Folder"
        defaultValue={request.folder ?? ''}
        onBlur={(event) => update({ folder: event.target.value.trim().slice(0, 60) || undefined })}
      />
      <Input
        size="small"
        aria-label={`Tags for ${request.name}`}
        placeholder="Tags, comma separated"
        defaultValue={request.tags?.join(', ') ?? ''}
        onBlur={(event) => {
          const tags = event.target.value.split(',').map((tag) => tag.trim().slice(0, 30));
          update({ tags: tags.filter(Boolean).slice(0, 10) });
        }}
      />
      <Textarea
        aria-label={`Checks for ${request.name}`}
        placeholder="Checks, one per line: status = success · contains text · under 2000 ms · has $.path · set id = $.path"
        defaultValue={request.assertions?.join('\n') ?? ''}
        onBlur={(event) =>
          update({
            assertions: event.target.value
              .split('\n')
              .map((line) => line.trim().slice(0, 200))
              .filter(Boolean)
              .slice(0, 20),
          })
        }
        style={{ width: '100%' }}
      />
      <Button
        size="small"
        onClick={() =>
          void saveRequest({
            ...request,
            id: newId('request'),
            name: `${request.name} (copy)`.slice(0, 90),
            createdAt: new Date().toISOString(),
          })
        }
      >
        Duplicate
      </Button>
      {request.transportKind === 'http' && request.endpoint
        ? LANGUAGES.map(([language, name]) => (
            <Button
              key={language}
              size="small"
              appearance="subtle"
              onClick={() => void copy(language)}
            >
              Copy as {name}
            </Button>
          ))
        : null}
    </div>
  );
}
