#!/usr/bin/env node
// Runs an exported collection from a terminal or CI. Exit code 0: everything that ran passed.
// 1: something failed. 2: nothing could be run.
//
//   node scripts/workiq-run.mjs collection.json (--demo | --url https://…) [--token-env NAME]
//     [--data rows.jsonl] [--stop-on-failure] [--json out.json] [--junit out.xml]
//     [--save-tools tools.json] [--tools-baseline tools.json]
//   node scripts/workiq-run.mjs --health --url https://a… [--url https://b…]
//
// With a tool baseline, a changed, added or removed tool also gives exit code 1. The collection
// file may then be left out.
import { readFile, writeFile } from 'node:fs/promises';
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
      data: { type: 'string' },
      'stop-on-failure': { type: 'boolean' },
      json: { type: 'string' },
      junit: { type: 'string' },
      'save-tools': { type: 'string' },
      'tools-baseline': { type: 'string' },
    },
  });
  const watchesTools = values['save-tools'] || values['tools-baseline'];
  const urls = values.url ?? [];
  if (urls.length > 1 && !values.health) throw new Error('Several --url values need --health.');
  if (positionals.length > 1 || (positionals.length === 0 && !watchesTools && !values.health)) {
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

  const target = {
    demo: values.demo,
    url: urls[0],
    token: tokenName ? process.env[tokenName] : undefined,
  };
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
