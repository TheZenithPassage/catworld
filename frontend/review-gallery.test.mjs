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
  const original = {};
  mkdirSync(join(root, 'public/media'), { recursive: true });
  for (const [view, [width, height]] of Object.entries(sizes)) {
    const hash = String(width).padStart(64, '0');
    images[view] = hash;
    await page.setViewportSize({ width, height });
    await page.setContent('<p>Después</p>');
    await page.screenshot({ path: join(root, 'public/media', hash + '.png') });
    original[view] = hash.replace(/^0/, '1');
    await page.setContent('<p>Antes</p>');
    await page.screenshot({ path: join(root, 'public/media', original[view] + '.png') });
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
            versions: [version(id), version('c'), version('b', original), version('a', original)],
          },
          {
            key: 'two',
            product: 'CatWorld',
            versions: [
              version('x'),
              version('c'),
              version('b', original),
              version('w', { desktop: images.desktop }),
            ],
          },
          {
            key: 'phone-pair',
            product: 'CatWorld',
            versions: [version('p'), version('o', { ...images, phone: original.phone })],
          },
          {
            key: 'quiet-phone',
            product: 'CatWorld',
            versions: [
              { ...version('q'), equivalent: { phone: original.phone } },
              version('r', original),
            ],
          },
          {
            key: 'missing-pair',
            product: 'CatWorld',
            versions: [
              version('m', { phone: images.phone }),
              version('n', { desktop: images.desktop }),
            ],
          },
        ],
      }),
    );
  put('d');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem('gallery.viewed.one', 'a');
    document.addEventListener('gallery-selection', (event) => {
      window.selectedCapture = event.detail;
    });
  });
  await page.goto(url);
  const image = page.locator('#stage img:visible');
  const current = () => new URL(page.url()).hash;
  await image.evaluate((el) => el.decode());
  assert.match(current(), /version=d&ref=a&device=phone&side=after/);
  assert.equal(await page.evaluate(() => localStorage.getItem('gallery.viewed.two')), null);
  const click = (selector) => page.locator(selector).click();
  assert.ok((await image.boundingBox()).width >= 350);
  await page.locator('#viewport').evaluate((el) => {
    el.scrollTop = 90;
  });
  await click('[data-side=before]');
  assert.equal(await page.evaluate(() => window.selectedCapture.key), 'one');
  assert.equal(await page.evaluate(() => window.selectedCapture.historical), true);
  assert.equal(await page.evaluate(() => window.selectedCapture.head), 'a'.repeat(40));
  assert.equal(await page.locator('#viewport').evaluate((el) => el.scrollTop), 90);
  await click('[data-side=after]');
  assert.equal(await page.evaluate(() => window.selectedCapture.historical), false);
  assert.equal(await page.locator('#viewport').evaluate((el) => el.scrollTop), 90);
  await click('#fit');
  assert.equal(await page.locator('#viewport').evaluate((el) => el.scrollTop), 0);
  await click('#fit');
  await click('#library');
  assert.equal(await page.locator('#products').isVisible(), false);
  assert.match(await page.locator('#list button').last().innerText(), /Sin comparación/);
  await page.fill('#find', 'pregúnta d');
  assert.equal(await page.locator('#list button').count(), 1);
  await page.locator('#browse button[aria-label="Cerrar"]').click();
  await click('#history');
  assert.equal(await page.locator('#metadata').isVisible(), false);
  assert.doesNotMatch(await page.locator('#version').innerText(), /dddddddd/);
  await click('#technical summary');
  assert.match(await page.locator('#metadata').innerText(), /dddddddd/);
  await page.keyboard.press('Escape');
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
  assert.match(await page.locator('#comparisonNote').innerText(), /Sin cambios en móvil/);
  assert.equal(await page.locator('#sides').isVisible(), false);
  await click('#history');
  await page.locator('#version').selectOption('c');
  await page.locator('#reference').selectOption('b');
  await page.keyboard.press('Escape');
  await click('#next');
  assert.match(current(), /card=two&version=c&ref=b/);
  await click('#prev');
  assert.match(current(), /card=one&version=c&ref=b/);
  await page.goto(url + '#card=one&version=c&ref=b&device=phone&side=after&at=100');
  await page.reload();
  await image.evaluate((el) => el.decode());
  assert.ok(
    await page
      .locator('#viewport')
      .evaluate(
        (el) => el.scrollTop > 0 && Math.abs(el.scrollHeight - el.clientHeight - el.scrollTop) <= 1,
      ),
  );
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
  await page.setViewportSize({ width: 390, height: 720 });
  await click('#library');
  assert.match(await page.locator('#compareChanges').innerText(), /Comparar en móvil · 2/);
  await click('#compareChanges');
  assert.match(current(), /card=one&version=e&ref=a&device=phone&side=after/);
  assert.equal(await page.locator('#counter').innerText(), '1 de 2');
  await click('#next');
  assert.match(current(), /card=phone-pair&version=p&ref=o/);
  await click('#library');
  assert.equal(await page.locator('#list button').count(), 2);
  await page.locator('#list button').last().click();
  assert.equal(await page.locator('#counter').innerText(), '2 de 2');
  await click('[data-side=before]');
  await click('#prev');
  assert.match(current(), /card=one&version=e&ref=a&device=phone&side=before/);
  await click('#library');
  await click('#compareChanges');
  assert.equal(await page.locator('#counter').innerText(), '1 de 5');
  assert.match(current(), /card=one&version=e&ref=a&device=phone&side=before/);
  assert.deepEqual(errors, []);
});

test('capture noise never masks a sharp pixel or a broad color change', async (t) => {
  const { roundingOnly } = await import('./review-gallery.mjs');
  const browser = await chromium.launch({ channel: process.env.CATWORLD_LAYOUT_BROWSER });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 120, height: 100 } });
  const capture = async (value, size) => {
    await page.setContent(
      `<body style="margin:0;background:#fff"><div style="width:${size}px;height:${size}px;background:rgb(${value},255,255)"></div></body>`,
    );
    return (await page.screenshot()).toString('base64');
  };
  const white = await capture(255, 120);
  assert.equal(await page.evaluate(roundingOnly, [white, await capture(254, 1)]), true);
  assert.equal(await page.evaluate(roundingOnly, [white, await capture(252, 1)]), false);
  assert.equal(await page.evaluate(roundingOnly, [white, await capture(254, 100)]), false);
});

test('only approved synthetic checkpoints have a gallery destination', async () => {
  const { gallerySteps } = await import('./review-gallery.mjs');
  for (const step of [
    'sign-in',
    'calendar',
    'filtered-calendar',
    'filtered-day',
    'day-retry',
    'quote-copy',
    'quote-copy-recovery',
    'quote-edit',
    'stay-results',
    'stay-dialog',
    'stay-create-unconfirmed',
    'stay-memory',
    'outstanding-balance',
    'intake-inbox',
    'intake-review',
    'demo-entry',
    'invitation',
    'practice-phone',
    'family-request',
    'guide',
    'guide-editor-return',
    'empty',
    'deposit',
  ]) {
    assert.ok(gallerySteps[step]?.title, step);
  }
  assert.equal(gallerySteps['unknown'], undefined);
});

test('only an unexpired Access token for this application and owner can manage previews', async () => {
  const { ownerAccess } = await import('./preview-access.mjs');
  const { generateKeyPair, SignJWT } = await import('jose');
  const settings = {
    issuer: 'https://example.cloudflareaccess.com',
    audience: 'a'.repeat(64),
    owner: 'owner@example.test',
  };
  const pair = await generateKeyPair('RS256');
  const authorize = ownerAccess(settings, pair.publicKey);
  const sign = (override = {}, key = pair.privateKey) =>
    new SignJWT({
      type: 'app',
      email: settings.owner,
      iss: settings.issuer,
      aud: [settings.audience],
      exp: Math.floor(Date.now() / 1000) + 60,
      ...override,
    })
      .setProtectedHeader({ alg: 'RS256' })
      .sign(key);
  assert.equal(await authorize(await sign()), true);
  assert.equal(await authorize(await sign({ email: 'other@example.test' })), false);
  assert.equal(await authorize(await sign({ type: 'service' })), false);
  for (const claims of [{ exp: 10 }, { exp: undefined }, { aud: 'wrong' }, { iss: 'wrong' }]) {
    await assert.rejects(authorize(await sign(claims)));
  }
  await assert.rejects(authorize(await sign({}, (await generateKeyPair('RS256')).privateKey)));
});

test('the mobile update dialog checks status on open, starts on tap and retains the latest result', async (t) => {
  const browser = await chromium.launch({ channel: process.env.CATWORLD_LAYOUT_BROWSER });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(5000);
  let jobs = 0;
  let hasEmptyStay = true;
  const checked = 'a'.repeat(40);
  const head = 'b'.repeat(40);
  let candidate = checked;
  let state = { phase: 'ready', target: checked };
  const admin = 'https://admin.example.test';
  const web = 'https://web.example.test';
  const form = 'https://form.example.test/invitation';
  await page.context().route('**/*', (route) => {
    const { origin, pathname: path } = new URL(route.request().url());

    if (origin === admin && ['/stays/quote', '/payments'].includes(path)) {
      assert.equal(route.request().method(), 'GET');
      return route.fulfill({
        contentType: 'text/html',
        body: path === '/payments' ? '<h1>Pagos</h1>' : '<h1>Cotizar</h1>',
      });
    }
    assert.equal(origin, 'https://gallery.example.test');
    if (path === '/')
      return route.fulfill({
        contentType: 'text/html; charset=utf-8',
        body: `
          <link rel="stylesheet" href="/gallery.css">
          <style>
            #privateViews { width: min(350px, 90vw); padding: 18px; }
            #privateViews a { display: block; padding: 12px; border: 1px solid var(--line); }
            #privateViews #testStay { background: var(--accent); color: var(--on); }
          </style>
          <link rel="stylesheet" href="/update.css">
          <button id="openViews" onclick="document.querySelector('dialog').showModal()">Abrir CatWorld</button>
          <dialog id="privateViews">
            <form method="dialog"><button>Cerrar</button></form>
            <p id="viewsIntro">Estas vistas se abren en otra pestaña.</p>
            <a id="testStay" href="${admin}/stays/new?example=stay" target="_blank">Crear estadía para Frida</a>
            ${hasEmptyStay ? `<a href="${admin}/stays/new" target="_blank">Crear estadía desde cero</a>` : ''}
            <a href="${admin}/" target="_blank">Administración</a>
            <a id="testForm" href="${form}" target="_blank">Ficha para la familia</a>
            <p id="formExpired" hidden>La ficha venció.</p>
            <a href="${web}/" target="_blank">Web pública</a>
            <p class="checked">Estado anterior</p>
          </dialog>
          <script src="/update.js"></script>`,
      });
    if (path === '/gallery.css' || path === '/update.css')
      return route.fulfill({
        contentType: 'text/css; charset=utf-8',
        path: '../scripts/review-gallery' + path,
      });
    if (path === '/update.js')
      return route.fulfill({
        contentType: 'text/javascript; charset=utf-8',
        path: '../scripts/review-gallery/update.js',
      });
    assert.equal(path, '/preview-update');
    if (route.request().method() === 'POST') {
      assert.equal(route.request().headers()['x-catworld-action'], 'update');
      jobs++;
      state = { phase: 'building', service: 'frontend', target: candidate };
    }
    return route.fulfill({ json: state });
  });
  await page.goto('https://gallery.example.test/');
  await page.locator('#openViews').click();
  const status = page.getByRole('status');
  const start = page.getByRole('button', { name: 'Actualizar CatWorld' });
  await page.waitForFunction(
    () => document.querySelector('.preview-update').dataset.phase === 'ready',
  );
  assert.doesNotMatch(await page.locator('#privateViews').innerText(), /aaaaaaaa/);
  const select = (detail) =>
    page.evaluate((detail) => {
      document.dispatchEvent(new CustomEvent('gallery-selection', { detail }));
      return document.querySelector('#privateViews').innerText;
    }, detail);
  assert.match(
    await select({ head, key: 'catworld-quote-copy', path: 'https://outside.example.test' }),
    /versión comprobada puede verse distinta/,
  );
  const primary = page.locator('#privateViews a[data-preview-destination]');
  const frida = page.locator('#testStay');
  assert.equal(await primary.innerText(), 'Cotizar');
  assert.equal(await primary.getAttribute('href'), admin + '/stays/quote');
  assert.equal(
    await page.locator('#privateViews a').first().getAttribute('href'),
    admin + '/stays/quote',
  );
  assert.ok((await primary.boundingBox()).y < (await start.boundingBox()).y);
  assert.notEqual(
    await primary.evaluate((link) => getComputedStyle(link).backgroundColor),
    await frida.evaluate((link) => getComputedStyle(link).backgroundColor),
  );
  const popupPromise = page.waitForEvent('popup');
  await primary.click();
  const popup = await popupPromise;
  await popup.getByRole('heading', { name: 'Cotizar' }).waitFor();
  assert.equal(popup.url(), admin + '/stays/quote');
  await popup.close();
  assert.equal(jobs, 0);

  assert.match(
    await select({ head, key: 'catworld-payment-balance-rejection' }),
    /versión comprobada puede verse distinta/,
  );
  assert.equal(await primary.innerText(), 'Pagos');
  assert.equal(await primary.getAttribute('href'), admin + '/payments');
  const paymentPopupPromise = page.waitForEvent('popup');
  await primary.click();
  const paymentPopup = await paymentPopupPromise;
  await paymentPopup.getByRole('heading', { name: 'Pagos' }).waitFor();
  assert.equal(paymentPopup.url(), admin + '/payments');
  await paymentPopup.close();
  assert.equal(jobs, 0);

  for (const [key, name, url] of [
    ['catworld-quote-copy-recovery', 'Cotizar', admin + '/stays/quote'],
    ['catworld-quote-edit', 'Cotizar', admin + '/stays/quote'],
    ['catworld-filtered-day', 'Calendario', admin + '/calendar'],
    ['catworld-stay-dialog', 'Estadías', admin + '/stays'],
    ['catworld-stay-memory', 'Estadías finalizadas', admin + '/stays?statusFilter=CHECKED_OUT'],
    ['catworld-outstanding-balance', 'Pagos', admin + '/payments'],
    ['catworld-intake-review', 'Fichas recibidas', admin + '/cat-intake'],
    ['catworld-guide-editor-return', 'Editor de la web pública', admin + '/web-publica'],
    ['catworld-guide', 'Web pública', web + '/'],
    ['catworld-stay-empty', 'Crear estadía desde cero', admin + '/stays/new'],
    ['catworld-stay-create-unconfirmed', 'Crear estadía desde cero', admin + '/stays/new'],
    ['catworld-stay-empty', 'Crear estadía desde cero', admin + '/stays/new'],
    ['catworld-stay-deposit', 'Crear estadía para Frida', admin + '/stays/new?example=stay'],
    ['catworld-family-request', 'Ficha para la familia', form],
  ]) {
    await select({ head, key });
    assert.equal(await primary.innerText(), name);
    assert.equal(await primary.getAttribute('href'), url);
    assert.equal(await page.getByRole('link', { name, exact: true }).count(), 1);
    assert.equal(
      await page
        .locator('#privateViews a')
        .evaluateAll((links, url) => links.filter((link) => link.href === url).length, url),
      1,
    );
    assert.equal(jobs, 0);
  }
  assert.deepEqual(
    await page
      .locator('#privateViews a')
      .evaluateAll((links) => links.map((link) => link.textContent)),
    [
      'Ficha para la familia',
      'Crear estadía para Frida',
      'Crear estadía desde cero',
      'Administración',
      'Web pública',
    ],
  );
  await page.evaluate(() => {
    document.querySelector('#testForm').hidden = true;
    document.querySelector('#formExpired').hidden = false;
  });
  assert.equal(await primary.isVisible(), false);
  assert.equal(await page.getByText('La ficha venció.').isVisible(), true);
  for (const key of ['catworld-practice-phone', '__proto__', 'https://outside.example.test']) {
    await select({ head, key });
    assert.equal(await primary.count(), 0);
    assert.equal(await page.getByRole('link').count(), 4);
  }
  await page.keyboard.press('Escape');
  state.outside = [head];
  // The candidate advances independently of the locally stored status.
  candidate = head;
  await page.locator('#openViews').click();
  const outside = 'La última comprobación no incluía la versión de esta captura.';
  await page.getByText(outside, { exact: false }).waitFor();
  assert.match(await status.innerText(), /Se detectaron cambios/);
  await page.getByText('Datos técnicos').click();
  await page.getByText('Última versión comprobada · aaaaaaaa').waitFor();
  await page.getByText('Busca la última versión e instala solo los cambios pendientes.').waitFor();
  assert.match(await select({ head, historical: true }), /captura anterior/);
  assert.match(await select({ head, dirty: true }), /cambios locales/);
  assert.match(await select({ head: checked }), /coincide con la versión comprobada/);
  await page.keyboard.press('Escape');
  state.phase = 'current';
  await page.locator('#openViews').click();
  await status.filter({ hasText: /Estaba al día/ }).waitFor();
  assert.match(await select({ head: checked }), /coincide con la versión comprobada/);
  assert.ok((await select({ head })).includes(outside));
  assert.equal(jobs, 0);
  await start.click();
  await status.filter({ hasText: /Preparando/ }).waitFor();
  assert.equal(await start.isDisabled(), true);
  // An unchanged service can still be serving an earlier revision.
  await select({ head, key: 'catworld-guide' });
  state = {
    ...state,
    phase: 'done',
    active: {
      frontend: { revision: head, ok: true },
      site: { revision: checked, ok: true },
    },
  };

  await status.filter({ hasText: /Actualización lista/ }).waitFor();
  assert.match(
    await page.locator('#privateViews').innerText(),
    /coincide con la versión comprobada/,
  );
  assert.doesNotMatch(await select({}), /captura|versión comprobada puede verse distinta/);
  assert.equal(await primary.count(), 0);
  await page.getByText('Datos técnicos').click();
  await page.getByText('Última versión comprobada · bbbbbbbb').waitFor();
  await page.getByText('Administración y ficha · bbbbbbbb · disponible').waitFor();
  await page.getByText('Web pública · aaaaaaaa · disponible').waitFor();
  assert.equal(jobs, 1);
  assert.equal(await start.isEnabled(), true);

  hasEmptyStay = false;
  await page.reload();
  await page.locator('#openViews').click();
  await select({ head, key: 'catworld-stay-create-unconfirmed' });
  assert.equal(await primary.innerText(), 'Crear estadía');
  assert.equal(await primary.getAttribute('href'), admin + '/stays/new');
  assert.equal(await frida.getAttribute('href'), admin + '/stays/new?example=stay');
  assert.equal(jobs, 1);
});
