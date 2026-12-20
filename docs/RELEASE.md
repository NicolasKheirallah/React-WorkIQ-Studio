# Release readiness and preflight

**No release has been published.** This document describes the local preflight that checks
release invariants and lists the evidence a release still needs. It is not a claim that any
installer is signed, notarized or tenant-verified.

## Run the preflight

```sh
pnpm release:preflight            # strict: non-zero while evidence is blocked
pnpm release:preflight -- --local # static local checks only; ignores missing evidence blockers
pnpm release:preflight -- --json  # machine-readable result
```

The script makes no network, tenant, signing or upload request. It reads the repository only.
Exit code is non-zero when a local invariant fails, or (without `--local`) when required
evidence is still blocked. `--json` reports the same checks with a machine-readable `counts`.

## What the local checks inspect

| Check | What passes |
|---|---|
| `version.aligned` | root `package.json`, desktop `package.json`, `tauri.conf.json` and the Cargo package version are identical |
| `license.metadata` | both manifests say `Apache-2.0` and `LICENSE` is substantive |
| `lockfiles.present` | `pnpm-lock.yaml` and `Cargo.lock` exist |
| `bundle.config` | Tauri bundle is active, the identifier is set, and every icon named by `bundle.icon` exists |
| `docs.release` | README, SECURITY, CONTRIBUTING, CODE_OF_CONDUCT, ARCHITECTURE, ROADMAP, FEATURES, CHANGELOG, UX_SPEC, THREAT_MODEL and the API limitations/authentication research exist and are non-empty |
| `ci.checks` | CI runs typecheck, lint, unit tests, Playwright gate, cargo clippy, cargo test and the docs gate |
| `ci.supply` | CI runs `pnpm audit`, `cargo audit` and an SBOM action |
| `git.clean` | the working tree is clean (checked when run from a git checkout) |

## What still blocks a release

The script reports these as `BLOCKED`; they are evidence and human decisions, not something a
string check can establish:

- **Signed and notarized bundles:** no release bundle or signing/notarization evidence exists.
  A real build must run on each target OS with the appropriate certificate and produce checksums.
- **Windows and Linux runtime evidence:** this preflight annotates the host platform it ran on;
  neither a Windows nor a Linux runtime or installer has been verified.
- **Live tenant verification:** no successful Studio sign-in, consent, Graph, Work IQ, Copilot
  or A2A call has been recorded. The one live Graph retrieval probe returned HTTP 403 for
  licensing. Synthetic and mocked-IPC tests are not a substitute.
- **Release notes:** `CHANGELOG.md` currently has `[Unreleased]` entries only. Promote a dated
  section for the release version after review.
- **Published release:** no tag, GitHub Release or package is published. Publishing requires
  maintainer approval.

## Manual release checklist

1. Start from a clean checkout of the reviewed commit; run `pnpm gate:all` (fast, Rust, E2E,
   docs). Keep the logs with the release evidence.
2. Run `pnpm release:preflight -- --local` and confirm zero failed local checks.
3. Run licensed, live verification with a consenting tenant using [LIVE_VERIFICATION.md](LIVE_VERIFICATION.md)
   (16 recorded checks plus a redacted evidence template), and record what succeeded and what
   returned an error. Do not turn a mock into a live claim. If tenant access is unavailable,
   keep the live-verification blocker visible in the release notes.
4. Build packages on each target OS. Sign and notarize where the platform requires it. Attach
   checksums and the signing/notarization record; do not upload unsigned builds as a stable
   release.
5. Re-check `pnpm release:preflight -- --json`; every `BLOCKED` item should be replaced by
   reviewed evidence or explicitly accepted by a maintainer in the release notes. Do not
   edit checks to green.
6. Promote `CHANGELOG.md` from `[Unreleased]`, write release notes that state the live and
   platform limits, tag the release and request maintainer approval. There is no publish
   automation in this repository yet.

## Boundaries

This preflight is a lightweight repository check, not an SBOM, provenance attestation, code
signing service, notarization tool, or security audit. Threat-model and legal review remain
human work; see [THREAT_MODEL.md](THREAT_MODEL.md) and [SECURITY.md](../SECURITY.md), and the
phases in [ROADMAP.md](../ROADMAP.md). CI supply-chain steps are defined in
`.github/workflows/ci.yml`; they do not themselves make a release trustworthy.
