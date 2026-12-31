import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium, type FrameLocator, type Locator, type Page } from '@playwright/test';
import { liveModelLines } from '../../src/app/live-model.ts';
import * as project from './capture-project.ts';
import { OUTPUT, saveWebp } from './media.ts';

/**
 * The home page's 20-second video (spec 130): a field is added to the file, the form gets it, the editor
 * publishes and the public page changes. It is one real run of the capture project; the only cut is the
 * wait while the development server restarts.
 *
 *   pnpm --filter @forge-cms/www capture:video
 */
const FRAMES = '/tmp/forge-capture-frames';
const FPS = 30;
const before = { drafts: true, duration: false };
const after = { drafts: true, duration: true };

/** Screencast frames with the time each one stays on screen; nothing is added while paused. */
class Recorder {
  private readonly page: Page;
  private readonly frames: { file: string; at: number }[] = [];
  private paused = false;
  private skipped = 0;
  private pausedAt = 0;
  private count = 0;

  constructor(page: Page) {
    this.page = page;
  }

  async start(): Promise<void> {
    rmSync(FRAMES, { recursive: true, force: true });
    mkdirSync(FRAMES, { recursive: true });
    const session = await this.page.context().newCDPSession(this.page);
    session.on('Page.screencastFrame', ({ data, sessionId }) => {
      void session.send('Page.screencastFrameAck', { sessionId }).catch(() => undefined);
      if (this.paused) return;
      const file = `${FRAMES}/${String(this.count++).padStart(5, '0')}.jpg`;
      writeFileSync(file, Buffer.from(data, 'base64'));
      this.frames.push({ file, at: Date.now() - this.skipped });
    });
    await session.send('Page.startScreencast', { format: 'jpeg', quality: 95 });
  }

  pause(): void {
    this.paused = true;
    this.pausedAt = Date.now();
  }

  resume(): void {
    this.skipped += Date.now() - this.pausedAt;
    this.paused = false;
  }

  finish(): number {
    const end = Date.now() - this.skipped;
    const list = this.frames.map((frame, index) => {
      const seconds = ((this.frames[index + 1]?.at ?? end) - frame.at) / 1000;
      return `file '${frame.file}'\nduration ${seconds.toFixed(3)}`;
    });
    writeFileSync(`${FRAMES}/list.txt`, `${list.join('\n')}\nfile '${this.frames.at(-1)?.file}'\n`);
    return (end - (this.frames[0]?.at ?? end)) / 1000;
  }
}

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

async function show(page: Page, path: string): Promise<void> {
  await page.evaluate((target) => {
    (document.getElementById('app') as HTMLIFrameElement).src = target;
    (document.getElementById('url') as HTMLElement).textContent = `localhost:5173${target}`;
  }, path);
}

async function drawCode(page: Page): Promise<void> {
  await page.evaluate((lines) => {
    const code = document.getElementById('code') as HTMLElement;
    code.replaceChildren(
      ...lines.map((line) =>
        Object.assign(document.createElement('div'), { textContent: line.text })
      )
    );
  }, liveModelLines(before));
}

/** Types the lines the `duration` switch adds, where they go. */
async function typeField(page: Page): Promise<void> {
  const lines = liveModelLines(after);
  const at = lines.findIndex((line) => line.from === 'duration');
  const added = lines.filter((line) => line.from === 'duration').map((line) => line.text);
  await page.evaluate(
    async ({ start, texts }) => {
      const code = document.getElementById('code') as HTMLElement;
      const caret = Object.assign(document.createElement('span'), { className: 'caret' });
      const rest = code.children[start] ?? null;
      for (const text of texts) {
        const row = Object.assign(document.createElement('div'), { className: 'new' });
        const typed = document.createTextNode('');
        row.append(typed, caret);
        code.insertBefore(row, rest);
        const indent = text.length - text.trimStart().length;
        for (let end = indent; end <= text.length; end += 1) {
          typed.data = text.slice(0, end);
          await new Promise((resolve) => setTimeout(resolve, 28));
        }
      }
      caret.remove();
    },
    { start: at, texts: added }
  );
}

async function point(page: Page, target: Locator): Promise<void> {
  const box = await target.boundingBox();
  if (!box) throw new Error('Nothing to point at.');
  await page.evaluate(
    ([x, y]) => {
      const cursor = document.getElementById('cursor') as unknown as SVGElement;
      cursor.style.transform = `translate(${x}px, ${y}px)`;
    },
    [box.x + box.width / 2, box.y + box.height / 2] as const
  );
  await wait(650);
}

async function clickOn(page: Page, target: Locator): Promise<void> {
  await point(page, target);
  await target.click();
}

project.createProject(before);
const from = fileURLToPath(new URL('./project/stage.html', import.meta.url));
mkdirSync(`${project.PROJECT}/public`, { recursive: true });
copyFileSync(from, `${project.PROJECT}/public/stage.html`);
const stop = await project.startProject();
const browser = await chromium.launch();
try {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    colorScheme: 'light',
    reducedMotion: 'reduce',
    locale: 'en-GB'
  });
  const request = context.request;
  await project.send(request, '/api/bootstrap-admin', project.ADMIN);
  for (const service of [
    {
      name: 'Facial treatment',
      summary: 'Deep cleansing and hydration, with visible results the same day.',
      price: 65,
      _status: 'draft'
    },
    {
      name: 'Laser hair removal',
      summary: 'Six sessions, adapted to your skin type.',
      price: 90,
      _status: 'published'
    }
  ])
    await project.send(request, '/api/content/services', {
      ...service,
      bookable: true
    });
  const listed = await request.get(`${project.ORIGIN}/api/content/services?sort=name&status=all`);
  const { data } = (await listed.json()) as { data: { id: string; name: string }[] };
  const service = data.find((row) => row.name === 'Facial treatment');
  if (!service) throw new Error('The draft is not in the list.');
  const document = `/admin/collections/services/${service.id}`;

  const page = await context.newPage();
  // The development server compiles each screen the first time it is opened: not part of the story.
  for (const path of ['/', document]) {
    await page.goto(`${project.ORIGIN}${path}`);
    await page.waitForLoadState('networkidle');
  }
  await page.goto(`${project.ORIGIN}/stage.html`);
  const app: FrameLocator = page.frameLocator('#app');
  await drawCode(page);
  await show(page, '/');
  await app.getByText('Laser hair removal').waitFor();
  await wait(500);

  const recorder = new Recorder(page);
  await recorder.start();
  await wait(2200);

  // 1. The form, without the field.
  await show(page, document);
  await app.getByRole('dialog').waitFor();
  await wait(2000);

  // 2. The field, in the file. Saving it restarts the server; that wait is the cut.
  await typeField(page);
  await wait(500);
  recorder.pause();
  project.writeModel(after);
  // The development server restarts more than once for one change: wait until it has settled.
  await wait(6000);
  await project.waitForApi((schema) => schema.includes('duration'));
  await show(page, `${document}?reload`);
  await app.getByLabel('Duration').waitFor();
  await page.evaluate(() => {
    (globalThis.document.getElementById('url') as HTMLElement).textContent =
      'localhost:5173/admin/collections/services';
  });
  await wait(400);
  recorder.resume();
  await wait(1900);

  // 3. The editor fills it in, saves and publishes.
  const duration = app.getByLabel('Duration');
  await point(page, duration);
  await duration.selectOption('45 min');
  await wait(700);
  await clickOn(page, app.getByRole('button', { name: 'Save', exact: true }));
  await app.getByRole('dialog').waitFor({ state: 'detached' });
  await wait(500);
  const publish = app
    .getByRole('row', { name: 'Facial treatment' })
    .getByRole('button', { name: /^Publish/ });
  await clickOn(page, publish);
  await app.getByRole('row', { name: 'Facial treatment' }).getByText('Unpublish').waitFor();
  await wait(1400);

  // 4. The public page.
  await show(page, '/');
  await app.locator('.duration').waitFor();
  await point(page, app.locator('.duration'));
  await wait(3400);

  const seconds = recorder.finish();
  saveWebp(await page.screenshot(), 'forge-in-20-seconds.webp');
  const input = [
    '-loglevel',
    'error',
    '-y',
    '-f',
    'concat',
    '-safe',
    '0',
    '-i',
    `${FRAMES}/list.txt`
  ];
  execFileSync('ffmpeg', [
    ...input,
    ...['-vf', `fps=${FPS},format=yuv420p`, '-c:v', 'libx264', '-preset', 'veryslow', '-crf', '24'],
    ...['-movflags', '+faststart', `${OUTPUT}forge-in-20-seconds.mp4`]
  ]);
  console.log(`Recorded ${seconds.toFixed(1)} seconds.`);
} finally {
  await browser.close();
  await stop();
  project.removeProject();
  rmSync(FRAMES, { recursive: true, force: true });
}
