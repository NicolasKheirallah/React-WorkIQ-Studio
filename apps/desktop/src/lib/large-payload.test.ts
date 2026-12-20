import { redactValue } from '@workiq-studio/core';
import { describe, expect, it } from 'vitest';
import { jsonLeaves } from './json-paths';
import { inspectUntrusted } from './untrusted';

// About 4 MB, the largest single read Work IQ documents for a blob.
const payload = {
  rows: Array.from({ length: 4000 }, (_, i) => ({ id: i, body: 'word '.repeat(200) })),
};

describe('a large response', () => {
  it('is redacted, inspected and listed quickly enough not to freeze the window', () => {
    const started = performance.now();
    redactValue(payload);
    inspectUntrusted(payload);
    const { truncated } = jsonLeaves(payload);
    // Generous on purpose: this catches a quadratic mistake, not a slow machine.
    expect(performance.now() - started).toBeLessThan(5000);
    expect(truncated).toBe(true);
  }, 20_000);
});
