# Documentation and legal-review checklist

**Status:** maintainer documentation/licence review, not legal advice. No attorney has reviewed
this project. This document records what is checkable in the repository and the questions that
still need counsel before a public release.

## What is in the repository

- **Project licence:** Apache License 2.0 — [LICENSE](../LICENSE). Root and desktop package
  manifests declare `Apache-2.0`; Cargo declares the same. The release preflight compares these
  values and requires the licence text.
- **Contribution terms:** [CONTRIBUTING.md](../CONTRIBUTING.md) states that contributions are
  under Apache-2.0 and no CLA is required at this alpha. [CODE_OF_CONDUCT.md](../CODE_OF_CONDUCT.md)
  is the contributor conduct policy. [SECURITY.md](../SECURITY.md) is the private-report path.
- **Naming:** README and app copy state that this is an independent project, **not affiliated
  with or endorsed by Microsoft**; Microsoft, Microsoft 365, Copilot and Work IQ are Microsoft
  trademarks. The About panel repeats the statement.
- **Third-party assets:** Fluent UI icons are MIT (attribution in CONTRIBUTING); type is system
  fonts; no Microsoft logos or product artwork are bundled as project assets. Research notes
  quote public Microsoft documentation and link to source pages, with dates recorded.
- **Dependency licence facts:** contributors can generate the installed graph with
  `pnpm licenses list --json`. It is an inventory, not a legal conclusion; transitive licence
  obligations, notices and versions must be reviewed for each release. `pnpm audit`,
  `cargo audit` and the SBOM workflow step address vulnerabilities and inventory only — they do
  not certify licence compatibility.
- **Data/telemetry:** no default telemetry; no hosted service is operated by this repository.
  Privacy controls and their limits are described in [UX_SPEC.md](UX_SPEC.md), `#/privacy` and
  [THREAT_MODEL.md](THREAT_MODEL.md). Do not claim a privacy certification.
- **Microsoft terms:** using Work IQ, Graph, Copilot and Microsoft 365 requires the user's own
  tenant licence, app registration and consent, and remains governed by their Microsoft
  agreements. This project grants no rights to Microsoft services or content.

## Still-review questions (not answered here)

1. Is the project name "Work IQ Studio" acceptable nominative use of Microsoft's trademark in
   the intended distribution jurisdictions? Does it need a disclaimer in installer/package metadata?
2. Do the quoted research excerpts and screenshots comply with the source terms and attribution
   requirements? Are any assets missing a licence file or attribution?
3. Does shipping `pnpm licenses list` dependencies require a NOTICE/THIRD_PARTY_NOTICES file
   beyond what the package manager records? Which transitive MPL/CC-BY items (if any) carry
   obligations in the shipped bundle?
4. What privacy notice, retention statement and data-processing terms are required before an
   employer distributes the desktop app to employees? Is a DPIA needed for traces that may
   contain excerpted Microsoft 365 content?
5. Are there jurisdiction-specific export, encryption or accessibility obligations for the
   planned installers? Is an accessibility conformance report (VPAT/ACR) expected?
6. What terms should govern Microsoft API usage warnings, support and the alpha's no-warranty
   posture alongside Apache-2.0?

## Review log

| Date | Activity | Outcome |
|---|---|---|
| 2026-12-20 | Maintainer document/licence checklist (AI-assisted) | Reviewed licence metadata, contribution terms, trademark disclaimers, third-party asset notes and privacy/telemetry copy. No attorney review; questions above remain open. |

Before a public/stable release: a qualified reviewer should confirm the answers above; add any
required notices; verify packaged third-party licences and SBOM; then record the reviewer, date
and scope here. Until then this item is **partial**, as shown in
[CLAIMS.md](CLAIMS.md) and [ROADMAP.md](../ROADMAP.md).
