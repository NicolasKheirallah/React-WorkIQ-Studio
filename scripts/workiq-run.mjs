#!/usr/bin/env node
// Runs an exported collection from a terminal or CI. Exit code 0: everything that ran passed.
// 1: something failed. 2: nothing could be run.
//
//   node scripts/workiq-run.mjs collection.json (--demo | --url https://…) [--token-env NAME]
//     [--data rows.jsonl] [--stop-on-failure] [--json out.json] [--junit out.xml]
//     [--save-tools tools.json] [--tools-baseline tools.json]
//   … --url https://workiq.svc.cloud.microsoft/… --device-code --tenant T --client-id C [--scope S]
//   node scripts/workiq-run.mjs backup.json --to-folder DIR   (and: --from-folder DIR > backup.json)
//   node scripts/workiq-run.mjs --health --url https://a… [--url https://b…]
//
// With a tool baseline, a changed, added or removed tool also gives exit code 1. The collection
// file may then be left out.
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const app = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'apps/desktop');
let server;
try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      demo: { type: 'boolean' },
      url: { type: 'string', multiple: true },
      health: { type: 'boolean' },
      'token-env': { type: 'string' },
      'device-code': { type: 'boolean' },
      'to-folder': { type: 'string' },
      'from-folder': { type: 'string' },
      tenant: { type: 'string' },
      'client-id': { type: 'string' },
      scope: { type: 'string' },
      data: { type: 'string' },
      'stop-on-failure': { type: 'boolean' },
      json: { type: 'string' },
      junit: { type: 'string' },
      'save-tools': { type: 'string' },
      'tools-baseline': { type: 'string' },
    },
  });
  const folder = values['to-folder'] ?? values['from-folder'];
  const watchesTools = values['save-tools'] || values['tools-baseline'];
  const urls = values.url ?? [];
  if (urls.length > 1 && !values.health) throw new Error('Several --url values need --health.');
  if (
    positionals.length > 1 ||
    (positionals.length === 0 && !watchesTools && !values.health && !values['from-folder'])
  ) {
    throw new Error('Give one collection file.');
  }
  const tokenName = values['token-env'];
  // The token is read from the environment so it never appears in a command line or a log.
  if (tokenName && !process.env[tokenName]) throw new Error(`${tokenName} is not set.`);

  // Vite loads the app's own TypeScript, so the CLI and the window share one set of rules.
  const { createRequire } = await import('node:module');
  const vite = await import(createRequire(join(app, 'package.json')).resolve('vite'));
  server = await vite.createServer({
    root: app,
    configFile: join(app, 'vite.config.ts'),
    logLevel: 'error',
    server: { middlewareMode: true, ws: false, watch: null },
  });
  const cli = await server.ssrLoadModule('/src/cli/run.ts');

  if (folder) {
    const workspace = await server.ssrLoadModule('/src/cli/workspace.ts');
    // Only the workspace's own files are read; nothing in the folder is ever deleted.
    const existing = new Map();
    for (const name of await readdir(folder, { recursive: true }).catch(() => [])) {
      const path = name.replaceAll('\\', '/');
      if (
        path === 'workspace.json' ||
        /^(profiles|requests|environments)\/[^/]+\.json$/.test(path)
      ) {
        existing.set(path, await readFile(join(folder, name), 'utf8'));
      }
    }
    if (values['from-folder']) {
      console.log(workspace.fromWorkspace(existing));
    } else {
      if (positionals.length !== 1) throw new Error('Give one backup file.');
      const files = workspace.toWorkspace(await readFile(positionals[0], 'utf8'));
      if (existing.size === 0 && (await readdir(folder).catch(() => [])).length > 0) {
        throw new Error('Choose an empty folder or an existing workspace.');
      }
      for (const [path, content] of files) {
        await mkdir(dirname(join(folder, path)), { recursive: true });
        await writeFile(join(folder, path), content);
      }
      for (const path of existing.keys()) {
        if (!files.has(path)) console.error(`not in the backup, left in place: ${path}`);
      }
    }
    await server.close();
    server = undefined;
    process.exit(0);
  }

  let token = tokenName ? process.env[tokenName] : undefined;
  if (values['device-code']) {
    if (token) throw new Error('Use --token-env or --device-code, not both.');
    if (!values.tenant || !values['client-id']) {
      throw new Error('--device-code needs --tenant and --client-id.');
    }
    const host = urls.length === 1 ? new URL(urls[0]) : undefined;
    if (host?.protocol !== 'https:' || host.hostname !== cli.DEVICE_TOKEN_HOST) {
      throw new Error(`A token from sign-in is only sent to https://${cli.DEVICE_TOKEN_HOST}.`);
    }
    token = await cli.deviceToken({
      tenant: values.tenant,
      clientId: values['client-id'],
      scope: values.scope ?? `https://${cli.DEVICE_TOKEN_HOST}/.default`,
      say: (message) => console.error(message),
    });
  }
  const target = { demo: values.demo, url: urls[0], token };
  if (values.health) {
    // One token cannot belong to several servers, so a matrix is checked without one.
    if (urls.length > 1 && target.token)
      throw new Error('Check one server at a time with a token.');
    const results = [];
    for (const url of urls) {
      results.push({ url, checks: await cli.checkHealth({ ...target, url }) });
    }
    if (results.length === 0) throw new Error('Give --url.');
    console.log(cli.healthMatrix(results));
    process.exitCode = results.every((result) => result.checks.every((check) => check.ok)) ? 0 : 1;
  }

  let toolsChanged = false;
  if (watchesTools) {
    const baseline = values['tools-baseline']
      ? await readFile(values['tools-baseline'], 'utf8')
      : undefined;
    const { tools, changes } = await cli.checkTools(target, baseline);
    if (values['save-tools']) {
      await writeFile(values['save-tools'], JSON.stringify(tools, null, 2));
    }
    for (const change of changes) console.log(`tool    ${change}`);
    toolsChanged = changes.length > 0;
    if (toolsChanged) process.exitCode = 1;
  }

  if (positionals.length === 1) {
    const data = values.data
      ? (await readFile(values.data, 'utf8'))
          .split('\n')
          .filter((line) => line.trim())
          .map((line) => JSON.parse(line))
      : undefined;
    const rows = await cli.runFile({
      ...target,
      collection: await readFile(positionals[0], 'utf8'),
      data,
      stopOnFailure: values['stop-on-failure'],
    });

    for (const row of rows) console.log(`${row.state.padEnd(7)} ${row.name} — ${row.detail}`);
    if (values.json) await writeFile(values.json, JSON.stringify(rows, null, 2));
    if (values.junit) await writeFile(values.junit, cli.junit(rows));
    process.exitCode =
      toolsChanged || rows.some((row) => row.state === 'failed')
        ? 1
        : rows.some((row) => row.state === 'passed')
          ? 0
          : 2;
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
} finally {
  await server?.close();
}
