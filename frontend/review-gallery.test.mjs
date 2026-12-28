import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { chromium } from '@playwright/test';
import { serve } from '../scripts/review-gallery/serve.mjs';
import { sizes } from '../scripts/review-gallery/publisher.mjs';

test('loopback viewer keeps questions, evidence and framing independent', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'gallery-ui-'));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  const server = serve(root, 0);
  await once(server, 'listening');
  t.after(() => server.close());
  const url = 'http://127.0.0.1:' + server.address().port;
  for (const path of [
    '/intake.sqlite',
    '/catworld.enabled',
    '/media/index.json',
    '/serve.mjs',
    '/index.next',
  ]) {
    assert.equal((await fetch(url + path)).status, 404);
  }
  assert.equal((await fetch(url, { method: 'POST' })).status, 405);
  const browser = await chromium.launch({ channel: process.env.CATWORLD_LAYOUT_BROWSER });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const images = {};
  mkdirSync(join(root, 'public/media'), { recursive: true });
  for (const [view, [width, height]] of Object.entries(sizes)) {
    const hash = String(width).padStart(64, '0');
    images[view] = hash;
    await page.setViewportSize({ width, height });
    await page.screenshot({ path: join(root, 'public/media', hash + '.png') });
  }
  const version = (id, asset = images) => ({
    id,
    scenario: 'test',
    context: 'Estadía',
    title: 'Pregunta ' + id,
    caption: 'Mirá la fecha de la seña.',
    captured: new Date().toISOString(),
    published: new Date().toISOString(),
    images: asset,
    source: { head: id.repeat(40), build: id.repeat(64) },
  });
  const put = (id) =>
    writeFileSync(
      join(root, 'public/index.json'),
      JSON.stringify({
        format: 1,
        cards: [
          {
            key: 'one',
            product: 'CatWorld',
            versions: [version(id), version('c'), version('b'), version('a')],
          },
          {
            key: 'two',
            product: 'CatWorld',
            versions: [
              version('x'),
              version('c'),
              version('b'),
              version('w', { desktop: images.desktop }),
            ],
          },
        ],
      }),
    );
  put('d');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('gallery.viewed.one', 'a'));
  await page.goto(url);
  const image = page.locator('#stage img');
  const current = () => new URL(page.url()).hash;
  await image.evaluate((el) => el.decode());
  assert.match(current(), /version=d&ref=a&device=phone&side=after/);
  assert.equal(await page.evaluate(() => localStorage.getItem('gallery.viewed.two')), null);
  const click = (selector) => page.locator(selector).click();
  await click('[data-device=laptop]');
  await click('[data-side=before]');
  await click('[data-device=desktop]');
  assert.match(current(), /ref=a&device=desktop&side=before/);
  await click('[data-device=phone]');
  await click('#more');
  await click('#more');
  await page.locator('#stage').press('ArrowDown');
  const zoomed = await image.boundingBox();
  await click('[data-side=after]');
  assert.deepEqual(await image.boundingBox(), zoomed);
  await click('[data-device=desktop]');
  await click('[data-device=phone]');
  assert.deepEqual(await image.boundingBox(), zoomed);
  await click('[data-side=before]');
  const pin = page.url();
  await click('#next');
  await page.getByText('Falta la captura', { exact: false }).waitFor();
  assert.match(current(), /card=two.*device=phone&side=before/);
  await click('[data-device=desktop]');
  await image.evaluate((el) => el.decode());
  await page.goto(pin);
  await page.reload();
  await image.evaluate((el) => el.decode());
  assert.equal(page.url(), pin);
  put('e');
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.locator('#news').waitFor();
  assert.equal(page.url(), pin);
  await click('#news');
  assert.match(current(), /version=e/);
  await click('#history');
  await page.locator('#reference').selectOption('c');
  await page.keyboard.press('Escape');
  assert.match(current(), /ref=c/);
  await click('#history');
  await page.locator('#version').selectOption('c');
  await page.locator('#reference').selectOption('b');
  await page.keyboard.press('Escape');
  await click('#next');
  assert.match(current(), /card=two&version=c&ref=b/);
  await click('#prev');
  assert.match(current(), /card=one&version=c&ref=b/);
  for (const [width, height] of [
    [320, 640],
    [390, 844],
    [844, 390],
    [1366, 768],
  ]) {
    await page.setViewportSize({ width, height });
    assert.ok(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          document.querySelector('#caption').getBoundingClientRect().bottom < innerHeight &&
          document.querySelector('#stage').getBoundingClientRect().top < innerHeight,
      ),
    );
  }
  await click('[data-side=both]');
  assert.equal(await image.count(), 2);
  assert.deepEqual(errors, []);
});
