import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { SCENARIO_META as SCENARIOS } from '../src/scenarioMeta';

// The four widths from docs/standards/ui.md: phone, tablet portrait, tablet landscape / small laptop, laptop.
const WIDTHS = [360, 768, 1024, 1440] as const;
// Jira gives global and admin pages an iframe 80 px narrower than its window
// (its sidebar and margins), so on a 360 px phone a page is only 280 px wide.
// Page scenarios run there too; the issue panel and dialogs keep the four widths.
const PAGE_IFRAME = 280;
const PAGE_SCENARIOS = /^(wall|project|drills|admin|profile|catalogue|regimes|portfolio)-/;
const THEMES = ['light', 'dark'] as const;
type Theme = (typeof THEMES)[number];
type Width = (typeof WIDTHS)[number] | typeof PAGE_IFRAME;
// CI's smoke run: every screen at the narrowest width in light and the widest in
// dark, so both themes and both extremes are checked in a quarter of the time.
// `npm run verify` keeps the full matrix.
const SMOKE = process.env['E2E_SMOKE'] === '1';

function matrix(scenarioId: string): readonly (readonly [Theme, Width])[] {
  const page = PAGE_SCENARIOS.test(scenarioId);
  if (SMOKE)
    return [
      ['light', page ? PAGE_IFRAME : 360],
      ['dark', 1440],
    ];
  const widths: readonly Width[] = page ? [PAGE_IFRAME, ...WIDTHS] : WIDTHS;
  return THEMES.flatMap((theme) => widths.map((width) => [theme, width] as const));
}

/** Elements whose box extends past the viewport's right edge, ignoring zero-size nodes. */
async function overflowingElements(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const limit = document.documentElement.clientWidth + 0.5;
    return [...document.body.querySelectorAll('*')]
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.right > limit;
      })
      .map(
        (el) =>
          `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''} "${el.textContent.trim().slice(0, 40)}"`,
      );
  });
}

for (const scenario of SCENARIOS) {
  for (const [theme, width] of matrix(scenario.id)) {
    test(`${scenario.id} · ${theme} · ${width}px`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/?scenario=${scenario.id}&theme=${theme}`);
      // A scenario of a state an action leads to performs the action first.
      if ('clickTab' in scenario) {
        // On compact widths the wall shows its views as a group of buttons, not tabs.
        const tab = page.getByRole('tab', { name: scenario.clickTab }).filter({ visible: true });
        const view = page
          .getByRole('button', { name: scenario.clickTab })
          .filter({ visible: true });
        // Waits for whichever appears: counting first raced a page still loading.
        await tab.or(view).first().click();
        // A pressed view button left hovered measures below 4.5:1, as below.
        await page.mouse.move(0, 0);
      }
      if ('click' in scenario) {
        for (const name of [scenario.click].flat()) {
          await page.getByRole('button', { name }).first().click();
        }
        // Hover is transient; ADS's selected-and-hovered button pair measures 3.9:1,
        // so the pointer leaves before the settled screen is measured.
        await page.mouse.move(0, 0);
      }
      // Tables also render as cards below 480 px, one of the two hidden: wait for a visible copy.
      await expect(
        page.getByText(scenario.readyText).filter({ visible: true }).first(),
      ).toBeVisible();
      // startSurface degrades silently if theming fails; make sure dark really is dark.
      await expect(page.locator('html')).toHaveAttribute('data-color-mode', theme);
      // Measure the settled screen: axe reads colours mid-fade as low contrast.
      // Looping animations (the loading shimmer) never finish, so only finite ones count.
      await page.waitForFunction(() =>
        document
          .getAnimations()
          .every(
            (animation) =>
              animation.playState !== 'running' ||
              animation.effect?.getComputedTiming().iterations === Infinity,
          ),
      );

      const { scrollWidth, clientWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(scrollWidth, 'page must not scroll horizontally').toBeLessThanOrEqual(clientWidth);
      expect(await overflowingElements(page), 'no element may extend past the viewport').toEqual(
        [],
      );

      const axe = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(
        axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
      ).toEqual([]);

      await page.screenshot({
        path: testInfo.outputPath(`${scenario.id}-${theme}-${width}.png`),
        fullPage: true,
      });
    });
  }
}
