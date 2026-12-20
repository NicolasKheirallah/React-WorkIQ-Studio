# Contributing

Thanks for helping improve Work IQ Studio. This is a 0.1 alpha; the most valuable contributions right now are honest verification, bug reports with reproductions, test coverage and careful protocol work — not feature volume or marketing claims.

## Ground rules

1. **Be accurate.** If you have not run it, say so. Do not add "supported/live/verified/production-ready" labels without evidence. Keep known official documentation conflicts visible (see [API_LIMITATIONS.md](docs/research/API_LIMITATIONS.md)); do not silently resolve them in our favour.
2. **No secrets or tenant data.** Never commit tokens, refresh credentials, client secrets, real tenant IDs/domains, user emails, screenshots of enterprise content, HAR files or real work/school content. Use synthetic `contoso.example` fixtures. Redact messages, logs and test artifacts.
3. **Keep the safety defaults.** Read-only mode on by default, per-call approval for write-like/unclassified tools, `ask` never auto-read, no automatic retries, credentials redacted before display/storage/export, tokens never sent to the webview. Do not weaken these for convenience; discuss in an issue/ADR if a change is needed.
4. **Follow the [Code of Conduct](CODE_OF_CONDUCT.md).** Be direct about code, kind to people.

## Development workflow

- Install and run per [DEVELOPMENT.md](DEVELOPMENT.md): `pnpm install`, `pnpm dev`, `pnpm tauri dev`.
- Before opening a change, run at least:
  ```bash
  pnpm typecheck
  pnpm lint
  pnpm test
  node scripts/gate-fast.mjs
  ```
  If you touched Rust, run `node scripts/gate-rust.mjs`. If you touched UI, run `node scripts/gate-e2e.mjs` (requires Playwright Chromium). If you touched docs, routes or the capability map, run `node scripts/gate-docs.mjs` and `node scripts/gate-claims.mjs`. If you add a webview network primitive, external app-shell asset or analytics dependency, run `node scripts/gate-privacy.mjs` first. Gates may take a minute or two; report what actually ran and any failures.
- Add/adjust tests for behavior changes. New pure logic belongs in `packages/core` when possible (shared by UI/tests and mirrored in Rust where policy). Transport changes need mock/fixture tests for both MCP eras. UI changes need Playwright assertions when feasible; do not add axe exclusions without explaining why in the PR.
- Keep user-facing claims consistent across `README.md`, `FEATURES.md`, `ROADMAP.md` and the in-app capability map.
- If you make an architectural decision (stack, protocol versions, auth model, policy, storage, redaction, new external service), add/update an ADR in `docs/adr/` and link sources.
- If you update research facts, cite the official URL and page date, say what was read vs tested, and preserve conflicts. Raw notes can go in `docs/research/notes/`.

## Pull requests

- Use the pull request template; keep changes focused and describe what changed, why, how it was tested (exact commands/output), and residual risks or unverified parts.
- Do not include generated `dist/`, `target/`, coverage, test-results, Playwright reports, secrets, `.env` or personal files. They are gitignored; verify with `git status` before committing.
- Link an issue for bugs/features. For security issues, follow [SECURITY.md](SECURITY.md) — **not** a public PR/issue with exploit details.
- No commit, push, release, package publication or deployment happens without maintainer authorization. Maintainers decide the release process.

## Versions and the changelog

- Every user-visible change gets an entry under “Unreleased” in `CHANGELOG.md`.
- Releases follow semantic versioning. While the version is below 1.0, a minor release may break
  saved data formats and says so in its entry.
- The four manifests carry the same version; `pnpm release:preflight` checks this.
- Exported files state their own `schemaVersion`; change it when a reader would misread the file.

## Reporting bugs / requesting features

Use the GitHub issue templates. A good bug report includes: version/commit, OS/runtime (browser preview vs Tauri desktop, platform), exact steps, expected vs actual, sanitized error output, and whether the synthetic demo or a live connection was involved. **Do not attach real tokens or tenant data.** For live-only issues, mention tenant configuration generically.

## License

By contributing you agree that your contributions are licensed under the Apache License 2.0 (see [LICENSE](LICENSE)). No contributor license agreement is required at this alpha. Do not add code or assets with incompatible licenses or unclear provenance. Icons come from Fluent UI icons (MIT); fonts are system fonts; research quotations are brief and linked.

License/attribution questions and the remaining legal-review checklist are recorded in [docs/LEGAL_REVIEW.md](docs/LEGAL_REVIEW.md); it is not legal advice.

## Triage and response expectations

This is an alpha maintained on a best-effort basis; there is no response-time SLA. Maintainers may close proposals that depend on unreleased Microsoft APIs, require unavailable tenant access, or undermine security defaults. "Not verified" is a legitimate status; do not equate it with failure.

## How a call travels

```mermaid
flowchart LR
  UI[React window] -->|IPC, no tokens| Rust[Tauri backend]
  Rust -->|policy and approval| Gate{Read-only?}
  Gate -->|allowed| Server[MCP server or Microsoft Graph]
  Rust --> Keychain[(OS credential store)]
  UI --> Traces[(Local sanitized traces)]
```

Decisions are recorded in `docs/adr/`; start a new one from `docs/adr/0000-template.md`.

## Running a collection without the app

Export a collection from the Collections page, then:

```bash
pnpm workiq collection.json --demo
```

Against a server, use `--url` and, if it needs one, `--token-env NAME` to read a bearer token from
the environment. `--data rows.jsonl` repeats the collection per row, `--junit` and `--json` write
reports. Exit code 0 means everything that ran passed, 1 that something failed, 2 that nothing ran.
`--save-tools tools.json` keeps the server's tool definitions; `--tools-baseline tools.json` later
fails the run if any tool was added, removed or changed.
`backup.json --to-folder DIR` splits a Settings backup into one small file per request, profile and
environment so it can be reviewed in git; `--from-folder DIR` puts it back together.
On a machine without a browser, `--device-code --tenant … --client-id …` signs in with a code. The
token stays in memory and is sent only to `workiq.svc.cloud.microsoft`; the app registration needs
“Allow public client flows”.
`--health --url … [--url …]` prints a small compatibility table (handshake, tool names and schemas,
ping, resources and prompts). It is not the official MCP conformance suite.
Only HTTP servers that accept the `2025-11-25` handshake are supported, and write tools are skipped.
`docs/ci-example.yml` shows it in GitHub Actions.
