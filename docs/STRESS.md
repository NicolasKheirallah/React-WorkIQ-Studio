# Stress smoke and performance limits

**Status:** lightweight automated stress smoke only, **not** a load test, soak test, or benchmark. Long-running soak sessions, memory profiles, and low-end hardware numbers have not been collected.

## Covered checks

| Check | Test file | What is verified |
|---|---|---|
| Large payload (~4 MB, 4,000 rows) | `apps/desktop/src/lib/large-payload.test.ts` | Redaction, untrusted-text inspection, and truncated JSON leaf listing finish within a 5 s guard. |
| Trace regression report at volume | `apps/desktop/src/lib/stress.test.ts` | A 6,000-trace dataset (six tools, 500 calls per half per tool) generates a regression report within a 5 s guard (~6 ms observed locally). |
| Storage listing and pruning at volume | `apps/desktop/src/lib/stress.test.ts` | Lists 3,000 records (capped at 500), prunes to 500, and leaves sibling collections untouched (~4 ms observed locally). |
| UI at the in-memory trace cap | `tests/e2e/stress.spec.ts` | 900 stored traces load up to the 500-trace in-memory cap, render 500 rows, display 250 baseline + 250 current calls in the regression report, and pass an axe scan with the report open. |

Run these checks locally:

```bash
pnpm exec vitest run apps/desktop/src/lib/large-payload.test.ts apps/desktop/src/lib/stress.test.ts
pnpm exec playwright test tests/e2e/stress.spec.ts
```

The 5-second guards are deliberately generous so they catch accidental quadratic work without flaking on slow CI runners. Local millisecond timings are observations, not performance SLAs.

## Issue caught by stress E2E

The 500-trace E2E test caught an axe `aria-required-children` failure in the timeline when a trace had zero spans: `.gantt` had `role="list"` while containing only `aria-hidden` header and footer elements. Moving `role="list"` onto `.gantt__list` (wrapping span rows only) resolved the violation.

## Not covered yet

- Sustained soak runs (hours of repeated tool calls and trace writes) and heap/GC memory profiling
- Exact 16 MB response and SSE bounds, oversized JSON schemas, 1,000-tool catalogs, and rapid transport cancellations
- Rust concurrency and SQLite write behavior under thousands of writes or interrupted transactions
- Low-end hardware, thermal and battery impact, and cold-start latency
- Formal CI performance budgets beyond the Vite bundle-size warning and 5 s guards

See [THREAT_MODEL.md](THREAT_MODEL.md) (T9), [ROADMAP.md](../ROADMAP.md) (Phase 7), and [CLAIMS.md](CLAIMS.md).
