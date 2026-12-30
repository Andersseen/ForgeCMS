import { expect, test } from '@playwright/test';
import { CURRENT_FORGE_VERSION, FORGE_CHANNELS } from '../src/app/forge-release';

test('presents ForgeCMS as an Angular-native product', async ({ page }) => {
  await page.goto('/');

  await expect(page).toHaveTitle(/Angular-native headless CMS/);
  await expect(
    page.getByRole('heading', { name: 'Your content. Your code. Your Angular.' })
  ).toBeVisible();
  await expect(page.getByRole('group', { name: 'Install command' })).toContainText(
    '@forge-cms/runtime'
  );
  // Spec 130: seven blocks, each with one job. "Who is behind it" waits for the maintainer's own words.
  await expect(page.locator('main section')).toHaveCount(6);
  for (const id of ['product', 'video', 'reasons', 'try', 'fit', 'start'])
    await expect(page.locator(`main section#${id}`)).toBeVisible();
  // Nothing drawn is presented as the product.
  await expect(page.getByText(/illustrative/i)).toHaveCount(0);
});

test('global navigation gives Product, Demo and Docs equal routes', async ({ page }) => {
  await page.goto('/');

  const header = page.locator('.forge-header');
  await expect(header.getByRole('link', { name: 'Product', exact: true })).toHaveAttribute(
    'href',
    new RegExp('/#product$')
  );
  await expect(header.getByRole('link', { name: 'Demo', exact: true })).toHaveAttribute(
    'href',
    new RegExp('/demo$')
  );
  await expect(header.getByRole('link', { name: 'Docs', exact: true })).toHaveAttribute(
    'href',
    new RegExp('/docs$')
  );
  await expect(header.getByRole('link', { name: /GitHub/ })).toHaveAttribute(
    'href',
    'https://github.com/Andersseen/ForgeCMS'
  );
});

test('primary actions route to the guide and the first-class demo page', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('link', { name: 'Start building' })).toHaveAttribute(
    'href',
    new RegExp('/docs/angular-quickstart$')
  );
  await expect(page.getByRole('link', { name: 'What else you can try' })).toHaveAttribute(
    'href',
    new RegExp('/demo$')
  );
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.getByRole('link', { name: 'What else you can try' }).click();
  await expect(page).toHaveURL(new RegExp('/demo$'));
  await expect(
    page.getByRole('heading', { name: /Lumea is a clinic built from content/ })
  ).toBeVisible();
});

test('packages derive from the single release version', async ({ page }) => {
  await page.goto('/packages');

  const packages = page.locator('#packages');
  await expect(packages.getByText('@forge-cms/core', { exact: true })).toBeVisible();
  await expect(packages.getByText('@forge-cms/testing', { exact: true })).toBeVisible();
  await expect(packages.getByText('@forge-cms/s3', { exact: true })).toBeVisible();
  await expect(packages.getByText('@forge-cms/agent', { exact: true })).toBeVisible();
  await expect(packages.getByText(/Ten focused packages/)).toHaveCount(0);
  await expect(packages.getByText(/Twelve focused packages/)).toBeVisible();
  // All twelve packages are published at the stable version; Agent Kit stays explicitly experimental.
  await expect(packages.locator('volt-badge', { hasText: CURRENT_FORGE_VERSION })).toHaveCount(
    FORGE_CHANNELS.stablePublished ? 12 : 11
  );
  await expect(
    packages
      .locator('.forge-pkg-tile')
      .filter({ hasText: '@forge-cms/agent' })
      .locator('.forge-experimental-badge')
  ).toHaveText('Experimental');
  await expect(page.getByText('0.0.0')).toHaveCount(0);
});

test('the packages page groups what the current version gives you', async ({ page }) => {
  await page.goto('/packages');
  const capabilities = page.locator('#capabilities');
  for (const group of ['Content', 'Backend', 'Angular', 'Operations'])
    await expect(capabilities.getByRole('heading', { name: group, exact: true })).toBeVisible();
  await expect(capabilities.getByText('Reviewed, atomic migrations')).toBeVisible();
});

test('the switches change the code and the screenshot of the admin', async ({ page }) => {
  await page.goto('/');
  const live = page.getByRole('group', { name: 'The code and the admin it produces' });
  const code = live.locator('pre');
  const status = live.getByRole('status');
  await expect(live.getByRole('img')).toHaveCount(1);
  await expect(code).not.toContainText('drafts: true');
  await expect(live.getByRole('img', { name: /Publish button/ })).toHaveCount(0);

  await live.getByRole('switch', { name: 'Turn on drafts' }).click();
  await expect(code).toContainText('drafts: true');
  await expect(live.getByRole('img', { name: /Publish button/ })).toBeVisible();
  await expect(status).toContainText('Publish button');
  await expect(code).not.toContainText('duration');

  // The keyboard works too, and the two switches add up.
  await live.getByRole('switch', { name: 'Add a field' }).focus();
  await page.keyboard.press('Space');
  await expect(code).toContainText('duration: defineField.select({');
  await expect(live.getByRole('img', { name: /with a duration to choose/ })).toBeVisible();
  await expect(live.getByRole('img')).toHaveCount(1);

  // Both parts stay one button away, in the state of the code.
  await live.getByRole('button', { name: 'The list' }).click();
  await expect(live.getByRole('img', { name: /Publish button/ })).toBeVisible();

  await live.getByRole('switch', { name: 'Turn on drafts' }).click();
  await expect(code).not.toContainText('drafts: true');
  await expect(live.getByRole('img', { name: /name and price/ })).toBeVisible();
});

test('with reduced motion the switches change the page at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const live = page.locator('.forge-live');
  await live.getByRole('switch', { name: 'Turn on drafts' }).click();
  const added = live.locator('.forge-live-line.is-new');
  await expect(added).toHaveCount(1);
  expect(await added.evaluate((line) => getComputedStyle(line).animationName)).toBe('none');
  const shot = live.locator('img.is-shown').first();
  expect(
    await shot.evaluate((image) => parseFloat(getComputedStyle(image).transitionDuration))
  ).toBeLessThan(0.001);
});

for (const theme of ['light', 'dark'] as const) {
  test(`the screenshots follow the ${theme} theme, and only those are downloaded`, async ({
    page
  }) => {
    await page.addInitScript((mode) => localStorage.setItem('forgecms-theme', mode), theme);
    const wanted: string[] = [];
    page.on('request', (request) => {
      const { pathname } = new URL(request.url());
      if (/^\/product\/.*-(light|dark)\.webp$/.test(pathname)) wanted.push(pathname);
    });
    await page.goto('/');
    await page.locator('.forge-live').scrollIntoViewIfNeeded();
    await page.locator('#try').scrollIntoViewIfNeeded();
    await expect.poll(() => wanted.length).toBeGreaterThanOrEqual(5);
    expect(wanted.filter((path) => !path.endsWith(`-${theme}.webp`))).toEqual([]);
  });
}

test('the video waits to be asked, and the steps say the same in words', async ({ page }) => {
  const videos: string[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('.mp4')) videos.push(request.url());
  });
  await page.goto('/');
  const video = page.locator('#video video');
  await video.scrollIntoViewIfNeeded();
  await expect(video).toHaveAttribute('controls', '');
  expect(await video.evaluate((element: HTMLVideoElement) => element.paused)).toBe(true);
  expect(videos).toEqual([]);
  await expect(page.locator('#video ol li')).toHaveCount(4);
  const response = await page.request.get('/product/forge-in-20-seconds.mp4');
  expect(response.status()).toBe(200);
});

test('the demo is one step away, with its access in sight', async ({ page }) => {
  await page.goto('/');
  const section = page.locator('#try');
  await expect(section).toContainText('demo@lumea.clinic');
  await expect(section).toContainText('lumea-demo');
  await expect(section.getByRole('link', { name: 'Open the admin' })).toHaveAttribute(
    'href',
    'https://forge-cms-demo.pages.dev/login'
  );
});

test('the comparison also says when not to choose ForgeCMS', async ({ page }) => {
  await page.goto('/');
  const fit = page.locator('#fit');
  for (const name of ['ForgeCMS', 'Payload', 'Strapi'])
    await expect(fit.getByRole('columnheader', { name, exact: true })).toBeVisible();
  await expect(fit).toContainText('Do not choose ForgeCMS if you need Postgres');
});

test('the Agent Kit terminal shows the one-command init as a labelled candidate workflow', async ({
  page
}) => {
  await page.goto('/agent-kit');
  const agent = page.locator('#agent-kit');
  const terminal = agent.getByRole('figure');
  await expect(terminal).toContainText('pnpm exec forge-cms-agent init');
  await expect(terminal).toContainText('8 ForgeCMS skills installed');
  await expect(terminal).toContainText('forge_project_detect');
  await expect(terminal).toContainText('Illustrative');
  if (!FORGE_CHANNELS.agentPublished) await expect(terminal).toContainText('not on npm yet');
});

test('stable core is published; Agent Kit and Analytics remain experimental', async ({ page }) => {
  await page.goto('/');
  // The hero reports the stable release without labelling the core as experimental.
  const badge = page.locator('#product volt-badge').first();
  await expect(badge).toContainText('stable');
  await expect(badge).toContainText(CURRENT_FORGE_VERSION);
  await expect(page.locator('#start')).toContainText(
    `ForgeCMS ${CURRENT_FORGE_VERSION} is published`
  );
  for (const path of ['/agent-kit', '/analytics']) {
    await page.goto(path);
    await expect(page.locator('main .forge-experimental-badge').first()).toHaveText('Experimental');
  }
});

test('Agent Kit availability follows registry truth and links to its docs', async ({ page }) => {
  await page.goto('/agent-kit');

  const agent = page.locator('#agent-kit');
  await expect(agent.getByRole('link', { name: 'Read Agent Kit docs' })).toHaveAttribute(
    'href',
    new RegExp('/docs/agent-kit$')
  );
  await expect(agent).toContainText('read-only');
  await expect(agent).toContainText('No telemetry');
  if (FORGE_CHANNELS.agentPublished) {
    await expect(agent.getByLabel('Agent Kit install command')).toContainText('@forge-cms/agent');
  } else {
    await expect(agent.getByText('Coming with the 1.0 release candidate')).toBeVisible();
    // No working-looking install command for a package that is not on the registry.
    await expect(agent.getByLabel('Agent Kit install command')).toHaveCount(0);
    await expect(page.getByText(/pnpm add[^\n]*@forge-cms\/agent/)).toHaveCount(0);
  }
});

test('Analytics shows only metrics that exist and states the privacy contract', async ({
  page
}) => {
  await page.goto('/analytics');

  const analytics = page.locator('#analytics');
  await expect(analytics.getByRole('link', { name: 'Analytics docs' })).toHaveAttribute(
    'href',
    new RegExp('/docs/analytics$')
  );
  await expect(analytics.getByRole('img', { name: /pageviews per day, top pages/ })).toBeVisible();
  await expect(analytics).toContainText('sample numbers');
  await expect(analytics).toContainText('No persistent tracking cookie');
  await expect(analytics).toContainText('Referrer host only');
  await expect(analytics).not.toContainText(/unique visitors|sessions|funnel|heatmap/i);
});

test('the roadmap page shows the shipped baseline and canonical V2 statuses', async ({ page }) => {
  await page.goto('/roadmap');

  const roadmap = page.locator('#roadmap');
  await expect(roadmap).toContainText(`ForgeCMS ${CURRENT_FORGE_VERSION} is published`);
  await expect(
    roadmap.getByRole('list', { name: 'ForgeCMS 2.0 milestones' }).getByRole('listitem')
  ).toHaveCount(10);
  await expect(roadmap.locator('[data-status="Shipped"]')).toContainText('V2-01');
  await expect(roadmap.locator('[data-status="Available"]')).toHaveCount(4);
  await expect(roadmap.locator('[data-status="Available"]').last()).toContainText(
    'In ForgeCMS 1.11'
  );
  await expect(roadmap.locator('[data-status="Next"]')).toContainText('V2-06');
  await expect(roadmap.locator('[data-status="Planned"]')).toHaveCount(4);
  await expect(roadmap.getByRole('link', { name: 'Read the full roadmap' })).toHaveAttribute(
    'href',
    /\/docs\/roadmap$/
  );
});

test('reaches the pages that left the home page from the footer', async ({ page }) => {
  await page.goto('/');
  const footer = page.locator('footer');
  await expect(footer.getByRole('link', { name: 'Agent Kit' })).toHaveAttribute(
    'href',
    new RegExp('/agent-kit$')
  );
  await expect(footer.getByRole('link', { name: 'Analytics' })).toHaveAttribute(
    'href',
    new RegExp('/analytics$')
  );
});

test('the home page does not overflow at 390, 768, 1440 and 1920', async ({ page }) => {
  for (const width of [390, 768, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await expect(page.locator('#fit')).toBeAttached();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(1);
  }
});

test('mobile navigation remains usable and the page does not overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');

  await page.getByRole('button', { name: 'Toggle navigation' }).click();
  const mobile = page.getByRole('navigation', { name: 'Mobile' });
  await expect(mobile.getByRole('link', { name: 'Product' })).toBeVisible();
  await expect(mobile.getByRole('link', { name: 'Demo' })).toBeVisible();
  await expect(mobile.getByRole('link', { name: 'Docs' })).toBeVisible();
  await expect(mobile.getByRole('link', { name: /GitHub/ })).toBeVisible();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow).toBeLessThanOrEqual(1);
});

test('footer keeps the project destinations available', async ({ page }) => {
  await page.goto('/');

  const footer = page.locator('footer');
  await expect(footer.getByRole('link', { name: 'ForgeCMS' })).toBeVisible();
  await expect(footer.getByRole('link', { name: 'Demo' })).toHaveAttribute(
    'href',
    new RegExp('/demo$')
  );
  await expect(footer.getByRole('link', { name: 'Docs' })).toHaveAttribute(
    'href',
    new RegExp('/docs$')
  );
  await expect(footer.getByRole('link', { name: 'Roadmap' })).toHaveAttribute(
    'href',
    new RegExp('/roadmap$')
  );
  await expect(footer.getByRole('link', { name: 'npm' })).toHaveAttribute(
    'href',
    'https://www.npmjs.com/org/forge-cms'
  );
});

test('the first screen always ends with the fire on the fold, on every kind of screen', async ({
  page
}) => {
  for (const [width, height] of [
    [320, 568],
    [360, 640],
    [390, 844],
    [844, 390],
    [820, 1180],
    [1273, 686],
    [1282, 1288],
    [1920, 1080],
    [2560, 1440]
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await expect(page.locator('.forge-hero-ember-canvas')).toBeVisible();
    const layout = await page.evaluate(() => {
      const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
      return {
        fire: window.innerHeight - box('.forge-hero-ember').bottom,
        above: box('.forge-hero-intro').top - box('.forge-header').bottom,
        below: window.innerHeight - box('.forge-hero-actions').bottom
      };
    });
    const screen = `${width}x${height}`;
    expect(Math.abs(layout.fire), `fire on the fold at ${screen}`).toBeLessThanOrEqual(1);
    expect(layout.above, `copy clear of the header at ${screen}`).toBeGreaterThanOrEqual(12);
    expect(layout.below, `flames visible under the copy at ${screen}`).toBeGreaterThanOrEqual(50);
  }
});

test('copy command reports success and provides a fallback on clipboard denial', async ({
  page
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: (text: string) => {
          sessionStorage.setItem('copied-command', text);
          return Promise.resolve();
        }
      }
    });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Copy install command' }).click();
  await expect(page.locator('.forge-copy-status')).toHaveText('Copied');
  expect(await page.evaluate(() => sessionStorage.getItem('copied-command'))).toContain(
    '@forge-cms/runtime'
  );
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: () => Promise.reject(new Error('Denied')) }
    });
  });
  await page.getByRole('button', { name: 'Copy install command' }).click();
  await expect(page.locator('.forge-copy-status')).toHaveText('Select and copy the command');
  await expect(page.getByRole('group', { name: 'Install command' })).toBeVisible();
});

test('mobile menu closes on Escape and navigation, and restores focus on Escape', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const trigger = page.getByRole('button', { name: 'Toggle navigation' });
  await trigger.click();
  await page
    .getByRole('navigation', { name: 'Mobile' })
    .getByRole('link', { name: 'Demo', exact: true })
    .focus();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await trigger.click();
  await page
    .getByRole('navigation', { name: 'Mobile' })
    .getByRole('link', { name: 'Product', exact: true })
    .click();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
});

test('skip link reaches the single main landmark', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeAttached();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  await expect(page.getByRole('main')).toHaveCount(1);
});

for (const width of [390, 768, 1440, 1920]) {
  test(`every state of the code and the admin fits at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    for (const name of ['Turn on drafts', 'Add a field', 'Turn on drafts']) {
      await page.getByRole('switch', { name }).click();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth
        )
      ).toBeLessThanOrEqual(1);
    }
  });
}

test('the V2 roadmap exposes every milestone and a keyboard-reachable article link', async ({
  page
}) => {
  await page.goto('/roadmap');
  const roadmap = page.locator('#roadmap');
  const list = roadmap.getByRole('list', { name: 'ForgeCMS 2.0 milestones' });
  await expect(list.getByRole('listitem')).toHaveCount(10);
  const fullRoadmap = roadmap.getByRole('link', { name: 'Read the full roadmap' });
  await fullRoadmap.focus();
  await expect(fullRoadmap).toBeFocused();
  await fullRoadmap.press('Enter');
  await expect(page).toHaveURL(/\/docs\/roadmap$/);
});
