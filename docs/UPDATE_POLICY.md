# Update and distribution policy

**Status:** policy only. Work IQ Studio has no in-app updater, no update channel and no
automatic update check. No release has been published.

## What this alpha does

- Settings → About says **Manual updates only**. There is no "check for updates" action, no
  scheduled check and no background version request.
- The version shown in Settings and the package manifests is the build that is running.
- A new build is installed only by manually replacing the application. Follow the manual
  checklist in [RELEASE.md](RELEASE.md): use a reviewed build from a source you trust and verify
  its checksum/signature evidence before running it.
- No auto-update signing key, update manifest, distribution endpoint or rollback service is
  configured. `pnpm release:preflight` reports these gaps as release blockers.

## Conditions before an auto-update channel may be enabled

An updater is security-critical. All of the following must be implemented and verified before
this policy changes:

1. **Signed artifacts** on every supported OS (macOS signing/notarization, Windows
   Authenticode, signed Linux packages or repository metadata) with a documented key-custody
   and revocation process.
2. **Authenticated update metadata** served over HTTPS and verified against a pinned offline
   signing key before any installer is executed. No "trust on download" fallback.
3. **Monotonic version and rollback rules:** never silently downgrade, preserve user data,
   document recovery when an update fails, and make a staged rollout reversible.
4. **Explicit user consent** before downloading/installing, a clear version/changelog prompt,
   and offline-safe operation (no update retry loop, no blocked startup).
5. **No default telemetry:** update checks must be a visible user action or clearly disclosed
   opt-in, and must not send profile, tenant, trace or content data.
6. **Provenance, SBOM and checksums** produced by CI, with reproducible release notes and an
   independent review of the updater's threat model (DNS/HTTPS, mirror, timing, key compromise,
   partial install, downgrade).

Until those conditions are evidenced, update-related claims stay **planned** or **partial**
policy notes, never "auto-update available". See [CLAIMS.md](CLAIMS.md), [RELEASE.md](RELEASE.md),
[THREAT_MODEL.md](THREAT_MODEL.md) and [ROADMAP.md](../ROADMAP.md).
