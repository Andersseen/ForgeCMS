import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/**
 * Spec 129: every public page can be read. No text under 12 px, and no WCAG A/AA violation (contrast included), in
 * light and dark, on a phone and on a desktop. Reduced motion, because axe reads the colours of the moment it runs.
 */
const PAGES = [
  '/',
  '/es',
  '/demo',
  '/packages',
  '/es/agent-kit',
  '/analytics',
  '/uk/roadmap',
  '/privacy',
  '/docs/introduction',
  '/docs/collections',
  '/es/docs/angular-quickstart'
];

test.use({ contextOptions: { reducedMotion: 'reduce' } });

async function smallText(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found = new Set<string>();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = walker.currentNode.textContent?.trim() ?? '';
      const element = walker.currentNode.parentElement;
      if (text === '' || element === null || element.closest('script, style, noscript, svg'))
        continue;
      if (!element.checkVisibility() || element.getBoundingClientRect().width <= 1) continue;
      const size = parseFloat(getComputedStyle(element).fontSize);
      if (size < 12) found.add(`${size}px .${element.className} "${text.slice(0, 40)}"`);
    }
    return [...found];
  });
}

for (const theme of ['light', 'dark'] as const) {
  for (const width of [390, 1366]) {
    test(`public pages are readable in ${theme} at ${width}px`, async ({ page }) => {
      test.slow();
      await page.addInitScript((mode) => localStorage.setItem('forgecms-theme', mode), theme);
      await page.setViewportSize({ width, height: 844 });
      for (const path of PAGES) {
        await page.goto(path);
        await expect(page.locator('h1').first()).toBeVisible();
        await page.waitForLoadState('networkidle');
        await expect(page.locator('html')).toHaveClass(
          theme === 'dark' ? /\bdark\b/ : /^(?!.*\bdark\b)/
        );
        expect.soft(await smallText(page), `text under 12px on ${path}`).toEqual([]);
        const { violations } = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze();
        expect
          .soft(
            violations.flatMap((v) =>
              v.nodes.map((n) => `${v.id}: ${n.target.join(' ')} ${n.any[0]?.message ?? ''}`)
            ),
            `axe on ${path}`
          )
          .toEqual([]);
      }
    });
  }
}
