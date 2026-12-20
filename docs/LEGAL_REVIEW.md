# Documentation and legal-review checklist

**Status:** maintainer documentation and licence checklist, not legal advice. No attorney has reviewed this project. This document records what is verifiable in the repository and lists the open questions that require legal counsel before a public release.

## What is in the repository

- **Project licence:** Apache License 2.0 ([LICENSE](../LICENSE)). Root `package.json`, desktop `package.json`, and `Cargo.toml` all declare `Apache-2.0`. `pnpm release:preflight` checks these fields and verifies that `LICENSE` is present.
- **Contribution and community terms:** [CONTRIBUTING.md](../CONTRIBUTING.md) states that contributions are licensed under Apache-2.0 with no CLA during alpha. [CODE_OF_CONDUCT.md](../CODE_OF_CONDUCT.md) sets community standards, and [SECURITY.md](../SECURITY.md) defines private vulnerability reporting.
- **Trademark and affiliation notice:** [README.md](../README.md) and Settings → About state that Work IQ Studio is an independent open-source project, not affiliated with or endorsed by Microsoft, and that Microsoft, Microsoft 365, Copilot, and Work IQ are Microsoft trademarks.
- **Third-party assets:** Fluent UI icons are MIT-licensed (attributed in `CONTRIBUTING.md`), fonts use system stacks, and no Microsoft logos or product artwork are bundled. Research notes quote public Microsoft documentation with source links and page dates.
- **Dependency licence inventory:** run `pnpm licenses list --json` to inspect installed Node dependencies. This is an inventory, not a legal clearance. `pnpm audit`, `cargo audit`, and the CI SBOM step cover vulnerabilities and inventory only, not licence compatibility.
- **Data and telemetry:** no default telemetry and no hosted service. Local storage and privacy limits are documented in [UX_SPEC.md](UX_SPEC.md), `#/privacy`, and [THREAT_MODEL.md](THREAT_MODEL.md). No privacy certification is claimed.
- **Microsoft service terms:** accessing Work IQ, Graph, Copilot, or Microsoft 365 requires the user's own tenant licence, app registration, and consent under their Microsoft agreements. This project grants no rights to Microsoft services or content.

## Open questions for legal counsel

1. Is the name "Work IQ Studio" acceptable nominative use of Microsoft's trademark in target distribution jurisdictions, and does installer or package metadata need an additional disclaimer?
2. Do the quoted research excerpts and screenshots comply with source terms and attribution rules? Are any assets missing a licence file or attribution?
3. Does shipping dependencies listed by `pnpm licenses list` require a `NOTICE` or `THIRD_PARTY_NOTICES` file beyond package manager metadata? Do any transitive MPL or CC-BY packages carry bundle obligations?
4. What privacy notice, retention statement, and data-processing terms are required before an employer distributes the desktop app internally? Is a DPIA needed for local traces that may contain Microsoft 365 excerpts?
5. Do planned installers carry jurisdiction-specific export, encryption, or accessibility obligations (such as a VPAT or ACR)?
6. What wording should accompany Microsoft API usage warnings, support expectations, and the alpha no-warranty posture alongside Apache-2.0?

## Review log

| Date | Activity | Outcome |
|---|---|---|
| 2026-12-20 | Maintainer checklist (AI-assisted) | Checked licence metadata, contribution terms, trademark notices, third-party asset notes, and privacy copy. No attorney review; all six questions above remain open. |

Before a public release, a qualified reviewer should answer the questions above, add any required notices, review packaged third-party licences and the SBOM, and record their name, date, and scope here. Until then, this item remains **partial** in [CLAIMS.md](CLAIMS.md) and [ROADMAP.md](../ROADMAP.md).
