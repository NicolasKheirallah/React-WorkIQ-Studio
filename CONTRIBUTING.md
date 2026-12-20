# Contributing

Thanks for helping improve Work IQ Studio. At 0.1 alpha, the most useful contributions are reproducible bug reports, test coverage, protocol verification, and security reviews.

## Ground rules

1. **Be accurate.** If you have not run a live check, say so. Do not add "supported", "live", "verified", or "production-ready" labels without evidence. Keep documented conflicts in Microsoft's specs visible in [API_LIMITATIONS.md](docs/research/API_LIMITATIONS.md).
2. **Never commit secrets or tenant data.** Do not include tokens, refresh credentials, client secrets, real tenant IDs or domains, email addresses, enterprise screenshots, HAR files, or real work/school content. Use synthetic `contoso.example` fixtures and redact logs and test artifacts.
3. **Preserve safety defaults.** Read-only mode starts on at every launch, write-like and unclassified tools (including `ask`) require per-call approval, tool calls never auto-retry, credentials are redacted before display/storage/export, and tokens never enter the webview. Open an issue or ADR before proposing changes to these defaults.
4. **Follow the [Code of Conduct](CODE_OF_CONDUCT.md).** Be direct about code and respectful to people.

## Development workflow

Set up your environment using [DEVELOPMENT.md](DEVELOPMENT.md) (`pnpm install`, `pnpm dev`, `pnpm tauri dev`).

Before opening a pull request, run the core checks:

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm gate:fast
```

Run additional gates based on what you changed:

- **Rust changes:** `pnpm gate:rust`
- **UI or routing changes:** `pnpm gate:e2e` (requires Playwright Chromium)
- **Docs, routes, or capability map changes:** `pnpm gate:docs` and `pnpm gate:claims`
- **Webview dependencies or app shell changes:** `pnpm gate:privacy`

Report the exact commands you ran and any failures in your pull request.

### Testing and documentation expectations

- Place pure, reusable logic in `packages/core` so the UI, tests, and Rust policy mirrors stay aligned.
- Add mock or fixture tests for both MCP eras (`2026-07-28` and `2025-11-25`) when changing transport code.
- Add Playwright assertions for UI behavior changes. Do not broaden axe exclusions without documenting why in the PR.
- Keep feature status consistent across [README.md](README.md), [FEATURES.md](FEATURES.md), [ROADMAP.md](ROADMAP.md), [docs/CLAIMS.md](docs/CLAIMS.md), and the in-app capability map.
- Record architectural changes (stack, protocol versions, auth, policy, storage, redaction, or new external services) in a new ADR under `docs/adr/` using [docs/adr/0000-template.md](docs/adr/0000-template.md).
- Cite official URLs and page dates when updating research files under `docs/research/`, and keep raw source quotes in `docs/research/notes/`.

## How a call travels

```mermaid
flowchart LR
  UI[React window] -->|IPC, no tokens| Rust[Tauri backend]
  Rust -->|policy and approval| Gate{Read-only?}
  Gate -->|allowed| Server[MCP server or Microsoft Graph]
  Rust --> Keychain[(OS credential store)]
  UI --> Traces[(Local sanitized traces)]
```

## Pull requests

- Fill out the pull request template with what changed, why, exact test commands and results, and any unverified parts or residual risks.
- Keep pull requests focused on one logical change.
- Run `git status` before committing to confirm no `dist/`, `target/`, `coverage/`, Playwright reports, `.env` files, or personal data are staged.
- Link the relevant issue for bugs or features. Report security issues privately per [SECURITY.md](SECURITY.md) rather than in a public PR or issue.
- Maintainers control commits to release branches, tags, and package publication.

## Versions and changelog

- Add every user-visible change under `Unreleased` in [CHANGELOG.md](CHANGELOG.md).
- Releases follow semantic versioning. Before 1.0, a minor release may change saved data formats and must note the break in the changelog.
- All four package manifests carry the same version, checked by `pnpm release:preflight`.
- Exported JSON files include a `schemaVersion` field; increment it whenever an older reader would misparse the file.

## Reporting bugs and requesting features

Use the GitHub issue templates. Include the version or commit SHA, OS and runtime (Tauri desktop or browser preview), minimal reproduction steps, expected versus actual behavior, redacted error output, and whether you used the synthetic demo or a live connection. Never attach real tokens or tenant data.

## Running collections from the CLI

You can run exported collections outside the desktop app for CI or repeatable checks. Export a collection from the Collections page, then run:

```bash
pnpm workiq collection.json --demo
```

Common flags:

- `--url <endpoint>`: run against an HTTP MCP server (only servers accepting the `2025-11-25` handshake are supported; write tools are skipped).
- `--token-env <NAME>`: read a bearer token from an environment variable.
- `--device-code --tenant <id> --client-id <id>`: sign in on a headless machine using device code flow. The token stays in memory and is sent only to `workiq.svc.cloud.microsoft`. Your app registration must enable "Allow public client flows".
- `--data rows.jsonl`: repeat the collection once per JSONL row.
- `--junit <file>` / `--json <file>`: write test reports. Exit code `0` means all executed checks passed, `1` means a failure occurred, and `2` means nothing ran.
- `--save-tools tools.json` / `--tools-baseline tools.json`: save tool definitions or fail the run if any tool was added, removed, or changed.
- `backup.json --to-folder <dir>` / `--from-folder <dir>`: split a Settings backup into one file per request, profile, and environment for git diffs, or reassemble it.
- `--health --url <endpoint>`: print a quick compatibility summary (handshake, tool names/schemas, ping, resources, prompts). This is a local diagnostic, not an official MCP conformance suite.

See `docs/ci-example.yml` for a GitHub Actions example.

## License and triage

By contributing, you agree that your contributions are licensed under Apache-2.0 (see [LICENSE](LICENSE)). No contributor license agreement is required during alpha. Do not add code or assets with incompatible licences or unclear provenance. Icons come from Fluent UI (MIT) and fonts use system stacks. Remaining legal-review questions are tracked in [docs/LEGAL_REVIEW.md](docs/LEGAL_REVIEW.md).

This alpha is maintained on a best-effort basis with no response-time SLA. Maintainers may close proposals that rely on unreleased Microsoft APIs, require unavailable tenant access, or weaken safety defaults.
