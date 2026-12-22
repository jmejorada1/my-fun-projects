import { resolve } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { type Page, type TestInfo, expect } from '@playwright/test';

const SCREENSHOT_DIR = resolve(import.meta.dirname, '../../e2e-output/screenshots');

export const COLOR_SCHEMES = ['light', 'dark'] as const;

/** A full-page capture for reviewing the look; nothing compares it automatically (plan Q5). */
export async function captureScreen(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  await page.screenshot({
    path: resolve(SCREENSHOT_DIR, testInfo.project.name, `${name}.png`),
    fullPage: true,
  });
}

export async function expectNoHorizontalScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, 'pixels wider than the viewport').toBeLessThanOrEqual(0);
}

/**
 * Records axe violations in the report without failing: U1 only takes a
 * baseline. From plan U3 on, restyled screens must have no serious or
 * critical ones.
 */
export async function reportAccessibility(
  page: Page,
  testInfo: TestInfo,
  name: string,
): Promise<void> {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const summary = violations.map((v) => `${v.impact ?? 'unknown'}: ${v.id} (${v.nodes.length})`);
  testInfo.annotations.push({ type: `axe ${name}`, description: summary.join('; ') || 'none' });
  await testInfo.attach(`axe-${name}.json`, {
    body: JSON.stringify(violations, null, 2),
    contentType: 'application/json',
  });
}
