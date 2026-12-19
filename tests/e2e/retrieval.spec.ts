import { expect, test } from '@playwright/test';

test('synthetic Retrieval Inspector returns labelled grounding hits, cosine scores and raw JSON', async ({
  page,
}) => {
  await page.goto('/#/retrieval');
  await expect(
    page.getByRole('heading', { name: 'Copilot Retrieval Inspector', level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Live Graph (desktop)', exact: true }),
  ).toBeDisabled();
  await expect(page.locator('.retrieval-results')).toContainText('No retrieval request yet');

  const run = page.getByRole('button', { name: 'Run synthetic retrieval', exact: true });
  await expect(run).toBeEnabled();
  await run.click();

  await expect(page.locator('.retrieval-hit')).toHaveCount(3);
  await expect(page.locator('.retrieval-badge')).toContainText(
    'SYNTHETIC DEMO — NOT MICROSOFT 365',
  );
  await expect(page.locator('.retrieval-results')).toContainText(
    'Design system contribution guide (synthetic)',
  );
  await expect(page.locator('.retrieval-results')).toContainText('Synthetic — Internal');
  await expect(page.locator('.retrieval-score').first()).toContainText('cosine similarity 0.91');
  await expect(page.locator('.retrieval-score').first()).toHaveAttribute(
    'title',
    /cosine similarity/i,
  );
  await expect(page.locator('.retrieval-citation-note')).toContainText('Retrieval schema has no');

  await page.getByRole('button', { name: 'Raw JSON', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Raw retrieval response JSON' })).toContainText(
    '"retrievalHits"',
  );
  await page.getByRole('button', { name: 'Results', exact: true }).click();
  await expect(page.locator('.retrieval-hit')).toHaveCount(3);
});

test('retrieval form enforces query/result bounds and shows connector fields and missing scores', async ({
  page,
}) => {
  await page.goto('/#/retrieval');
  const query = page.locator('#retrieval-query');
  const formError = page.locator('.retrieval-form .inline-error');
  const run = page.getByRole('button', { name: 'Run synthetic retrieval', exact: true });

  await query.fill('a'.repeat(1501));
  await expect(formError).toContainText('at most 1,500');
  await expect(run).toBeDisabled();

  await page.getByRole('button', { name: 'Load example', exact: true }).click();
  await expect(formError).toHaveCount(0);
  await page.locator('#retrieval-max').fill('26');
  await expect(formError).toContainText('Maximum results must be a whole number from 1 to 25');
  await expect(run).toBeDisabled();
  await page.locator('#retrieval-max').fill('2');
  await expect(formError).toHaveCount(0);

  // Connector IDs only appear for externalItem; switching away drops the stale hidden value.
  await page.locator('#retrieval-data-source').selectOption('externalItem');
  await expect(page.locator('#retrieval-connections')).toBeVisible();
  await page.locator('#retrieval-connections').fill('ContosoITServiceNowKB');
  await page.locator('#retrieval-metadata').fill('title');
  await run.click();

  await expect(page.locator('.retrieval-hit')).toHaveCount(2);
  await expect(page.locator('.retrieval-badge')).toContainText('SYNTHETIC DEMO');
  await expect(page.locator('.retrieval-hit').nth(0)).toContainText(
    'Service Hub — How to request design tool access (synthetic connector)',
  );
  await expect(page.locator('.retrieval-hit').nth(0)).not.toContainText('author');
  await expect(page.locator('.retrieval-hit').nth(1)).toContainText('no relevanceScore returned');
  await expect(page.locator('.retrieval-request-summary')).toContainText('Connector IDs');
  await expect(page.locator('.retrieval-request-summary')).toContainText('ContosoITServiceNowKB');

  await page.locator('#retrieval-data-source').selectOption('oneDriveBusiness');
  await expect(page.locator('#retrieval-connections')).toHaveCount(0);
  await expect(run).toBeEnabled();
  await run.click();
  await expect(page.locator('.retrieval-hit')).toHaveCount(2);
  await expect(page.locator('.retrieval-results')).toContainText(
    'Design system onboarding notes (synthetic)',
  );
});

test('live mode uses a saved Graph profile and posts a validated, token-free request through IPC', async ({
  page,
}) => {
  // First create a Graph profile in the ordinary browser preview (metadata is stored in localStorage).
  await page.goto('/#/connections');
  await page.getByRole('button', { name: 'New connection', exact: true }).click();
  await page.getByRole('checkbox', { name: /Work IQ Read/ }).uncheck();
  await page.getByRole('checkbox', { name: /Files\.Read\.All/ }).check();
  await page.getByRole('checkbox', { name: /Sites\.Read\.All/ }).check();
  await page.locator('#profile-name').fill('Synthetic Graph profile');
  await page.locator('#profile-tenant').fill('contoso.onmicrosoft.com');
  await page.locator('#profile-client-id').fill('33333333-3333-3333-3333-333333333333');
  await page
    .locator('.connection-form')
    .getByRole('button', { name: 'Save profile', exact: true })
    .click();
  await expect(page.getByRole('heading', { name: 'Synthetic Graph profile' })).toBeVisible();

  // Reload into a fake desktop runtime that implements only the IPC boundaries this page uses.
  await page.addInitScript(() => {
    const internals = window as any;
    internals.__mockRetrievalCalls = [];
    internals.__TAURI_INTERNALS__ = {
      invoke: async (cmd: string, args: unknown) => {
        if (cmd === 'documents_list' || cmd === 'documents_clear')
          return cmd === 'documents_list' ? [] : 0;
        if (cmd === 'copilot_retrieval_run') {
          internals.__mockRetrievalCalls.push(args);
          return {
            result: {
              retrievalHits: [
                {
                  webUrl: 'https://contoso.example/mock-live-hit',
                  resourceType: 'driveItem',
                  sensitivityLabel: { displayName: 'Synthetic label' },
                  resourceMetadata: { title: 'Mock live path hit' },
                  extracts: [
                    {
                      text: 'Synthetic response from the mocked desktop IPC boundary — not Microsoft Graph data.',
                      relevanceScore: 0.5,
                    },
                  ],
                },
              ],
            },
            durationMs: 37,
            status: 200,
          };
        }
        throw new Error(`Unexpected command in mock desktop runtime: ${cmd}`);
      },
    };
  });
  await page.goto('/?mockDesktop=1#/retrieval');
  await expect(
    page.getByRole('heading', { name: 'Copilot Retrieval Inspector', level: 1 }),
  ).toBeVisible();

  const liveMode = page.getByRole('button', { name: 'Live Graph (desktop)', exact: true });
  await expect(liveMode).toBeEnabled();
  await liveMode.click();
  await expect(page.locator('#retrieval-profile')).toBeVisible();
  await expect(page.locator('#retrieval-profile')).toHaveValue(/profile_/);
  await expect(page.locator('#retrieval-profile option')).toHaveText(['Synthetic Graph profile']);
  await expect(page.locator('.retrieval-form')).toContainText('Files.Read.All');

  // The profile has Files.Read.All + Sites.Read.All but not ExternalItem.Read.All.
  await page.locator('#retrieval-data-source').selectOption('externalItem');
  await expect(page.locator('.retrieval-form .callout--warning')).toContainText(
    'missing ExternalItem.Read.All',
  );
  await expect(
    page.getByRole('button', { name: 'Run live Graph request', exact: true }),
  ).toBeDisabled();
  await page.locator('#retrieval-data-source').selectOption('sharePoint');

  await page.getByRole('button', { name: 'Run live Graph request', exact: true }).click();
  await expect(page.locator('.retrieval-hit')).toHaveCount(1);
  await expect(page.locator('.retrieval-badge')).toContainText(
    'LIVE PATH (UNVERIFIED IN THIS BUILD)',
  );
  await expect(page.locator('.retrieval-badge')).not.toContainText('SYNTHETIC');
  await expect(page.locator('.retrieval-hit')).toContainText('Mock live path hit');
  await expect(page.locator('.retrieval-hit')).toContainText('cosine similarity 0.50');
  await expect(page.locator('.retrieval-result-meta')).toContainText('HTTP 200');
  await expect(page.locator('.retrieval-result-meta')).toContainText('37 ms');

  const calls = await page.evaluate(() => (window as any).__mockRetrievalCalls);
  expect(calls).toHaveLength(1);
  const request = calls[0].request;
  expect(request.auth.scopes).toEqual(
    expect.arrayContaining([
      'Files.Read.All',
      'Sites.Read.All',
      'openid',
      'profile',
      'offline_access',
    ]),
  );
  expect(request.auth.scopes).not.toContain('WorkIQ.Read');
  expect(request.queryString).toBe('How do I request access to the Contoso design system?');
  expect(request.dataSource).toBe('sharePoint');
  expect(request.maximumNumberOfResults).toBe(10);
  expect(request.resourceMetadata).toEqual(['title', 'author']);
  // No token/secret material is ever sent from the webview to the Rust command.
  expect(JSON.stringify(calls[0])).not.toMatch(/accessToken|refreshToken|bearer/i);
  expect(Object.keys(request)).not.toContain('accessToken');
});
