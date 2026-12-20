# Stress smoke and performance limits

**Status:** small automated stress smoke; **not** a full load test, soak test or benchmark.
There are still no long-running stress runs, memory profiles or low-end-device numbers.

## What is covered

| Check | Command / file | What passes |
|---|---|---|
| Large payload (~4 MB, 4,000 rows) | `apps/desktop/src/lib/large-payload.test.ts` | Redaction, untrusted-text inspection and JSON leaf listing finish under a deliberately generous 5 s guard; leaf listing truncates. |
| Trace report at volume | `apps/desktop/src/lib/stress.test.ts` | A 6,000-trace set (six tools, both halves 500/tool) builds a regression report under the 5 s guard and produces expected group counts. One local run observed ~6 ms. |
| Storage listing + pruning at volume | `apps/desktop/src/lib/stress.test.ts` | Lists 3,000 records (cap 500), prunes to 500, leaves a sibling collection untouched. One local run observed ~4 ms for the combined operations. |
| UI at the in-memory cap | `tests/e2e/stress.spec.ts` | Seeded 900 stored traces load as the 500-trace in-memory cap; the list renders 500 rows and the regression report shows 250 baseline + 250 current across six groups; axe scans the open report page. |

Run:

```sh
pnpm exec vitest run apps/desktop/src/lib/large-payload.test.ts apps/desktop/src/lib/stress.test.ts
pnpm exec playwright test tests/e2e/stress.spec.ts
```

The time guards are intentionally generous (5 s). They catch accidental quadratic work, not a
slow CI runner, and the observed milliseconds are not performance promises.

## Finding fixed by the stress E2E

The 500-trace seeded page exposed an axe `aria-required-children` failure in the timeline when a
trace had **zero spans**: the outer `.gantt` had `role="list"` while its only children were an
`aria-hidden` header, footer and (absent) list items. The list role now wraps only actual span
rows inside `.gantt__list`; head/foot are outside it and CSS keeps the same spacing. The stress
E2E now runs axe with the report open.

## Not covered yet

- Sustained soak sessions (hours of repeated calls/traces) and heap/GC/memory profiling.
- The exact 16 MB response / SSE bounds, oversized schemas, 1,000-tool catalogs and repeated
  cancellations at the transport boundary.
- Rust concurrency and local SQLite behaviour under thousands of writes or interrupted writes.
- Low-end hardware, thermal/battery impact and cold-start time.
- A formal performance budget in CI beyond the existing bundle-size budget and generous guards.

See [THREAT_MODEL.md](THREAT_MODEL.md) (T9), [ROADMAP.md](../ROADMAP.md) Phase 7 and
[CLAIMS.md](CLAIMS.md) for the limits.
