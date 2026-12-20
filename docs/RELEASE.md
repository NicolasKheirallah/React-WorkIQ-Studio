# Release readiness and preflight

**No release has been published.** This document explains the local release preflight script and lists the evidence required before publishing a release. It does not claim that any installer is signed, notarized, or tenant-verified.

## Run the preflight

```bash
pnpm release:preflight            # strict: exits non-zero while evidence blockers exist
pnpm release:preflight -- --local # static repository checks only
pnpm release:preflight -- --json  # machine-readable JSON output
```

The preflight script reads local repository files only and makes no network, tenant, signing, or upload requests. It exits non-zero when a local invariant fails or (without `--local`) when required release evidence is still blocked.

## Local checks

| Check | Requirement |
|---|---|
| `version.aligned` | Root `package.json`, desktop `package.json`, `tauri.conf.json`, and `Cargo.toml` share the exact same version |
| `license.metadata` | Package manifests declare `Apache-2.0` and `LICENSE` is non-empty |
| `lockfiles.present` | `pnpm-lock.yaml` and `Cargo.lock` exist |
| `bundle.config` | Tauri bundling is enabled, the app identifier is set, and every icon in `bundle.icon` exists |
| `docs.release` | Required root, spec, security, and research documents exist and are non-empty |
| `ci.checks` | CI runs typecheck, lint, unit tests, Playwright E2E, `cargo clippy`, `cargo test`, and the docs gate |
| `ci.supply` | CI runs `pnpm audit`, `cargo audit`, and an SBOM generation step |
| `git.clean` | The git working tree has no uncommitted changes |

## Open release blockers

The preflight script reports these items as `BLOCKED` because they require external builds, tenant access, or maintainer sign-off:

- **Signed and notarized bundles:** no signed release bundles exist. Each target OS requires a signed build with published checksums.
- **Windows and Linux runtime evidence:** neither a Windows nor a Linux runtime or installer has been tested.
- **Live tenant verification:** no successful Studio sign-in, consent, Graph, Work IQ, Copilot, or A2A call has been recorded (the only live Retrieval probe returned HTTP 403 for licensing). Synthetic and mocked tests do not replace live verification.
- **Release notes:** [CHANGELOG.md](../CHANGELOG.md) needs a reviewed, dated release section promoted from `[Unreleased]`.
- **Published release:** no tag, GitHub Release, or package has been published. Publishing requires explicit maintainer approval.

## Manual release checklist

1. Start from a clean checkout of the release commit and run `pnpm gate:all`. Archive the test logs with the release evidence.
2. Run `pnpm release:preflight -- --local` and confirm zero failed checks.
3. Run live verification on a consenting, licensed tenant using [LIVE_VERIFICATION.md](LIVE_VERIFICATION.md). Record both passes and errors; if tenant access is unavailable, keep the live-verification blocker explicit in the release notes.
4. Build, sign, and notarize installers on each target OS. Attach checksums and signing records, and never distribute unsigned builds as a stable release.
5. Re-run `pnpm release:preflight -- --json`. Every `BLOCKED` item must either have reviewed evidence or be explicitly accepted by a maintainer in the release notes. Never edit checks to force a green result.
6. Promote `CHANGELOG.md` from `[Unreleased]`, publish release notes stating any platform or live-testing limits, tag the commit, and obtain maintainer approval. No automated publishing pipeline exists yet.

## Scope limits

The preflight script is a local repository check, not an SBOM generator, provenance attestation, signing tool, or security audit. Threat-model and legal reviews remain human responsibilities; see [THREAT_MODEL.md](THREAT_MODEL.md), [LEGAL_REVIEW.md](LEGAL_REVIEW.md), [SECURITY.md](../SECURITY.md), and [ROADMAP.md](../ROADMAP.md).
