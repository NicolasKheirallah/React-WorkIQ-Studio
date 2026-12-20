import { describe, expect, it } from 'vitest';
import {
  buildWorkIqRestTurnBody,
  DEFAULT_WORKIQ_REST_DRAFT,
  parseAdditionalContext,
  restBase,
  WORKIQ_REST_BETA_BASE,
  WORKIQ_REST_BASE,
  WORKIQ_REST_MAX_CONTEXT_ITEM_CHARS,
  workIqRestDraftProblem,
  type WorkIqRestDraft,
} from './workiq-rest';

const draft: WorkIqRestDraft = {
  ...DEFAULT_WORKIQ_REST_DRAFT,
  message: '  What changed this week?  ',
  timeZone: 'Europe/Stockholm',
};

describe('Work IQ REST chat helpers', () => {
  it('selects the explicit production and beta path prefixes', () => {
    expect(restBase('production')).toBe(WORKIQ_REST_BASE);
    expect(restBase('beta')).toBe(WORKIQ_REST_BETA_BASE);
    expect(WORKIQ_REST_BASE).toBe('https://workiq.svc.cloud.microsoft/rest');
    expect(WORKIQ_REST_BETA_BASE).toBe('https://workiq.svc.cloud.microsoft/rest/beta');
  });

  it('parses and de-duplicates one additional-context item per line', () => {
    expect(parseAdditionalContext(' first line \n\n second line\nfirst line\n  ')).toEqual([
      'first line',
      'second line',
    ]);
    expect(parseAdditionalContext('')).toEqual([]);
  });

  it('reuses chat draft validation and adds local additional-context guards', () => {
    expect(workIqRestDraftProblem(DEFAULT_WORKIQ_REST_DRAFT)).toContain('Enter a message');
    expect(workIqRestDraftProblem(draft)).toBeNull();
    expect(workIqRestDraftProblem({ ...draft, timeZone: 'Not/AZone' })).toContain(
      'not a recognised IANA time zone',
    );
    expect(
      workIqRestDraftProblem({ ...draft, fileUrisText: 'http://contoso.example/a' }),
    ).toContain('https');
    expect(
      workIqRestDraftProblem({
        ...draft,
        additionalContextText: Array.from({ length: 26 }, (_, index) => `fact ${index}`).join('\n'),
      }),
    ).toContain('At most 25');
    expect(
      workIqRestDraftProblem({
        ...draft,
        additionalContextText: 'x'.repeat(WORKIQ_REST_MAX_CONTEXT_ITEM_CHARS + 1),
      }),
    ).toContain('local guard');
  });

  it('builds the documented message, location, file, web and additional-context body', () => {
    const body = buildWorkIqRestTurnBody({
      ...draft,
      webEnabled: false,
      fileUrisText: 'https://contoso.sharepoint.com/sites/launch/plan.docx',
      additionalContextText: 'John Doe’s birthday is January 1st.\nSecond fact.',
    });
    expect(body).toEqual({
      message: { text: 'What changed this week?' },
      locationHint: { timeZone: 'Europe/Stockholm' },
      contextualResources: {
        files: [{ uri: 'https://contoso.sharepoint.com/sites/launch/plan.docx' }],
        webContext: { isWebEnabled: false },
      },
      additionalContext: [
        { text: 'John Doe’s birthday is January 1st.' },
        { text: 'Second fact.' },
      ],
    });
    expect(buildWorkIqRestTurnBody(draft)).not.toHaveProperty('additionalContext');
  });
});
