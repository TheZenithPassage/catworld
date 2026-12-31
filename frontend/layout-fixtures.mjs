import { strict as assert } from 'node:assert';
import { stat } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect } from '@playwright/test';

// The temporary compatibility launcher uses the current checkout's build and assets.
export const qaRoot =
  process.env.REVIEW_GALLERY_FROM_CWD === '1'
    ? pathToFileURL(process.cwd() + sep)
    : new URL('.', import.meta.url);
export const origin = 'https://catworld-layout.test';
export const build = fileURLToPath(new URL('./dist/catworld-frontend/browser', qaRoot));
const user = { accountId: 'layout-test', username: 'layout-operator', role: 'ADMIN' };

// Compare each visual line with its working column, including the last line after wrapping.
export async function checkActionRows(groups) {
  const issues = await groups.evaluateAll((elements) => {
    const errors = [];
    for (const group of elements) {
      if (!group.getClientRects().length) continue;
      const owner = group.matches('.create-page-actions--bottom') ? group.closest('form') : group;
      const area = owner.getBoundingClientRect();
      const style = getComputedStyle(owner);
      const left = area.left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft);
      const right =
        area.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight);
      const gap = parseFloat(getComputedStyle(group).columnGap) || 0;
      const rows = [];
      for (const button of group.querySelectorAll(':scope > button')) {
        const rect = button.getBoundingClientRect();
        if (!rect.width || !rect.height) continue;
        // The invisible touch target can extend beyond the button. Measure actual text.
        const nodes = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
        const range = document.createRange();
        while (nodes.nextNode()) {
          if (!nodes.currentNode.textContent.trim()) continue;
          range.selectNodeContents(nodes.currentNode);
          const label = range.getBoundingClientRect();
          if (
            label.left < rect.left - 1 ||
            label.right > rect.right + 1 ||
            label.top < rect.top - 1 ||
            label.bottom > rect.bottom + 1
          ) {
            errors.push({ group: group.className, width: innerWidth, clipped: button.innerText });
          }
        }
        const row = rows.find((line) => Math.abs(line[0].top - rect.top) <= 1);
        if (row) row.push(rect);
        else rows.push([rect]);
      }
      for (const row of rows) {
        row.sort((a, b) => a.left - b.left);
        const offsets = [row[0].left - left, right - row.at(-1).right];
        for (const [i, rect] of row.entries()) {
          if (i) offsets.push(rect.left - row[i - 1].right - gap, rect.bottom - row[0].bottom);
        }
        if (offsets.some((value) => Math.abs(value) > 1)) {
          errors.push({ group: group.className, width: innerWidth, offsets });
        }
      }
      if (!rows.length) errors.push({ group: group.className, width: innerWidth, missing: true });
    }
    return errors;
  });
  assert.deepEqual(
    issues,
    [],
    'Actions must fill each line with aligned edges, readable labels and the layout gap',
  );
}

export async function signIn(page) {
  await page.locator('input[autocomplete="username"]').fill(user.username);
  await page.locator('input[autocomplete="current-password"]').fill('fixture-password');
  await page.locator('form button[type="submit"]').click();
}

// Only date-dependent journeys should freeze time. Pointer interactions use the browser clock.
export async function useJuneCalendar(page) {
  await page.clock.setFixedTime(new Date('2026-06-15T15:00:00Z'));
}

export async function openAdminPage(page, path, unexpected) {
  await useJuneCalendar(page);
  await serveBuild(page.context(), unexpected, { practiceEnabled: false });
  await page.addInitScript(() =>
    localStorage.setItem('catworld.help.layout-operator.disabled', '1'),
  );
  await page.goto('/login?returnUrl=' + encodeURIComponent(path));
  await signIn(page);
}

async function checkCenteredText(label, reference) {
  await expect(label).toBeVisible();
  const centers = await label.evaluate((node) => {
    const text = document.createRange();
    text.selectNodeContents(node);
    return [...text.getClientRects()]
      .filter((line) => line.width)
      .map((line) => line.left + line.width / 2);
  });
  expect(centers.length).toBeGreaterThan(0);
  for (const center of centers) {
    expect(Math.abs(center - reference.x - reference.width / 2), String(label)).toBeLessThan(1);
  }
}

// Both the layout gate and Design QA exercise the same adjusted quote, always with a fake clipboard.
export async function checkAdjustedQuote(page, inspectManualCopy) {
  const unexpected = new Set();
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text) => {
          if (window.denyCopy) throw new DOMException('Denied by fixture', 'NotAllowedError');
          window.copiedQuote = text;
        },
      },
    });
  });
  await page.route('/api/stays/quote-preview', async (route) => {
    const request = route.request().postDataJSON();
    const adjustment = request.adjustmentAmount ?? '0';
    await route.fulfill({
      json: {
        version: 'sample',
        numberOfNights: 3,
        rateOptions: [{ effectiveFrom: '2026-01-01', nights: 3, nightlyRate: '53000' }],
        rateTie: false,
        selectedRateEffectiveFrom: '2026-01-01',
        nightlyAmount: '53000',
        accommodationAmount: '159000',
        transferRate: '5000',
        transferAmount: '0',
        transferRateUnavailable: false,
        litterMode: 'OMITTED',
        litterAmount: '0',
        litterEstimate: null,
        adjustmentAmount: adjustment,
        adjustmentReason: request.adjustmentReason ?? null,
        subtotal: '159000',
        total: (159000n + BigInt(adjustment)).toString(),
        rounding: {
          includesLitterEstimate: false,
          lower: { total: '155000', adjustmentAmount: '-4000' },
          upper: { total: '160000', adjustmentAmount: '1000' },
        },
      },
    });
  });
  await openAdminPage(page, '/stays/quote?startAt=2026-12-15&endAt=2026-12-18', unexpected);
  const copy = page.getByRole('button', { name: 'Copiar cotización', exact: true });
  await expect(copy).toBeEnabled();
  await page.getByRole('button', { name: 'Redondear', exact: true }).click();
  await page.getByRole('button', { name: /160\.000/ }).click();
  const total = page.locator('.quote-total-value strong');
  await expect(total).toContainText('160.000');
  const viewport = page.viewportSize();
  const status = page.locator('.quote-copy-status');
  const footer = page.locator('.quote-actions');
  const adjustments = page.locator('.quote-adjustment-actions');
  await expect(footer.getByRole('button')).toHaveCount(2);
  await expect(adjustments.locator('.context-question')).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const result = page.locator('.quote-total');
  const widths = [195, 320, 390, viewport.width];
  // Capture the explanation at every width before the first attempted copy replaces it.
  const distanceToFooter = new Map();
  for (const width of widths) {
    await page.setViewportSize({ ...viewport, width });
    const price = await result.boundingBox();
    await checkCenteredText(page.locator('.quote-copy-note > span:first-child'), price);
    distanceToFooter.set(width, (await footer.boundingBox()).y - price.y);
  }
  for (const width of widths) {
    await page.setViewportSize({ ...viewport, width });
    const resultGap = await result.evaluate((node) =>
      parseFloat(getComputedStyle(node.parentElement).rowGap),
    );
    await checkActionRows(page.locator('.quote-actions, .quote-adjustment-actions > div'));
    const price = await result.boundingBox();
    const question = await adjustments.locator('.context-question').boundingBox();
    const choices = await adjustments.locator('div').first().boundingBox();
    await checkCenteredText(adjustments.locator('.context-question span'), price);
    expect(question.y + question.height).toBeLessThanOrEqual(choices.y + 1);
    const remove = await page.locator('[data-quote-field="adjustment"]').boundingBox();
    expect(Math.abs(remove.x + remove.width - price.x - price.width)).toBeLessThan(1);
    const copyPosition = await copy.boundingBox();
    expect(Math.abs(copyPosition.y - (price.y + price.height) - resultGap)).toBeLessThan(1);
    expect(
      Math.abs((await footer.boundingBox()).y - price.y - distanceToFooter.get(width)),
    ).toBeLessThan(1);
    // Measure layout with room for feedback. The viewport edge is exercised separately below.
    await copy.evaluate((button) =>
      button.parentElement.scrollIntoView({
        block: 'center',
        inline: 'nearest',
        behavior: 'instant',
      }),
    );
    // Let navigation finish collapsing and verify the target is reachable before measuring it.
    await copy.click({ trial: true });
    const before = await copy.boundingBox();
    const bottom = await footer.boundingBox();
    const formRow = await page.locator('.quote-schedule').boundingBox();
    expect(Math.abs(bottom.x - formRow.x) + Math.abs(bottom.width - formRow.width)).toBeLessThan(1);
    for (const target of [choices, before]) {
      expect(Math.abs(target.x - price.x) + Math.abs(target.width - price.width)).toBeLessThan(1);
    }
    for (const denied of [true, false]) {
      await page.evaluate((deny) => (window.denyCopy = deny), denied);
      await copy.click();
      await expect(status).toHaveText(denied ? 'No se copió. Ver texto' : 'Cotización copiada.');
      expect(await copy.boundingBox()).toEqual(before);
      expect(await footer.boundingBox()).toEqual(bottom);
      const note = await status.boundingBox();
      expect(note.y).toBeGreaterThanOrEqual(before.y + before.height);
      expect(note.y + note.height).toBeLessThanOrEqual(bottom.y);
      await checkCenteredText(status, price);
    }
  }
  expect(await page.evaluate(() => window.copiedQuote)).toBe(
    [
      'Fecha de ingreso: 15/12/2026',
      'Fecha de salida: 18/12/2026',
      'Cantidad de gatos: 1',
      'Precio final: ' + (await total.innerText()).trim(),
    ].join('\n'),
  );

  await page.setViewportSize({ width: 320, height: 700 });
  const sidebar = page.locator('.sidebar');
  for (const denied of [false, true]) {
    await copy.evaluate((button) => {
      const navigation = document.querySelector('.sidebar')?.getBoundingClientRect();
      const navigationTop = navigation?.height ? navigation.top : innerHeight;
      window.scrollBy(0, button.getBoundingClientRect().bottom - navigationTop + 4);
    });
    await page.evaluate((deny) => (window.denyCopy = deny), denied);
    await copy.click();
    await expect(status).toHaveText(denied ? 'No se copió. Ver texto' : 'Cotización copiada.');
    await expect
      .poll(async () => {
        const noteBounds = await status.boundingBox();
        const visibleBottom = (await sidebar.boundingBox())?.y ?? page.viewportSize().height;
        return visibleBottom - noteBounds.y - noteBounds.height;
      })
      .toBeGreaterThan(0);
  }
  const manualCopy = page.getByRole('textbox', { name: 'Texto de la cotización' });
  await expect(manualCopy).toHaveCount(0);
  await page.getByRole('button', { name: 'No se copió. Ver texto' }).click();
  const hiddenTextHeight = await manualCopy.evaluate((node) => {
    const { dataset } = node.ownerDocument.documentElement;
    const previousSize = dataset.readingSize;
    dataset.readingSize = 'larger';
    try {
      return node.scrollHeight - node.clientHeight;
    } finally {
      if (previousSize === undefined) delete dataset.readingSize;
      else dataset.readingSize = previousSize;
    }
  });
  expect(hiddenTextHeight, 'Larger text must fit in the quote field').toBe(0);
  await expect(manualCopy).toBeFocused();
  const field = page.locator('mat-form-field').filter({ has: manualCopy });
  await expect(field).toBeInViewport({ ratio: 1 });
  const { y, height } = await field.boundingBox();
  expect(y + height).toBeLessThanOrEqual(
    (await sidebar.boundingBox())?.y ?? page.viewportSize().height,
  );
  const copiedQuote = await page.evaluate(() => window.copiedQuote);
  await expect(manualCopy).toHaveValue(copiedQuote);
  expect(await manualCopy.evaluate((node) => [node.selectionStart, node.selectionEnd])).toEqual([
    0,
    copiedQuote.length,
  ]);
  await inspectManualCopy?.();
  // Leave the fixture at the settled quote for callers that continue editing.
  await page.evaluate(() => (window.denyCopy = false));
  await copy.click();
  await expect(status).toHaveText('Cotización copiada.');
  await page.setViewportSize(viewport);
  expect([...unexpected]).toEqual([]);
}

// Keep focus in the edited field. Leaving it would commit the change before the next gesture.
export async function editRoundedQuote(page) {
  await page.getByRole('button', { name: 'Ingresar otro importe' }).click();
  const amount = page.locator('#quote-manual-total');
  await amount.fill('155000');
  const update = page.getByRole('button', { name: 'Actualizar cotización', exact: true });
  await expect(update).toBeVisible();
  await expect(amount).toBeFocused();
  return update;
}

export async function serveGuide(page) {
  const site = fileURLToPath(new URL('../public-site', qaRoot));
  await page.route('**/*', async (route) => {
    const { origin: host, pathname } = new URL(route.request().url());
    if (host !== origin) return route.abort();
    if (pathname === '/published/site.json' || pathname === '/published/memories.json') {
      return route.fulfill({ status: 204 });
    }
    const root = pathname.startsWith('/guide-preview/') ? build : site;
    const file = resolve(root, pathname === '/' ? 'index.html' : '.' + pathname);
    if (!file.startsWith(root + sep)) return route.abort();
    return route.fulfill({ path: file });
  });
}

export async function serveBuild(
  context,
  unexpectedApi,
  { practiceEnabled = true, stays = [] } = {},
) {
  let activeUser = null;
  await context.route('**/*', async (route) => {
    const request = route.request();
    const { origin: requestOrigin, pathname } = new URL(request.url());
    if (requestOrigin !== origin) return route.abort();

    const method = request.method();
    if (method === 'GET' && pathname === '/runtime-config.json') {
      return route.fulfill({ json: {} });
    }

    if (pathname.startsWith('/api/')) {
      switch (`${method} ${pathname}`) {
        case 'GET /api/auth/session':
          return route.fulfill({ json: { user: activeUser, csrfToken: 'layout-token' } });
        case 'POST /api/auth/session':
          activeUser = user;
          return route.fulfill({ json: { user: activeUser, csrfToken: 'layout-token' } });
        case 'DELETE /api/auth/session':
          activeUser = null;
          return route.fulfill({ status: 204 });
        case 'GET /api/practice/status':
          return route.fulfill({ json: { enabled: practiceEnabled } });
        case 'GET /api/stays':
          return route.fulfill({ json: stays });
        case 'GET /api/operations/preparation':
          return route.fulfill({ json: [] });
        case 'GET /api/stays/sample-stay':
          return route.fulfill({
            json: {
              id: 'sample-stay',
              stayId: 'sample-stay',
              catIds: ['sample-cat'],
              status: 'RESERVED',
              startAt: '2026-06-17T10:00:00',
              endAt: '2026-06-21T18:00:00',
              ownerName: 'Ana Ruiz',
              cats: [{ id: 'sample-cat', name: 'Luna' }],
              arrivalTransferRequired: false,
              departureTransferRequired: false,
              originalAgreedAmount: '180000',
              quotePricing: {
                startAt: '2026-06-17T10:00:00',
                endAt: '2026-06-20T18:00:00',
                numberOfNights: 3,
                nightlyAmount: '55000',
                accommodationAmount: '165000',
                arrivalTransferRequired: true,
                departureTransferRequired: false,
                transferWaived: false,
                transferAmount: '15000',
                litterMode: 'OMITTED',
                subtotal: '180000',
              },
              agreedAmount: '180000',
              totalPaid: '50000',
              remainingAmount: '130000',
              payments: [],
              pricePending: false,
            },
          });
        default:
          unexpectedApi.add(`${method} ${pathname}`);
          return route.fulfill({ status: 501, body: 'Missing layout fixture' });
      }
    }

    const file = request.isNavigationRequest()
      ? join(build, 'index.html')
      : resolve(build, '.' + decodeURIComponent(pathname));
    if (file.startsWith(build + sep) && (await stat(file).catch(() => null))?.isFile()) {
      return route.fulfill({ path: file });
    }
    return route.fulfill({ status: 404 });
  });
}
