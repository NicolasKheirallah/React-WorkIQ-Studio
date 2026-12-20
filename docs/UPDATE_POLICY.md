# Update and distribution policy

**Status:** policy only. Work IQ Studio has no in-app updater, no update channel, and no automatic update checks. No release has been published.

## Current alpha behavior

- Settings → About states **Manual updates only**. There is no "Check for updates" button, scheduled check, or background version request.
- The version shown in Settings and the package manifests reflects the currently running build.
- Updating requires manually replacing the application with a reviewed build from a trusted source after verifying its checksum and signature evidence (see [RELEASE.md](RELEASE.md)).
- No auto-update signing key, update manifest, distribution endpoint, or rollback service is configured. `pnpm release:preflight` reports these gaps as release blockers.

## Prerequisites for enabling an auto-updater

An auto-updater is security-critical. All six requirements below must be implemented and verified before changing this policy:

1. **Signed artifacts on every OS:** macOS signing and notarization, Windows Authenticode signing, and signed Linux packages or repository metadata, backed by documented key-custody and revocation procedures.
2. **Authenticated update metadata:** served over HTTPS and verified against a pinned offline signing key before any installer runs, with no "trust on download" fallback.
3. **Monotonic versions and rollback:** prevent silent downgrades, preserve user data across upgrades, document failure recovery, and keep staged rollouts reversible.
4. **Explicit user consent:** require confirmation before downloading or installing, display the target version and changelog, and stay offline-safe with no startup-blocking update loops.
5. **No default telemetry:** update checks must be user-initiated or clearly opt-in, and must never send profile, tenant, trace, or content data.
6. **Provenance and security review:** CI-generated SBOMs and checksums, reproducible release notes, and an independent threat-model review covering DNS/HTTPS, mirrors, key compromise, partial installs, and downgrades.

Until these prerequisites are met and evidenced, update capabilities remain **planned** or **partial** policy notes, never "auto-update available". See [CLAIMS.md](CLAIMS.md), [RELEASE.md](RELEASE.md), [THREAT_MODEL.md](THREAT_MODEL.md), and [ROADMAP.md](../ROADMAP.md).
