import { expect, test } from '@playwright/test';
import { expectNoAxeViolations } from './helpers';

test('protocol contracts compares seven surfaces and explains which ones do not fit', async ({
  page,
}) => {
  await page.goto('/#/protocol-contracts');
  await expect(page.getByRole('heading', { name: 'Protocol contracts', level: 1 })).toBeVisible();
  await expect(page.locator('.compare-warning')).toContainText(
    'Nothing here is a universal Copilot API',
  );
  await expect(page.locator('.compare-card')).toHaveCount(7);

  const rest = page.locator('#compare-workiq-rest-chat');
  await expect(rest).toContainText('Work IQ REST Chat');
  await expect(rest).toContainText('WorkIQAgent.Ask');
  await expect(rest).toContainText('chatOverStream');
  await expect(rest).toContainText('Not for');
  await expect(rest).toContainText('Graph-hosted Copilot Chat API');
  const chat = page.locator('#compare-copilot-chat-api');
  await expect(chat).toContainText('beta only');
  await expect(chat).toContainText('Chat.Read');
  await expect(chat).toContainText('CopilotChat.Read');
  await expect(chat).toContainText('Wired in part');
  const graph = page.locator('#compare-graph-resource');
  await expect(graph).toContainText('Planned');
  await expect(graph).toContainText('still planned');
  const a2a = page.locator('#compare-workiq-a2a');
  await expect(a2a).toContainText('no A2A message or task transport');

  await page.locator('#compare-use-case').selectOption('grounding');
  const guide = page.locator('.compare-guide__answer');
  await expect(guide).toContainText('Copilot Retrieval API');
  await expect(guide).toContainText('Work IQ MCP · retrieve');
  await expect(guide).toContainText('Neither generates an answer');
  await guide.getByRole('button', { name: 'Work IQ MCP · retrieve' }).click();
  await expect(page.locator('#compare-workiq-mcp-retrieve')).toBeFocused();

  await page.locator('#compare-use-case').selectOption('conversation');
  await expect(guide).toContainText('Work IQ REST Chat');
  await expect(guide).toContainText('Graph-hosted Copilot Chat API');
  await expectNoAxeViolations(page, 'Protocol contracts');

  await rest.getByRole('button', { name: 'Open Work IQ REST Chat' }).click();
  await expect(page).toHaveURL(/#\/workiq-rest$/);
  await expect(page.getByRole('heading', { name: 'Work IQ REST Chat', level: 1 })).toBeVisible();

  await page.goto('/#/protocol-contracts');
  await page.getByRole('button', { name: 'Open Compare surfaces' }).click();
  await expect(page).toHaveURL(/#\/compare$/);
  await expect(page.getByRole('heading', { name: 'Compare surfaces', level: 1 })).toBeVisible();
});
