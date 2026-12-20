import { expect, test } from '@playwright/test';
import { expectNoAxeViolations } from './helpers';

test('Work IQ Listen (Preview), workload presets, and agent picker work in offline demo', async ({
  page,
}) => {
  await page.goto('/#/workiq?focus=demo');
  await expect(page.getByRole('heading', { name: 'Work IQ Explorer', level: 1 })).toBeVisible();

  // Load agents via list_agents
  await page.getByRole('button', { name: 'Load agents' }).click();
  await expect(page.locator('#workiq-ask-agent option')).not.toHaveCount(0);

  // Switch to Listen (Preview) tab and run synthetic transcript stream
  await page.getByRole('button', { name: 'Listen (Preview)' }).click();
  await expect(
    page.getByRole('heading', { name: /Work IQ Listen · Real-Time Transcripts/ }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Run synthetic transcript stream' }).click();
  await expect(page.getByText('Alex Rivera (Synthetic)')).toBeVisible();
  await expectNoAxeViolations(page, 'Work IQ Listen');
});

test('Retrieval Inspector supports SharePoint Embedded, Copilot Search API, and $batch matrix', async ({
  page,
}) => {
  await page.goto('/#/retrieval');
  await expect(
    page.getByRole('heading', { name: 'Copilot Retrieval Inspector', level: 1 }),
  ).toBeVisible();

  // Run Copilot Search API (beta preview) synthetic demo
  await page.getByRole('button', { name: 'Run Copilot Search' }).click();
  await expect(
    page.getByRole('heading', { name: 'Q4-Budget-Analysis.xlsx (synthetic)' }),
  ).toBeVisible();

  // Expand and run 3-query $batch matrix
  await page.getByText(/Multi-query Graph \$batch matrix/).click();
  await page.getByRole('button', { name: /Run \$batch \(3\)/ }).click();
  await expect(page.getByRole('table', { name: 'Batch matrix results' })).toBeVisible();
  await expectNoAxeViolations(page, 'Retrieval with Copilot Search and Batch Matrix');
});

test('Graph Explorer Copilot presets, Meeting AI Insights, Connector schema, and SDK snippets', async ({
  page,
}) => {
  await page.goto('/#/graph');
  await expect(page.getByRole('heading', { name: 'Graph Explorer', level: 1 })).toBeVisible();

  await page.getByRole('button', { name: 'Meeting AI Insights' }).click();
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Meeting AI Insights' })).toBeVisible();

  await page.getByRole('button', { name: 'Connector Schema' }).click();
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByText(/Copilot Connector Schema/)).toBeVisible();

  await page.getByText(/Graph SDK code snippet/).click();
  await expect(page.getByText(/graphClient/)).toBeVisible();
  await expectNoAxeViolations(page, 'Graph Explorer Copilot presets');
});

test('A2A Playground exposes SubscribeToTask, ListTasks, GetExtendedAgentCard, and JWS verifier', async ({
  page,
}) => {
  await page.goto('/#/a2a');
  await expect(page.getByRole('heading', { name: 'A2A Playground', level: 1 })).toBeVisible();
  await page.getByText('Task controls & endpoint options').click();
  await expect(page.getByRole('button', { name: 'Subscribe to task' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'List tasks' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Get extended card' })).toBeVisible();
  await expectNoAxeViolations(page, 'A2A 1.0 Playground');
});
