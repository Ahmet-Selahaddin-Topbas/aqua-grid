/**
 * End-to-end: the approved panel UI driving the real API on a fresh SYNTHETIC DEMO database.
 * Tests run in order and share one database.
 */
import { expect, test, type Page } from '@playwright/test';

async function actAs(page: Page, name: string) {
  await page.getByLabel('Acting as').selectOption({ label: name });
}

test.beforeEach(async ({ page }) => {
  await page.goto('/#/overview');
  await actAs(page, 'Demo Operator');
});

test('Overview shows figures computed from records, the queue and the synthetic banner', async ({ page }) => {
  await expect(page.getByText('SYNTHETIC DEMO DATA — values exercise software pathways only.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Today on the farm' })).toBeVisible();
  await expect(page.getByTestId('kpi-awaiting')).toHaveText('2');
  await expect(page.getByTestId('kpi-hold')).toHaveText('1');
  await expect(page.getByTestId('kpi-changes')).toHaveText('0');
  await expect(page.getByTestId('kpi-audit')).toHaveText('Intact');
  await expect(page.getByTestId('queue-item')).toHaveCount(3);
  await expect(page.getByText(/of 8 readiness items met/)).toBeVisible();
  await expect(page.getByText('MISSING · critical input')).toBeVisible();
});

test('RECOMMEND → acknowledgements → APPROVE → execution → outcome → learning note → CLOSED', async ({ page }) => {
  await page.getByRole('button', { name: 'Review' }).click();
  await expect(page.getByText('System recommendation')).toBeVisible();
  await expect(page.getByText('SYNTHETIC DEMO SCORING METHOD — NOT SCIENTIFICALLY VALIDATED — NOT APPROVED FOR PRODUCTION').first()).toBeVisible();
  const gated = page.getByRole('button', { name: 'Tick the acknowledgements to approve' });
  await expect(gated).toBeDisabled();
  await page.getByText(/I acknowledge the AMBER caution/).click();
  await page.getByText(/ESTIMATED biomass influences this decision/).click();
  await page.getByRole('button', { name: /^Approve Ration 2/ }).click();
  await expect(page.locator('.lifecycle .current')).toHaveText('Approved');
  await page.getByLabel('Executed parameters').fill('ration_kg_per_day=940');
  await page.getByLabel('Deviation from the decided action (optional)').fill('10 kg less delivered');
  await page.getByRole('button', { name: 'Record execution' }).click();
  await expect(page.locator('.lifecycle .current')).toHaveText('Executed');
  await page.getByLabel('Actual outcome').fill('Ration delivered; fish fed normally.');
  await page.getByRole('button', { name: 'Record outcome' }).click();
  await expect(page.locator('.lifecycle .current')).toHaveText('Outcome recorded');
  await page.getByLabel('Learning note').fill('Morning DO check before feeding worked well.');
  await page.getByRole('button', { name: 'Save note' }).click();
  await expect(page.locator('.lifecycle .current')).toHaveText('Closed');
  await expect(page.getByText('Approve · Ration 2 (medium)')).toBeVisible();
});

test('HOLD → add the missing reading → re-run on current data as a linked decision', async ({ page }) => {
  await page.getByRole('button', { name: 'Add DO reading' }).click();
  await expect(page.getByText(/Resolving HOLD on AG-DEMO-/)).toBeVisible();
  await page.getByLabel('Value').fill('7.1');
  await page.getByRole('button', { name: 'Record observation' }).click();
  await expect(page.getByText(/Recorded. You can now re-run/)).toBeVisible();
  await page.getByRole('link', { name: 'Overview', exact: true }).click();
  await page.getByRole('button', { name: 'Re-run with current data' }).click();
  await expect(page.getByText(/Re-run of AG-DEMO-/)).toBeVisible();
  await expect(page.getByText('System recommendation')).toBeVisible();
});

test('FEASIBLE_UNRANKED → choose without ranking carries the mandatory label', async ({ page }) => {
  await page.getByRole('button', { name: 'Choose or close' }).click();
  await expect(page.getByText('No recommendation — options not ranked')).toBeVisible();
  await page.getByLabel('Feasible option').selectOption({ index: 1 });
  await page.getByLabel('Reason (required)').fill('Operator judgement on site');
  await page.getByText(/ESTIMATED biomass influences this decision/).click();
  await page.getByRole('button', { name: 'Choose without ranking' }).click();
  await expect(page.locator('.lifecycle .current')).toHaveText('Chosen without ranking');
  await expect(page.locator('.record.label').getByText('CHOSEN WITHOUT RANKING — NOT RECOMMENDED BY AQUA-GRID.')).toBeVisible();
});

test('Workspace → evaluate → REJECT with a reason; NO_FEASIBLE_OPTION for low oxygen', async ({ page }) => {
  await page.getByRole('link', { name: 'Start a decision' }).click();
  await expect(page.getByText('Critical inputs are present and usable.')).toBeVisible();
  await page.getByRole('button', { name: 'Validate & evaluate' }).click();
  await expect(page.getByText('System recommendation')).toBeVisible();
  await page.getByRole('button', { name: 'Reject', exact: true }).click();
  await page.getByLabel('Reason (required)').fill('Weather window closing');
  await page.getByRole('button', { name: /Reject — nothing will be executed/ }).click();
  await expect(page.locator('.lifecycle .current')).toHaveText('Rejected');

  await page.goto('/#/workspace');
  await page.getByLabel('Cage').selectOption({ label: 'Cage C — low DO (NO FEASIBLE OPTION)' });
  await page.getByRole('button', { name: 'Validate & evaluate' }).click();
  await expect(page.getByText('No feasible option — no recommendation')).toBeVisible();
  await expect(page.getByText('RED · NOT FEASIBLE')).toHaveCount(3);
});

test('A revision to RED parameters is refused (H4)', async ({ page }) => {
  await page.goto('/#/workspace');
  await page.getByRole('button', { name: 'Validate & evaluate' }).click();
  await page.getByRole('button', { name: 'Revise' }).click();
  await page.getByRole('textbox', { name: 'Parameters' }).fill('ration_kg_per_day=1300, demo_production_score=99');
  await page.getByLabel('Reason (required)').fill('Try a larger ration');
  await page.getByText(/If the new option is AMBER/).click();
  await page.getByText(/ESTIMATED biomass influences this decision/).last().click();
  await page.getByRole('button', { name: 'Submit revision' }).click();
  await expect(page.getByText(/REVISION BLOCKED/)).toBeVisible();
  await expect(page.locator('.lifecycle .current')).toHaveText('Recommended');
});

test('Governance: requested by the Manager, approved by the Data Steward, activated as a new version', async ({ page }) => {
  await actAs(page, 'Demo Manager');
  await page.goto('/#/governance');
  await page.getByLabel('Target line').selectOption('TEST');
  await page.getByLabel('Rationale').fill('Accept an estimated temperature as context');
  await page.getByRole('button', { name: 'Submit request' }).click();
  await expect(page.getByText(/Request recorded/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Activate' })).toHaveCount(0);
  await actAs(page, 'Demo Data Steward');
  await page.getByRole('button', { name: 'Steward approve' }).click();
  await page.getByRole('button', { name: 'Activate' }).click();
  await expect(page.getByText('Activated: a new rule-set version was created.')).toBeVisible();
  await expect(page.getByText('TEST v5')).toBeVisible();
});

test('A non-operator sees no decision controls; the audit chain verifies', async ({ page }) => {
  await actAs(page, 'Demo Reviewer');
  await page.goto('/#/library');
  await page.getByRole('link', { name: /AG-DEMO-2026-0003/ }).click();
  await expect(page.getByText(/Demo Reviewer cannot act on this decision/)).toBeVisible();
  await expect(page.getByRole('button', { name: /Approve/ })).toHaveCount(0);
  await page.goto('/#/audit');
  await page.getByRole('button', { name: 'Verify chain now' }).click();
  await expect(page.getByText('Chain intact.')).toBeVisible();
});

test('Export: the data package (.zip) and a Decision Card as PDF', async ({ page }) => {
  const standalone = String(test.info().project.use.baseURL).includes('5190');
  const take = async (click: () => Promise<void>): Promise<{ filename: string; head: string }> => {
    if (!standalone) {
      const [download] = await Promise.all([page.waitForEvent('download'), click()]);
      const chunks: Buffer[] = [];
      for await (const c of await download.createReadStream()) chunks.push(c as Buffer);
      return { filename: download.suggestedFilename(), head: Buffer.concat(chunks).subarray(0, 4).toString('latin1') };
    }
    await click();
    const saved = await page.waitForFunction(() => (window as unknown as { __saved?: { filename: string; head: string } }).__saved);
    const value = (await saved.jsonValue()) as { filename: string; head: string };
    await page.evaluate(() => delete (window as unknown as { __saved?: unknown }).__saved);
    return value;
  };
  if (standalone) {
    // Inside an artifact the page cannot download by itself; it hands the file to the platform's downloads capability.
    await page.addInitScript(() => {
      (window as unknown as { claude: unknown }).claude = {
        use: async (name: string) =>
          name === 'downloads'
            ? {
                save: async ({ filename, data }: { filename: string; data: Blob }) => {
                  const head = new TextDecoder('latin1').decode(new Uint8Array(await data.slice(0, 4).arrayBuffer()));
                  (window as unknown as { __saved: unknown }).__saved = { filename, head };
                  return { status: 'saved' };
                },
              }
            : null,
      };
    });
    await page.reload();
    await page.getByRole('link', { name: 'Overview' }).click();
  }
  await page.getByRole('link', { name: 'Audit trail' }).click();
  const zip = await take(() => page.getByRole('button', { name: 'Download data (.zip)' }).click());
  expect(zip.filename).toMatch(/^aqua-grid-export-.+\.zip$/);
  expect(zip.head).toBe('PK\u0003\u0004');
  await expect(page.getByRole('status').filter({ hasText: 'Downloaded aqua-grid-export-' })).toBeVisible();

  await page.getByRole('link', { name: 'Decision Library' }).click();
  await page.locator('tr.clickable').first().click();
  const pdf = await take(() => page.getByRole('button', { name: 'Download PDF' }).click());
  expect(pdf.filename).toMatch(/^aqua-grid-ag-demo-2026-\d+\.pdf$/);
  expect(pdf.head).toBe('%PDF');
});
