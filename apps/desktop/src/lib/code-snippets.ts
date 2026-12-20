/** A saved HTTP tool call as curl, .http, TypeScript or Python. The token stays a variable. */
import type { SavedRequest } from './ipc-types';

export type SnippetLanguage = 'curl' | 'http' | 'typescript' | 'python';

const NOTE =
  'Some servers need an initialize request or an MCP-Protocol-Version header before tools/call.';

/** POSIX single quoting: nothing inside is expanded. */
const shell = (text: string) => `'${text.replaceAll("'", "'\\''")}'`;

export function codeSnippet(request: SavedRequest, language: SnippetLanguage): string | null {
  if (request.transportKind !== 'http' || !request.endpoint) return null;
  const url = request.endpoint;
  const body = JSON.stringify({
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: { name: request.toolName, arguments: request.arguments },
  });
  const accept = 'application/json, text/event-stream';
  switch (language) {
    case 'curl':
      return [
        `# ${NOTE}`,
        `curl --request POST ${shell(url)} \\`,
        `  --header "Authorization: Bearer $TOKEN" \\`,
        `  --header 'Content-Type: application/json' \\`,
        `  --header 'Accept: ${accept}' \\`,
        `  --data ${shell(body)}`,
      ].join('\n');
    case 'http':
      return [
        `# ${NOTE}`,
        `POST ${url}`,
        'Authorization: Bearer {{token}}',
        'Content-Type: application/json',
        `Accept: ${accept}`,
        '',
        body,
      ].join('\n');
    case 'typescript':
      return [
        `// ${NOTE}`,
        `const response = await fetch(${JSON.stringify(url)}, {`,
        `  method: 'POST',`,
        '  headers: {',
        '    Authorization: `Bearer ${process.env.TOKEN}`,',
        `    'Content-Type': 'application/json',`,
        `    Accept: '${accept}',`,
        '  },',
        `  body: JSON.stringify(${body}),`,
        '});',
        'console.log(await response.text());',
      ].join('\n');
    case 'python':
      return [
        `# ${NOTE}`,
        'import os, urllib.request',
        '',
        'request = urllib.request.Request(',
        `    ${JSON.stringify(url)},`,
        `    data=${JSON.stringify(body)}.encode(),`,
        '    headers={',
        `        "Authorization": "Bearer " + os.environ["TOKEN"],`,
        `        "Content-Type": "application/json",`,
        `        "Accept": "${accept}",`,
        '    },',
        ')',
        'print(urllib.request.urlopen(request).read().decode())',
      ].join('\n');
  }
}
