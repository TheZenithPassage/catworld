import { readFile, writeFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';
import {
  checkActionRows,
  checkAdjustedQuote,
  editRoundedQuote,
  openAdminPage,
  origin,
  qaRoot,
  serveBuild,
  serveGuide,
  signIn,
  useJuneCalendar,
} from './layout-fixtures.mjs';
import { startGallery, gallerySteps } from './review-gallery.mjs';

const publications = new WeakMap();

test('Keep the previous account action visible when tabbing backwards', async ({ page }) => {
  const unexpected = new Set();
  await page.setViewportSize({ width: 1600, height: 600 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/api/users', (route) =>
    route.fulfill({
      json: Array.from({ length: 16 }, (_, i) => ({
        id: `sample-${i}`,
        username: `sample-${i}`,
        role: 'STAFF',
        enabled: true,
      })),
    }),
  );
  await openAdminPage(page, '/accounts', unexpected);
  const rows = page.locator('[cwRecordList] tbody tr');
  await expect(rows).toHaveCount(16);
  const hit = (element) => {
    const rect = element.getBoundingClientRect();
    const atCenter = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
    return !!atCenter && (atCenter === element || element.contains(atCenter));
  };
  const obscured = rows.nth(3).locator('button').last();
  await obscured.evaluate((element) => scrollBy(0, element.getBoundingClientRect().top - 34));
  expect(await obscured.evaluate(hit)).toBe(false);
  await obscured.evaluate((element) => element.focus({ preventScroll: true }));
  await expect(obscured).toBeFocused();
  expect(await obscured.evaluate(hit)).toBe(true);
  for (let i = 2; i < 8; i++) {
    const next = rows.nth(i).locator('select');
    await next.evaluate((element) => {
      element.focus({ preventScroll: true });
      scrollBy(0, element.getBoundingClientRect().top - 105);
    });
    await page.evaluate(() => new Promise(requestAnimationFrame));
    await expect(next).toBeFocused();
    expect(await next.evaluate(hit)).toBe(true);
    await page.keyboard.press('Shift+Tab');
    const previous = rows
      .nth(i - 1)
      .locator('button')
      .last();
    await expect(previous).toBeFocused();
    expect(
      await previous.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        return (
          rect.top >= document.querySelector('[cwRecordList] thead').getBoundingClientRect().bottom
        );
      }),
    ).toBe(true);
    expect(await previous.evaluate(hit)).toBe(true);
  }
  await rows.nth(6).locator('button').last().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect([...unexpected]).toEqual([]);
});

async function publication(page, step) {
  if (!Object.hasOwn(gallerySteps, step)) return;
  if (!publications.has(page)) publications.set(page, await startGallery(page, step));
  return publications.get(page);
}

test.afterEach(async ({ page }, info) => {
  if (info.status === 'passed' && info.expectedStatus === 'passed')
    publications.get(page)?.finish();
});

async function inspect(page, name, verifyCapture) {
  await test.step(name, async () => {
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await checkActionRows(page.locator('.create-page-actions--bottom, .cw-action-row'));
    const screenshot = test.info().outputPath(name + '.png');
    const gallery = await publication(page, name);
    await verifyCapture?.();
    const bytes =
      (await gallery?.screenshot(name, screenshot)) ??
      (await page.screenshot({ path: screenshot, animations: 'disabled', scale: 'css' }));
    await verifyCapture?.();
    await test.info().attach(name, { path: screenshot });
    const { violations, incomplete } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    const report = test.info().outputPath(name + '.axe.json');
    await writeFile(report, JSON.stringify({ violations, incomplete }, null, 2));
    await test.info().attach(name + '-axe', { path: report });
    if (incomplete.length) {
      test.info().annotations.push({
        type: 'axe-incomplete',
        description: `${name}: ${incomplete.map(({ id }) => id).join(', ')}`,
      });
    }
    await gallery?.capture(name, bytes);
    // The scan supplies evidence for review. A failed scan or a broken journey fails the run.
    for (const { id, nodes } of violations) {
      const description = `${name}: ${id} on ${nodes.map((node) => node.target).join(', ')}`;
      test.info().annotations.push({ type: 'axe', description });
      console.warn('Review required:', description);
    }
  });
}

async function openWhileLogoLoads(page, url, field) {
  const logo = Promise.withResolvers();
  await page.route(
    '**/catworld-logo.png*',
    async (route) => {
      await logo.promise;
      await route.fallback();
    },
    { times: 1 },
  );
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await field.focus();
  // WebKit can defer fonts.ready until the image held by this check finishes loading.
  await page.evaluate(async () => {
    await new Promise(requestAnimationFrame);
    const loading = [...document.fonts].filter((face) => face.status === 'loading');
    await Promise.all(loading.map((face) => face.loaded));
  });
  const before = await field.boundingBox();
  logo.resolve();
  await page.getByRole('img', { name: /CatWorld/i }).evaluate((image) => image.decode());
  await expect(field).toBeFocused();
  expect((await field.boundingBox()).y).toBeCloseTo(before.y, 0);
}

test('Sign in, navigate and start a reservation @gallery', async ({ context, page }) => {
  const unexpected = new Set();
  await useJuneCalendar(page);
  await serveBuild(context, unexpected, {
    practiceEnabled: false,
    stays: [
      {
        stayId: 'earlier',
        status: 'CHECKED_OUT',
        cancelledAt: null,
        startAt: '2026-06-11T10:00:00',
        endAt: '2026-06-14T18:00:00',
        ownerId: 'ana',
        ownerName: 'Ana Ruiz',
        cats: [{ catId: 'luna-cat', name: 'Luna' }],
      },
    ],
  });
  await page.goto('/login');
  await page.locator('input[autocomplete="username"]').waitFor();
  await inspect(page, 'sign-in');
  await signIn(page);
  await page.getByRole('button', { name: 'Explorar por mi cuenta' }).click();
  await page.locator('.fc-daygrid-day').first().waitFor();
  const departureDay = page.locator('.fc-daygrid-day[data-date="2026-06-14"]');
  const departure = departureDay.locator('.fc-event');
  await expect(departure).toContainText('Luna');
  await inspect(page, 'calendar');
  const filters = page.getByRole('button', { name: 'Filtros', exact: true });
  const completed = page.locator('mat-checkbox.status-filter').filter({ hasText: 'Finalizada' });
  await filters.click();
  await completed.click();
  await filters.click();
  await expect(departure).toHaveCount(0);
  const summary = page.locator('#calendar-applied-filters');
  await expect(summary).toContainText('Finalizada');
  await inspect(page, 'filtered-calendar');
  const dayNumber = departureDay.locator('.fc-daygrid-day-number');
  await dayNumber.click();
  const day = page.getByRole('dialog');
  await expect(day.locator('app-ui-state')).toContainText(/filtros/i);
  await expect(day.locator('.daily-summary-total')).toHaveCount(0);
  await expect(day).not.toContainText('Luna');
  await inspect(page, 'filtered-day');
  await day.locator('.daily-summary-close').click();
  await expect(day).toHaveCount(0);
  await expect(summary).toContainText('Finalizada');
  await filters.click();
  await completed.click();
  await filters.click();
  await expect(departure).toContainText('Luna');
  await expect(summary).toBeEmpty();
  await dayNumber.click();
  await expect(day.getByRole('button', { name: 'Luna · Ana Ruiz' })).toBeVisible();
  await expect(day).not.toContainText(/filtros/i);
  await day.locator('.daily-summary-close').click();
  await expect(day).toHaveCount(0);
  await page.locator('.collapse-button').click();
  await page.locator('aside.compact').waitFor();
  await page.locator('main a[href^="/stays/new"]').click();
  await page.locator('.stay-form').waitFor();
  await inspect(page, 'booking');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.sidebar .app-brand').waitFor({ state: 'detached' });
  await inspect(page, 'booking-phone');
  await page.getByRole('link', { name: 'Calendario', exact: true }).click();
  await expect(page).toHaveURL(/\/calendar(?:\?|$)/);
  await page.locator('.fc-daygrid-day').first().waitFor();
  expect([...unexpected]).toEqual([]);
});

async function returnToTab(page) {
  await page.evaluate(() => {
    for (const value of ['hidden', 'visible']) {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value });
      document.dispatchEvent(new Event('visibilitychange'));
    }
    delete document.visibilityState;
  });
}

test('Recheck an open calendar day after a failed refresh on the phone @gallery', async ({
  context,
  page,
}) => {
  const unexpected = new Set();
  await useJuneCalendar(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await serveBuild(context, unexpected, { practiceEnabled: false, stays: [] });
  await page.goto('/login');
  await signIn(page);
  await page.waitForURL(/\/calendar(?:\?|$)/);
  await page.goto('/calendar?month=2026-06&day=2026-06-18&view=daily-counts&statuses=1010');
  const day = page.getByRole('dialog');
  const empty = day.getByText('No hay estadías para mostrar este día.');
  await expect(empty).toBeVisible();
  const original = page.url();
  const calls = [];
  const refreshes = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname === '/api/stays' || url.pathname === '/api/operations/preparation') {
      refreshes.push(request.headers()['x-catworld-background'] === 'true');
    }
  });
  let dayChecks = 0;
  const stay = {
    stayId: 'new',
    status: 'RESERVED',
    cancelledAt: null,
    startAt: '2026-06-18T10:00:00',
    endAt: '2026-06-20T10:00:00',
    ownerId: 'ana',
    ownerName: 'Ana Ruiz',
    cats: [{ catId: 'luna-cat', name: 'Luna' }],
  };
  await page.route(
    (url) => url.origin === origin && url.pathname === '/api/stays',
    (route) => {
      calls.push(route.request().url());
      if (calls.length === 1) return route.fulfill({ status: 503, body: '' });
      return route.fulfill({ json: [stay] });
    },
  );
  await page.route('/api/operations/preparation?date=2026-06-18', (route) => {
    if (++dayChecks === 1) return route.fulfill({ status: 503, body: '' });
    return route.fulfill({
      json: [
        {
          id: stay.stayId,
          startAt: stay.startAt,
          endAt: stay.endAt,
          owner: { id: stay.ownerId, fullName: stay.ownerName },
          cats: [
            {
              id: 'luna-cat',
              name: 'Luna',
              vaccineWarnings: [],
              pendingReviews: [{ id: 'review-luna', submittedAt: '2026-06-15T10:30:00' }],
            },
          ],
          canInvite: true,
        },
      ],
    });
  });
  await returnToTab(page);
  const retry = day.getByRole('button', { name: 'Reintentar calendario' });
  await expect(retry).toBeInViewport({ ratio: 0.98 });
  await expect(empty).toHaveCount(0);
  await expect(day.getByRole('button', { name: /Reintentar/ })).toHaveCount(1);
  expect(refreshes).toEqual([true, true, true]);
  await inspect(page, 'day-retry');
  await retry.press('Enter');
  await expect(day.getByRole('button', { name: /Luna · Ana Ruiz/ })).toBeVisible();
  await expect(day.getByRole('link', { name: /Luna · Ana Ruiz/ })).toBeVisible();
  expect(dayChecks).toBe(2);
  await expect(retry).toHaveCount(0);
  expect(calls).toHaveLength(2);
  expect(calls[1]).toBe(calls[0]);
  expect(refreshes).toEqual([true, true, true, false, false, false]);
  expect(page.url()).toBe(original);
  expect([...unexpected]).toEqual([]);
});

test('Choose a family and define or defer the price from Stays by keyboard @gallery', async ({
  context,
  page,
}) => {
  const gallery = await publication(page, 'empty');
  const unexpected = new Set();
  await useJuneCalendar(page);
  await serveBuild(context, unexpected, { practiceEnabled: false });
  await page.addInitScript(() => {
    localStorage.setItem('catworld.theme', 'light');
    localStorage.setItem('catworld.help.layout-operator.disabled', '1');
  });
  const owner = {
    id: 'booking-owner',
    fullName: 'Alma Ferrer',
    currentCats: [{ id: 'booking-cat', name: 'Frida' }],
  };
  await page.route('/api/stays/overview?*', (route) =>
    route.fulfill({ json: { items: [], page: 0, pageSize: 10, totalElements: 0 } }),
  );
  await page.route('/api/owners/search?*', (route) =>
    route.fulfill({ json: { items: [owner], page: 0, pageSize: 5, totalElements: 1 } }),
  );
  await page.goto('/login');
  await signIn(page);

  await page.locator('.fc-daygrid-day').first().waitFor();
  await page.locator('aside a[href="/stays"]').click();
  await page.locator('main a[href^="/stays/new"]').first().click();

  const lookup = page.getByRole('combobox', { name: /Dueño/ });
  await expect(lookup).toHaveAccessibleDescription(/\S/);
  await gallery?.capture('empty');
  await lookup.fill('Alma');
  await page.getByRole('option', { name: /Alma Ferrer/ }).click();
  const cats = page.getByRole('group', { name: /Gatos de Alma Ferrer/ });
  await cats.getByText('Frida', { exact: true }).click();
  await expect(cats.getByRole('checkbox', { name: 'Frida' })).toBeChecked();
  await page.locator('[name="depositAmount"]').fill('50000');
  await expect(page.locator('.deposit-fields app-temporal-picker')).toBeVisible();
  await inspect(page, 'booking-with-family');
  await gallery?.capture('deposit');

  await page.setViewportSize({ width: 390, height: 640 });
  const question = cats.getByRole('button', { name: /Ayuda/ });
  await question.press('Enter');
  await expect(question).toHaveAttribute('aria-expanded', 'true');
  await inspect(page, 'booking-family-help-phone');
  await page.keyboard.press('Escape');
  await expect(question).toBeFocused();
  await expect(question).toHaveAttribute('aria-expanded', 'false');
  await page.route('/api/stays/quote-preview', (route) =>
    route.fulfill({
      json: {
        version: 'sample',
        numberOfNights: 7,
        rateOptions: [{ effectiveFrom: '2026-01-01', nights: 7, nightlyRate: '50000' }],
        rateTie: false,
        selectedRateEffectiveFrom: '2026-01-01',
        nightlyAmount: '50000',
        accommodationAmount: '350000',
        transferRate: '10000',
        transferAmount: '0',
        transferRateUnavailable: false,
        litterMode: 'OMITTED',
        litterAmount: '0',
        litterEstimate: null,
        adjustmentAmount: '0',
        adjustmentReason: null,
        subtotal: '350000',
        total: '350000',
        rounding: null,
      },
    }),
  );
  const define = page.getByRole('button', { name: 'Definir precio ahora' });
  await define.press('Enter');
  await expect(page.getByRole('heading', { name: 'Precio', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('.pricing-options app-context-help button')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('[data-quote-field="rate"]')).toBeFocused();
  await expect(page.locator('[data-price-field="amount"]')).toHaveValue('350000');
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.locator('.booking-terms').scrollIntoViewIfNeeded();
  await inspect(page, 'booking-with-price');
  await page.getByRole('button', { name: 'Dejar el precio por definir' }).press('Enter');
  await expect(define).toBeFocused();
  await expect(page.locator('[name="depositAmount"]')).toHaveValue('50000');

  await page.setViewportSize({ width: 390, height: 720 });
  await page.locator('[name="depositAmount"]').fill('');
  let creates = 0;
  let submitted;
  await page.route('/api/stays', (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    creates++;
    submitted = route.request().postDataJSON();
    expect(submitted.deposit).toBeUndefined();
    return route.abort('failed');
  });
  await page.getByRole('button', { name: 'Crear estadía', exact: true }).last().click();
  const alert = page.locator('.stay-form > app-ui-state[kind="error"] [role="alert"]');
  const findStay = page.getByRole('link', { name: 'Buscar estadía (otra pestaña)' });
  await expect(alert).toContainText('No pudimos confirmar si se guardó la estadía');
  await expect(alert).toBeInViewport({ ratio: 1 });
  await expect(findStay).toBeInViewport({ ratio: 1 });
  await expect(findStay).toHaveAttribute('target', '_blank');
  expect(
    await findStay.evaluate((link) => {
      const box = link.getBoundingClientRect();
      return link.contains(
        document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2),
      );
    }),
  ).toBe(true);
  expect(creates).toBe(1);
  await gallery?.capture('stay-create-unconfirmed');
  const popupPromise = page.waitForEvent('popup');
  await findStay.click();
  const popup = await popupPromise;
  await popup.waitForURL(/\/stays\?/);
  const query = new URL(popup.url()).searchParams;
  expect(query.get('catId')).toBe('booking-cat');
  expect(query.get('dateFrom')).toBe(submitted.startAt.slice(0, 10));
  expect(query.get('dateTo')).toBe(submitted.endAt.slice(0, 10));
  expect(query.get('dateMatchMode')).toBe('RANGE_WITHIN_STAY');
  expect(query.get('statusFilter')).toBe('RESERVED,CHECKED_IN,CHECKED_OUT,CANCELLED');
  await popup.close();
  expect(creates).toBe(1);
  expect([...unexpected]).toEqual([]);
});

test('A visitor can enter the demo before reaching the reset controls @gallery', async ({
  context,
  page,
}) => {
  const unexpected = new Set();
  await useJuneCalendar(page);
  await serveBuild(context, unexpected);
  await page.route('/runtime-config.json', (route) => route.fulfill({ json: { demoMode: true } }));
  await page.route('/api/demo/status', (route) =>
    route.fulfill({
      json: {
        hasAdditionalAccounts: false,
        resetState: 'CLEAN',
        resetAvailableAt: null,
        nextScheduledCheckAt: '2026-06-15T16:00:00Z',
      },
    }),
  );
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/login');
  await page.locator('.demo-schedule').waitFor();
  await inspect(page, 'demo-entry');
  const enter = page.getByRole('button', { name: 'Entrar a la demo' });
  const reset = page.getByRole('button', { name: 'Solicitar reinicio' });
  await expect(enter).toBeInViewport({ ratio: 1 });
  expect((await enter.boundingBox()).y).toBeLessThan((await reset.boundingBox()).y);
  await expect(reset).toBeDisabled();
  expect([...unexpected]).toEqual([]);
});

test('Practice invitation and first step on phone and desktop @gallery', async ({
  context,
  page,
}) => {
  const unexpected = new Set();
  await useJuneCalendar(page);
  await serveBuild(context, unexpected);
  await page.setViewportSize({ width: 390, height: 720 });
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await page.route('/api/practice/runs', (route) =>
    route.fulfill({ status: 201, json: { handle: 'layout-practice' } }),
  );
  await openWhileLogoLoads(page, '/login', page.locator('input[autocomplete="username"]'));
  await signIn(page);
  const start = page.getByRole('button', { name: 'Iniciar tutorial' });
  await start.waitFor();
  await inspect(page, 'invitation');
  await start.click();
  await page.getByRole('heading', { name: 'El calendario de tu guardería' }).waitFor();
  const calendarReferenceIsVisible = () =>
    page.evaluate(() => {
      const card = document.querySelector('.practice-stage-intro').getBoundingClientRect();
      const { top } = document.querySelector('aside').getBoundingClientRect();
      const weekdays = document.querySelector('.fc-col-header').getBoundingClientRect();
      return [...document.querySelectorAll('.fc-daygrid-body tbody > tr')].some((week) =>
        [...week.querySelectorAll('.fc-daygrid-day-number')].every((label) => {
          const date = label.getBoundingClientRect();
          return date.top >= Math.max(card.bottom, weekdays.bottom) && date.bottom <= top;
        }),
      );
    });
  const card = page.locator('.practice-stage-intro');
  const copy = card.locator('.practice-stage-overview-copy');
  const leave = card.getByRole('button', { name: 'Salir de la práctica' });
  const next = card.getByRole('button', { name: 'Continuar' });
  await expect.poll(calendarReferenceIsVisible).toBe(true);
  await expect(next).toBeInViewport({ ratio: 1 });
  await expect
    .poll(() => copy.evaluate((element) => element.scrollHeight - element.clientHeight))
    .toBe(0);
  await inspect(page, 'practice-phone');
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.locator('.sidebar .app-brand').waitFor();
  await inspect(page, 'practice-desktop');
  await page.addStyleTag({ content: 'html { font-size: 125% !important }' });
  await page.setViewportSize({ width: 390, height: 400 });
  await expect.poll(calendarReferenceIsVisible).toBe(true);
  await expect(leave).toBeInViewport({ ratio: 1 });
  await expect(next).toBeInViewport({ ratio: 1 });
  await copy.focus();
  await copy.press('End');
  await expect.poll(() => copy.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  await next.press('Enter');
  await expect(page.locator('.driver-active-element')).toHaveClass(/fc-day-today/);
  expect([...unexpected]).toEqual([]);
});

test('Retrying practice preparation keeps the first owner draft', async ({ context, page }) => {
  const unexpected = new Set();
  await useJuneCalendar(page);
  await context.addInitScript(() => localStorage.setItem('catworld.language', 'es-AR'));
  await serveBuild(context, unexpected);
  await page.emulateMedia({ reducedMotion: 'reduce' });

  const attempts = [];
  const owners = [];
  const { promise: firstStatus, resolve: failPreparation } = Promise.withResolvers();
  await page.route('/api/practice/runs', async (route) => {
    attempts.push(route.request().postDataJSON().attemptId);
    return attempts.length === 1
      ? route.fulfill({ status: await firstStatus })
      : route.fulfill({ status: 201, json: { handle: 'layout-practice' } });
  });
  await page.route(
    (url) => url.pathname === '/api/owners',
    (route) => {
      owners.push({
        name: route.request().postDataJSON().fullName,
        handle: route.request().headers()['x-catworld-practice'],
      });
      return route.fulfill({ status: 201, json: { id: 'layout-owner' } });
    },
  );

  await page.goto('/login');
  await signIn(page);
  await page.getByRole('button', { name: 'Iniciar tutorial', exact: true }).click();
  const next = page.locator('.practice-stage-card').getByRole('button', { name: 'Continuar' });
  await next.click();
  await next.click();
  await page.getByRole('button', { name: 'Crear estadía', exact: true }).click();
  const form = page.locator('form[aria-labelledby="practice-owner-title"]');
  const name = form.locator('input[name="fullName"]');
  const save = form.locator('button[type="submit"]');
  await name.fill('Ana Ruiz');
  await save.click();
  await expect(form.getByRole('status')).toHaveText(/esperá.*automáticamente/i);
  await expect(save).toBeDisabled();

  failPreparation(504);
  await page.getByRole('button', { name: 'Volver a intentar', exact: true }).click();
  await expect(page.locator('app-practice-welcome')).toHaveCount(0);
  await expect(save).toBeEnabled();
  await expect(name).toHaveValue('Ana Ruiz');
  expect(attempts[0]).toBeTruthy();
  expect(attempts).toEqual([attempts[0], attempts[0]]);
  expect(owners).toEqual([]);

  await save.click();
  await expect(page.locator('#practice-cat-title')).toBeVisible();
  expect(owners).toEqual([{ name: 'Ana Ruiz', handle: 'layout-practice' }]);
  expect([...unexpected]).toEqual([]);
});

test('Practice departure stays readable while typing on a short screen', async ({
  context,
  page,
}) => {
  const unexpected = new Set();
  await useJuneCalendar(page);
  await serveBuild(context, unexpected);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('/api/practice/runs', (route) =>
    route.fulfill({ status: 201, json: { handle: 'layout-practice' } }),
  );
  for (const [path, id] of [
    ['/api/owners', 'layout-owner'],
    ['/api/cats', 'layout-cat'],
  ]) {
    await page.route(
      (url) => url.pathname === path,
      (route) => route.fulfill({ status: 201, json: { id } }),
    );
  }
  await page.goto('/login');
  await page.addStyleTag({ content: 'html { font-size: 125% !important }' });
  await signIn(page);
  await page.getByRole('button', { name: 'Iniciar tutorial' }).click();
  const card = page.locator('.practice-stage-card');
  for (let step = 0; step < 2; step++) {
    await card.getByRole('button', { name: 'Continuar' }).click();
  }
  await page.getByRole('button', { name: 'Crear estadía', exact: true }).click();
  const owner = page.locator('#practice-owner-title').locator('..');
  await owner.locator('[name=fullName]').fill('Ana Ruiz');
  await owner.locator('[type=submit]').click();
  const cat = page.locator('#practice-cat-title').locator('..');
  await cat.locator('input[name=name]').fill('Luna');
  await cat.locator('select').selectOption('FEMALE');
  await cat.locator('[type=submit]').click();
  const dates = page.locator('.booking-fields--dates mat-form-field');
  for (const [part, value] of Object.entries({
    day: '18',
    month: '06',
    year: '2026',
    hour: '11',
    minute: '00',
  })) {
    const segment = dates.first().locator(`input[data-part=${part}]`);
    await segment.focus();
    await segment.pressSequentially(value);
  }
  const instruction = card.locator('.driver-popover-description');
  await expect(instruction).toContainText('18:00');
  const departure = dates.last().locator('input[data-part=day]');
  await departure.click();
  await page.setViewportSize({ width: 390, height: 345 });
  await expect
    .poll(() =>
      instruction.evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        const lines = [...range.getClientRects()].filter(
          (line) => line.width > 0 && line.height > 0,
        );
        if (!lines.length) return false;
        return lines.every((line) => {
          const x = line.left + line.width / 2;
          return [line.top + 2, line.bottom - 2].every((y) =>
            element.contains(document.elementFromPoint(x, y)),
          );
        });
      }),
    )
    .toBe(true);
  await expect(departure).toBeFocused();
  await expect(departure).toBeInViewport({ ratio: 1 });
  await departure.press('2');
  await expect(departure).toHaveValue('2');
  expect([...unexpected]).toEqual([]);
});

test.describe('Practice touch', () => {
  test.use({ hasTouch: true });

  test('Retries interrupted quote calculations and keeps the practice booking draft', async ({
    context,
    page,
  }) => {
    const unexpected = new Set();
    const handle = 'layout-practice';
    await serveBuild(context, unexpected);
    await page.clock.setFixedTime(new Date('2026-12-29T15:00:00Z'));
    await page.setViewportSize({ width: 375, height: 667 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('/api/practice/runs', (route) =>
      route.fulfill({ status: 201, json: { handle } }),
    );
    await page.route(
      (url) => url.pathname === '/api/practice/runs/current/scenario',
      (route) => route.fulfill({ json: {} }),
    );
    const failedRequests = [];
    const retries = [];
    let failNext = false;
    await page.route(
      (url) => url.pathname === '/api/stays/quote-preview',
      (route) => {
        const request = route.request();
        const quote = request.postDataJSON();
        if (failNext) {
          failNext = false;
          failedRequests.push(quote);
          return route.fulfill({ status: 503, json: {} });
        }
        if (failedRequests.length > retries.length) {
          retries.push(quote);
          expect(request.headers()['x-catworld-practice']).toBe(handle);
        }
        const nights = (Date.parse(quote.endAt + 'Z') - Date.parse(quote.startAt + 'Z')) / 86400000;
        const nightly = quote.catCount === 1 ? 20000 : 34000;
        const transfer = quote.arrivalTransferRequired ? 4500 : 0;
        const litterMode = quote.litterMode ?? 'OMITTED';
        const litter = litterMode === 'ESTIMATE_ACCEPTED' ? 12000 : 0;
        const subtotal = nights * nightly + transfer + litter;
        const adjustment = Number(quote.adjustmentAmount ?? 0);
        return route.fulfill({
          json: {
            version: 'sample',
            numberOfNights: nights,
            rateOptions: [{ effectiveFrom: '2000-01-01', nights, nightlyRate: String(nightly) }],
            rateTie: false,
            selectedRateEffectiveFrom: '2000-01-01',
            nightlyAmount: String(nightly),
            accommodationAmount: String(nights * nightly),
            transferRate: '4500',
            transferAmount: String(transfer),
            transferRateUnavailable: false,
            litterMode,
            litterAmount: String(litter),
            litterEstimate: litterMode.startsWith('ESTIMATE')
              ? quote.litterQuantityKg
                ? { quantityKg: '4', ratePerKg: '3000', amount: '12000' }
                : { quantityKg: '5', ratePerKg: '3000', amount: '15000' }
              : null,
            adjustmentAmount: String(adjustment),
            adjustmentReason: quote.adjustmentReason ?? null,
            subtotal: String(subtotal),
            total: String(subtotal + adjustment),
            rounding: {
              baseAmount: String(subtotal),
              includesLitterEstimate: false,
              upper: { total: '190000', adjustmentAmount: String(190000 - subtotal) },
            },
          },
        });
      },
    );

    const card = page.locator('.practice-stage-card');
    const step = (key) => page.locator(`[data-practice="${key}"].driver-active-element`);
    const next = () => card.getByRole('button', { name: 'Continuar', exact: true }).tap();
    const enterDay = async (target, value) => {
      const day = step(target)
        .locator('app-temporal-picker')
        .first()
        .locator('input[data-part=day]');
      await day.click();
      await day.pressSequentially(value);
    };
    const retry = async () => {
      const feedback = step('quote-preview-recovery');
      await expect(feedback.getByRole('alert')).toHaveText(/No pudimos calcular la cotización/);
      await expect(card).toContainText('retomar la cotización con los mismos datos');
      await expect(card.getByRole('button', { name: 'Salir de la práctica' })).toBeVisible();
      await expect(card.getByRole('button', { name: 'Continuar' })).toHaveCount(0);
      const button = feedback.getByRole('button', { name: 'Volver a calcular' });
      let point;
      await expect
        .poll(async () => {
          point = await button.evaluate((element) => {
            const box = element.getBoundingClientRect();
            const x = box.x + box.width / 2;
            const y = box.y + box.height / 2;
            return element.contains(document.elementFromPoint(x, y)) ? { x, y } : null;
          });
          return point;
        })
        .not.toBeNull();
      await page.touchscreen.tap(point.x, point.y);
    };

    await page.goto('/login');
    await signIn(page);
    await page.locator('button[aria-describedby=practice-work-data]').tap();
    await page.locator('.fc-daygrid-day').first().waitFor();
    await page.goto('/stays/quote');
    await page.locator('.help-entry').tap();
    await page.getByText('Practicar esta sección', { exact: true }).tap();
    await next();
    await enterDay('quote-arrival', '31');
    await enterDay('quote-departure', '04');
    await next();
    const cats = step('quote-cat-count').locator('input');
    await cats.fill('2');
    failNext = true;
    await cats.press('Enter');
    await retry();
    await expect(step('quote-suggestion')).toBeVisible();
    await expect(page.locator('#quote-cat-count')).toHaveValue('2');
    await next();
    await enterDay('quote-departure', '05');
    await next();
    await step('quote-arrival-transfer').locator('label').tap();
    await step('quote-litter').selectOption('ESTIMATE_PENDING');
    const kilos = step('quote-litter-quantity').locator('input');
    await kilos.fill('4');
    await kilos.press('Enter');
    await step('quote-include-estimate').tap();
    await step('quote-show-breakdown').tap();
    await next();
    await step('quote-open-rounding').tap();
    failNext = true;
    await step('quote-rounding-options')
      .getByRole('button', { name: /190\.000/ })
      .tap();
    await retry();
    await expect(page.locator('[data-practice=quote-final-total]')).toHaveAttribute(
      'data-practice-amount',
      '190000',
    );
    await step('quote-book').tap();
    await expect(page).toHaveURL(/\/stays\/new/);
    await expect(step('stay-create-owner')).toBeVisible();
    await expect(page.locator('[data-practice=agreement-amount] input')).toHaveValue('190000');
    expect(retries).toHaveLength(2);
    expect(retries).toEqual(failedRequests);
    expect([...unexpected]).toEqual([]);
  });

  test('Retries the first price in practice and keeps confirmation explicit', async ({
    context,
    page,
  }) => {
    const unexpected = new Set();
    const handle = 'layout-first-price-practice';
    const date = '2026-12-29';
    const scenario = {
      stayId: 'practice-stay',
      ownerName: 'Ana Ruiz',
      catName: 'Luna',
      depositAmount: '20000',
      agreedAmount: '60000',
      remainingAmount: '40000',
    };
    const stayPath = '/api/stays/' + scenario.stayId;
    let stay = {
      stayId: scenario.stayId,
      ownerId: 'practice-owner',
      ownerName: scenario.ownerName,
      catIds: ['practice-cat'],
      cats: [{ catId: 'practice-cat', name: scenario.catName }],
      status: 'RESERVED',
      startAt: '2027-03-09T11:00:00',
      endAt: '2027-03-12T18:00:00',
      numberOfNights: 3,
      agreedAmount: null,
      pricePending: true,
      firstPricePending: true,
      totalPaid: scenario.depositAmount,
      remainingAmount: null,
      payments: [],
    };
    await serveBuild(context, unexpected);
    await page.clock.setFixedTime(new Date(date + 'T15:00:00Z'));
    await page.setViewportSize({ width: 375, height: 667 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('/api/practice/runs', (route) =>
      route.fulfill({ status: 201, json: { handle } }),
    );
    await page.route(
      (url) => url.pathname === '/api/practice/runs/current/scenario',
      (route) => route.fulfill({ json: scenario }),
    );
    await page.route(
      (url) => url.pathname === stayPath,
      (route) => route.fulfill({ json: stay }),
    );
    const reads = [];
    let failNext = true;
    await page.route(
      (url) => url.pathname === stayPath + '/first-price-preview',
      (route) => {
        const request = route.request();
        expect(request.headers()['x-catworld-practice']).toBe(handle);
        reads.push(request.postDataJSON());
        if (failNext) {
          failNext = false;
          return route.fulfill({ status: 503, json: {} });
        }
        const nightly = reads.length === 2 ? '18000' : '17000';
        const total = reads.length === 2 ? '54000' : '51000';
        return route.fulfill({
          json: {
            version: 'sample-' + reads.length,
            numberOfNights: 3,
            rateOptions: [{ effectiveFrom: '2026-01-01', nights: 3, nightlyRate: nightly }],
            rateTie: false,
            selectedRateEffectiveFrom: '2026-01-01',
            nightlyAmount: nightly,
            accommodationAmount: total,
            transferRate: '0',
            transferAmount: '0',
            transferRateUnavailable: false,
            litterMode: 'OMITTED',
            litterAmount: '0',
            litterEstimate: null,
            adjustmentAmount: '0',
            adjustmentReason: null,
            subtotal: total,
            total,
            rounding: null,
          },
        });
      },
    );
    const confirmations = [];
    await page.route(
      (url) => url.pathname === stayPath + '/first-price',
      (route) => {
        const request = route.request();
        expect(request.method()).toBe('PATCH');
        expect(request.headers()['x-catworld-practice']).toBe(handle);
        confirmations.push(request.postDataJSON());
        if (confirmations.length === 1) {
          failNext = true;
          return route.fulfill({ status: 409, json: { code: 'STALE_PRICING_CONFIRMATION' } });
        }
        stay = {
          ...stay,
          agreedAmount: scenario.agreedAmount,
          remainingAmount: scenario.remainingAmount,
          pricePending: false,
          firstPricePending: false,
        };
        return route.fulfill({ json: stay });
      },
    );

    const card = page.locator('.practice-stage-card');
    const step = (key) => page.locator(`[data-practice="${key}"].driver-active-element`);
    const retry = async () => {
      const feedback = step('quote-preview-recovery');
      await expect(card).toContainText('retomar el cálculo del primer precio');
      await expect(card.getByRole('button', { name: 'Continuar' })).toHaveCount(0);
      await feedback.getByRole('button', { name: 'Volver a calcular' }).tap();
    };

    await page.goto('/login');
    await signIn(page);
    await page.locator('button[aria-describedby=practice-work-data]').tap();
    await page.locator('.fc-daygrid-day').first().waitFor();
    await page.goto('/stays/' + scenario.stayId + '/pricing');
    await page.locator('.help-entry').tap();
    await page.getByText('Practicar esta sección', { exact: true }).tap();
    await expect(card).toContainText('La seña de Luna');
    await card.getByRole('button', { name: 'Continuar', exact: true }).tap();
    await step('confirm-first-price').tap();
    await retry();
    const amount = step('agreement-amount').locator('input');
    await expect(amount).toHaveValue('54000');
    expect(confirmations).toHaveLength(0);

    await amount.fill(scenario.agreedAmount);
    await step('agreement-reason').locator('mat-select').tap();
    await page.getByRole('option', { name: 'Precio especial', exact: true }).tap();
    const confirm = step('submit-first-price');
    await confirm.tap();
    await retry();
    await expect(confirm).toBeVisible();
    await expect(page.locator('[data-price-field=amount]')).toHaveValue(scenario.agreedAmount);
    await expect(page.locator('[data-price-field=reason]')).toHaveAttribute(
      'data-practice-value',
      'SPECIAL_PRICE',
    );
    expect(confirmations).toHaveLength(1);
    expect(reads).toHaveLength(4);
    expect(reads[1]).toEqual(reads[0]);
    expect(reads[3]).toEqual(reads[2]);

    await confirm.tap();
    const summary = step('stay-payment-summary');
    await expect(summary).toHaveAttribute('data-practice-paid', scenario.depositAmount);
    await expect(summary).toHaveAttribute('data-practice-balance', scenario.remainingAmount);
    expect(confirmations).toHaveLength(2);
    expect(confirmations[1]).toMatchObject({
      quoteVersion: 'sample-4',
      pricingDecision: { agreedAmount: scenario.agreedAmount, reasonCode: 'SPECIAL_PRICE' },
    });
    expect([...unexpected]).toEqual([]);
  });

  test('Keeps the payment view action within the visible practice frame', async ({
    context,
    page,
  }) => {
    const unexpected = new Set();
    await serveBuild(context, unexpected);
    await page.clock.setSystemTime(new Date('2026-12-27T15:00:00Z'));
    await page.setViewportSize({ width: 390, height: 720 });
    const receipt = {
      id: 'payment',
      stayId: 'receipt-stay',
      ownerName: 'Ana Ruiz',
      cats: ['Luna'],
      paymentDate: '2026-12-27',
      amount: '20000',
      note: null,
    };
    const records = (items) => ({
      items,
      page: 0,
      pageSize: 10,
      totalElements: items.length,
      totalPages: 1,
    });
    await page.route('/api/practice/runs', (route) =>
      route.fulfill({ status: 201, json: { handle: 'layout-practice' } }),
    );
    await page.route(
      (url) => url.pathname === '/api/practice/runs/current/scenario',
      (route) =>
        route.fulfill({
          json: {
            ownerName: receipt.ownerName,
            catName: 'Luna',
            arrivalDate: '2027-03-19',
            month: '2026-12',
            stayId: receipt.stayId,
            outstandingStayId: 'outstanding-stay',
          },
        }),
    );
    await page.route(
      (url) => url.pathname === '/api/payments/received',
      (route) =>
        route.fulfill({
          json: {
            totalAmount: '67000',
            payments: records([
              receipt,
              { ...receipt, id: 'other-payment', stayId: 'other-stay', amount: '47000' },
            ]),
          },
        }),
    );
    await page.route(
      (url) => url.pathname === '/api/payments/outstanding',
      (route) =>
        route.fulfill({
          json: {
            knownTotal: '90000',
            pendingPriceCount: 0,
            stays: records([
              {
                stayId: 'outstanding-stay',
                ownerName: receipt.ownerName,
                cats: receipt.cats,
                arrival: '2026-12-11T11:00:00',
                agreedAmount: '100000',
                paidAmount: '10000',
                remainingAmount: '90000',
                started: true,
                status: 'IN_PROGRESS',
              },
            ]),
          },
        }),
    );
    await page.goto('/login');
    await signIn(page);
    await page.locator('button[aria-describedby=practice-work-data]').click();
    await page.locator('.fc-daygrid-day').first().waitFor();
    await page.goto('/payments');
    await page.locator('.help-entry').click();
    const practiceOption = page.getByRole('menuitem', { name: 'Practicar esta sección' });
    // The overlay can briefly exist at its initial position before it is anchored.
    await expect
      .poll(() =>
        practiceOption.evaluate((item) => {
          const panel = item.closest('.mat-mdc-menu-panel');
          const anchor = document.querySelector('.help-entry').getBoundingClientRect();
          const menu = panel.getBoundingClientRect();
          return (
            !panel
              .getAnimations({ subtree: true })
              .some((animation) => animation.pending || animation.playState === 'running') &&
            (Math.abs(menu.top - anchor.bottom) < 1 || Math.abs(menu.bottom - anchor.top) < 1)
          );
        }),
      )
      .toBe(true);
    await practiceOption.click(); // Playwright also checks stability and hit testing.
    const card = page.locator('.practice-stage-card');
    await expect(page.locator('[data-practice=received-stay-receipt-stay]')).toHaveClass(
      /driver-active-element/,
    );
    await card.getByRole('button', { name: 'Continuar' }).click();
    await expect(card.getByText(/^Cambiá a «Por cobrar»/)).toBeVisible();
    const outstanding = page.locator(
      '[data-practice=show-outstanding].driver-active-element button',
    );
    const controlPoint = () =>
      outstanding.evaluate(async (button) => {
        const sidebar = button.closest('main').parentElement.querySelector(':scope > aside');
        const before = button.getBoundingClientRect();
        // A button can be inside the viewport while the responsive layout is still moving it.
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const box = button.getBoundingClientRect();
        const month = document
          .querySelector('[data-practice=payments-month]')
          .getBoundingClientRect();
        const x = box.left + box.width / 2;
        if (
          sidebar
            ?.getAnimations()
            .some(({ pending, playState }) => pending || playState === 'running') ||
          before.left !== box.left ||
          before.top !== box.top ||
          before.width !== box.width ||
          before.height !== box.height ||
          box.top < 7 ||
          box.bottom > innerHeight - 7 ||
          month.top < 0 ||
          month.bottom > innerHeight ||
          [box.top + 1, box.bottom - 1].some(
            (y) => !button.contains(document.elementFromPoint(x, y)),
          )
        )
          return null;
        return { x, y: box.top + 2 };
      });
    await expect.poll(controlPoint).not.toBeNull();
    await outstanding.evaluate(
      (button) =>
        new Promise((resolve) => {
          document.addEventListener('scrollend', () => resolve(), { once: true });
          window.scrollBy({ top: button.getBoundingClientRect().top - 1, behavior: 'smooth' });
        }),
    );
    await expect.poll(controlPoint).not.toBeNull();

    await page.mouse.move(8, 450);
    await page.mouse.wheel(0, 25);
    // WebKit can move the page without delivering scrollend for this wheel gesture.
    // Wait for the intended displacement and a stable position instead.
    await expect
      .poll(() =>
        outstanding.evaluate(async (button) => {
          const before = button.getBoundingClientRect().top;
          await new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          );
          const after = button.getBoundingClientRect().top;
          return before === after ? after : null;
        }),
      )
      .toBeLessThan(0);

    let point;
    for (const viewport of [
      { width: 360, height: 640 },
      { width: 768, height: 680 },
    ]) {
      await page.setViewportSize(viewport);
      await expect
        .poll(async () => {
          point = await controlPoint();
          return point;
        })
        .not.toBeNull();
    }
    await page.touchscreen.tap(point.x, point.y);
    await expect(page.locator('[data-practice=payments-month]')).toHaveClass(
      /driver-active-element/,
    );
    expect([...unexpected]).toEqual([]);
  });

  test('A task action stays above phone navigation when an earlier row fills in', async ({
    context,
    page,
  }) => {
    const unexpected = new Set();
    await useJuneCalendar(page);
    await serveBuild(context, unexpected);
    await page.setViewportSize({ width: 390, height: 600 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const attribution = {
      actorId: 'layout-test',
      username: 'layout-operator',
      at: '2026-06-15T12:15:00',
    };
    const earlier = {
      id: 'linked',
      description: 'Revisar el bolso de Mora',
      dueDate: '2026-06-15',
      stayId: 'linked-stay',
      ownerId: null,
      catId: null,
      bucket: 'TODAY',
      revision: 0,
      created: attribution,
      lastTransition: null,
    };
    let task;
    let resolutions = 0;
    const staySummary = Promise.withResolvers();
    await page.route('/api/practice/runs', (route) =>
      route.fulfill({ status: 201, json: { handle: 'layout-practice' } }),
    );
    await page.route(
      (url) => url.pathname === '/api/practice/runs/current/scenario',
      (route) => route.fulfill({ json: { catName: 'Mora' } }),
    );
    await page.route(
      (url) => url.pathname === '/api/operations/tasks',
      (route) => {
        if (route.request().method() === 'POST') {
          task = {
            ...earlier,
            ...route.request().postDataJSON(),
            id: 'new-task',
            bucket: 'UNDATED',
          };
          return route.fulfill({ status: 201, json: task });
        }
        const practicing = route.request().headers()['x-catworld-practice'];
        return route.fulfill({ json: practicing ? [earlier, ...(task ? [task] : [])] : [] });
      },
    );
    await page.route(
      (url) => url.pathname === '/api/operations/tasks/new-task/resolution',
      (route) => {
        resolutions++;
        task = { ...task, bucket: 'RESOLVED', lastTransition: attribution };
        return route.fulfill({ json: task });
      },
    );
    await page.route(
      (url) => url.pathname === '/api/stays/linked-stay/lookup',
      async (route) => {
        if (task) await staySummary.promise;
        return route.fulfill({
          json: {
            owner: { fullName: 'Lucía Benítez' },
            cats: [{ id: 'mora', name: 'Mora' }],
            startAt: '2026-06-17T11:00:00',
            endAt: '2026-06-20T18:00:00',
          },
        });
      },
    );
    await page.goto('/login');
    await signIn(page);
    await page.locator('button[aria-describedby=practice-work-data]').click();
    await page.locator('.fc-daygrid-day').first().waitFor();
    await page.goto('/operations/tasks');
    await page.locator('.help-entry').click();
    await page.getByText('Practicar esta sección', { exact: true }).click();
    await page.locator('[data-practice=task-new].driver-active-element').click();
    await page
      .locator('[data-practice=task-description].driver-active-element')
      .fill('Preparar la habitación de Mora');
    await page.locator('[data-practice=task-save].driver-active-element').click();
    const resolve = page.locator('[data-practice=task-resolve-new-task].driver-active-element');
    await resolve.waitFor();
    const shownAndReachable = (element) => {
      const box = element.getBoundingClientRect();
      const edge = document.querySelector('aside').getBoundingClientRect().top;
      return (
        box.bottom <= edge &&
        element.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))
      );
    };
    await expect.poll(() => resolve.evaluate(shownAndReachable)).toBe(true);
    staySummary.resolve();
    await expect(page.getByText('Estadía · Mora · Lucía Benítez', { exact: true })).toBeVisible();
    await expect.poll(() => resolve.evaluate(shownAndReachable)).toBe(true);
    const box = await resolve.boundingBox();
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.locator('[data-practice=task-tab-RESOLVED]')).toHaveClass(
      /driver-active-element/,
    );
    expect(resolutions).toBe(1);
    expect([...unexpected]).toEqual([]);
  });
});

test('Copy an adjusted quote without sharing the breakdown @gallery', async ({ page }) => {
  await checkAdjustedQuote(page, () => inspect(page, 'quote-copy-recovery'));
  await inspect(page, 'quote-copy');

  await editRoundedQuote(page);
  await inspect(page, 'quote-edit');
});

test('Return to the chosen stay when a family has two reservations @gallery', async ({ page }) => {
  const unexpected = new Set();
  const stay = {
    id: 'luna',
    status: 'RESERVED',
    ownerId: 'ana',
    ownerName: 'Ana Ruiz',
    cats: [{ catId: 'luna-cat', name: 'Luna' }],
    startAt: '2026-06-17T10:00:00',
    endAt: '2026-06-21T18:00:00',
    numberOfNights: 4,
    pricePending: false,
    agreedAmount: '180000',
    totalPaid: '50000',
    remainingAmount: '130000',
  };
  const later = {
    ...stay,
    id: 'mora',
    cats: [{ catId: 'mora-cat', name: 'Mora' }],
    startAt: '2026-07-12T10:00:00',
    endAt: '2026-07-16T18:00:00',
  };
  await page.route('/api/stays/overview?*', (route) =>
    route.fulfill({ json: { items: [later, stay], page: 0, totalElements: 2, totalPages: 1 } }),
  );
  await page.route('/api/stays/luna', (route) =>
    route.fulfill({ json: { ...stay, stayId: stay.id, payments: [] } }),
  );
  await page.route('/api/stays/luna/detail', (route) =>
    route.fulfill({
      json: {
        ...stay,
        stayId: stay.id,
        owner: { id: stay.ownerId, fullName: stay.ownerName },
        cats: { items: [{ id: 'luna-cat', name: 'Luna' }], totalElements: 1 },
        canEdit: true,
        canCancel: true,
      },
    }),
  );
  await openAdminPage(page, '/stays', unexpected);
  const reservation = page.locator('#stay-luna');
  await expect(page.locator('#stay-mora')).toContainText('Mora');
  await expect(reservation).toContainText('Luna');
  await expect(reservation).toHaveAccessibleName(
    /^Luna Reservada Ana Ruiz .*Abrir detalle de la estadía/,
  );
  await inspect(page, 'stay-results');
  await reservation.press('Enter');
  const dialog = page.locator('app-entity-detail-dialog');
  await expect(dialog).toContainText('Luna');
  await expect(dialog.locator('[data-practice="stay-nights"]')).toContainText('4');
  await expect(dialog.locator('.stay-balance')).toHaveText(/Saldo pendiente.*130\.000/s);
  await inspect(page, 'stay-dialog');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(reservation).toBeFocused();
  expect([...unexpected]).toEqual([]);
});

test('Prepare a memory for a completed stay @gallery', async ({ page }) => {
  const unexpected = new Set();
  const cats = [
    { catId: 'nube-cat', name: 'Nube' },
    { catId: 'oliva-cat', name: 'Oliva' },
    { catId: 'tilo-cat', name: 'Tilo' },
  ];
  const stay = {
    id: 'memory-stay',
    status: 'CHECKED_OUT',
    ownerId: 'valentina',
    ownerName: 'Valentina Ríos',
    cats,
    startAt: '2026-06-05T10:00:00',
    endAt: '2026-06-09T18:00:00',
    numberOfNights: 4,
    agreedAmount: '180000',
    totalPaid: '180000',
    remainingAmount: '0',
  };
  await page.route('/runtime-config.json', (route) =>
    route.fulfill({ json: { publicSiteEditing: true } }),
  );
  await page.route('/api/stays/overview?*', (route) =>
    route.fulfill({ json: { items: [stay], page: 0, totalElements: 1, totalPages: 1 } }),
  );
  await page.route('/api/stays/memory-stay', (route) =>
    route.fulfill({ json: { ...stay, stayId: stay.id, payments: [] } }),
  );
  await page.route('/api/stays/memory-stay/detail', (route) =>
    route.fulfill({
      json: {
        ...stay,
        stayId: stay.id,
        owner: { id: stay.ownerId, fullName: stay.ownerName },
        cats: { items: cats.map(({ catId, name }) => ({ id: catId, name })), totalElements: 3 },
      },
    }),
  );
  await page.route('/api/admin/public-site/memories?stayId=memory-stay', (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({ json: { configured: true, items: [] } })
      : route.fallback(),
  );
  await openAdminPage(page, '/stays?statusFilter=CHECKED_OUT', unexpected);
  await page.locator('#stay-memory-stay').click();
  const detail = page.locator('app-entity-detail-dialog');
  const memories = detail.getByRole('button', { name: 'Recuerdos', exact: true });
  await memories.click();
  const editor = page.getByRole('dialog', { name: 'Recuerdos de la estadía' });
  const summary = editor.locator('.stay-summary');
  const chooseVideo = editor.getByRole('button', { name: 'Elegir video' });
  await expect(summary).toHaveText(
    /Nube, Oliva, Tilo — Valentina Ríos — 5.*jun.*10:00.*9.*jun.*18:00/,
  );
  await expect(editor.locator('video')).toHaveCount(0);
  const viewport = page.viewportSize();
  for (const [width, height] of [
    [390, 844],
    [1366, 768],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(summary).toBeInViewport({ ratio: 1 });
    await expect(chooseVideo).toBeInViewport({ ratio: 1 });
    await expect(chooseVideo).toBeEnabled();
  }
  await page.setViewportSize(viewport);
  await inspect(page, 'stay-memory');
  await editor.getByRole('button', { name: 'Volver a la estadía' }).click();
  await expect(editor).toBeHidden();
  await expect(memories).toBeFocused();
  expect([...unexpected]).toEqual([]);
});

test('Return to the latest outstanding balance on the phone @gallery', async ({ page }) => {
  const unexpected = new Set();
  const stay = {
    stayId: 'mora',
    ownerId: 'ana',
    ownerName: 'Ana Ruiz',
    cats: ['Mora'],
    status: 'RESERVED',
    arrival: '2026-06-22T10:00:00',
    agreedAmount: '120000',
    started: false,
  };
  let paid = 30000;
  const reads = [];
  let release;
  const pending = new Promise((resolve) => (release = resolve));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/api/payments/outstanding?*', async (route) => {
    const request = route.request();
    reads.push(request.headers()['x-catworld-background'] === 'true');
    const balance = String(120000 - paid);
    if (reads.length === 2) await pending;
    await route.fulfill({
      json: {
        knownTotal: balance,
        pendingPriceCount: 0,
        stays: {
          items: [{ ...stay, paidAmount: String(paid), remainingAmount: balance }],
          page: 0,
          pageSize: 10,
          totalElements: 1,
          totalPages: 1,
        },
      },
    });
  });
  await openAdminPage(page, '/payments?month=2026-06&tab=outstanding', unexpected);
  const total = page.locator('[data-practice="payments-outstanding-total"]');
  const balance = page.locator('.payment-results .row-total');
  const action = page.locator('#outstanding-payment-mora');
  await expect(balance).toContainText('90.000');
  await action.focus();
  paid += 40000; // Received on another device while this view was away.
  try {
    await returnToTab(page);
    await expect(balance).not.toContainText('90.000');
    await expect(total).not.toContainText('90.000');
    await expect(action).toBeFocused();
  } finally {
    release();
  }
  await expect(balance).toContainText('50.000');
  await expect(total).toContainText('50.000');
  await expect(action).toBeFocused();
  expect(reads).toEqual([false, true]);
  await total.evaluate((element) =>
    element.scrollIntoView({ block: 'start', behavior: 'instant' }),
  );
  await inspect(page, 'outstanding-balance');
  expect([...unexpected]).toEqual([]);
});

test('Review a rejected payment after the balance changes @gallery', async ({ page }) => {
  const unexpected = new Set();
  const stay = {
    stayId: 'sample-stay',
    ownerId: 'sample-owner',
    ownerName: 'Familia Ficticia de la Prueba',
    catIds: ['sample-cat'],
    cats: [{ catId: 'sample-cat', name: 'Nube' }],
    status: 'RESERVED',
    startAt: '2026-06-22T10:00:00',
    endAt: '2026-06-25T18:00:00',
    agreedAmount: '80000',
    originalAgreedAmount: '80000',
    totalPaid: '50000',
    remainingAmount: '30000',
    pricePending: false,
    payments: [
      {
        paymentId: 'sample-payment',
        amount: '50000',
        paymentDate: '2026-06-10',
        state: 'ACTIVE',
        note: 'Seña ficticia',
        registeredByUsername: 'layout-operator',
        registeredAt: '2026-06-10T12:00:00',
      },
    ],
  };
  let requests = 0;
  let corrected = false;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/api/stays/sample-stay', async (route) => {
    await route.fulfill({
      json: corrected ? { ...stay, agreedAmount: '60000', remainingAmount: '10000' } : stay,
    });
  });
  await page.route('**/api/stays/sample-stay/payments', async (route) => {
    requests++;
    expect(route.request().postDataJSON()).toEqual({
      amount: '25000',
      paymentDate: '2026-06-15',
      note: 'Pago ficticio en preparación',
    });
    corrected = true;
    await route.fulfill({ status: 409, json: { message: 'Payment exceeds remaining balance' } });
  });
  await openAdminPage(page, '/stays/sample-stay/pricing', unexpected);
  const register = page.locator('[data-payment-action="register"]');
  await register.waitFor();
  // Retrying a click during the entrance can scroll the page to a different
  // alignment. The dialog then locks that offset behind every gallery view.
  await page.waitForFunction(
    () =>
      !document
        .querySelector('.app-main')
        ?.getAnimations()
        .some(({ pending, playState }) => pending || playState === 'running'),
    undefined,
    { timeout: 2000 },
  );
  await register.click();
  const dialog = page.locator('app-payment-action-dialog');
  await dialog.locator('[name=paymentAmount]').fill('25000');
  await dialog.locator('[name=paymentNote]').fill('Pago ficticio en preparación');
  const date = dialog.locator('[data-practice=payment-date]');
  await date.locator('[data-part=day]').fill('15');
  await date.locator('[data-part=month]').fill('06');
  await date.locator('[data-part=year]').fill('2026');
  await dialog.locator('button[type=submit]').click();
  const balances = dialog.locator('[data-practice=payment-balances]');
  await expect(balances).toContainText('60.000');
  await expect(balances).toContainText('50.000');
  await expect(balances).toContainText('10.000');
  await expect(balances).not.toContainText('80.000');
  await expect(dialog.locator('button[type=submit]')).toBeDisabled();
  const review = dialog.getByRole('button', { name: /revisé los importes/i });
  await expect(review).toBeVisible();
  await expect(dialog.locator('[name=paymentAmount]')).toHaveValue('25000');
  await expect(dialog.locator('[name=paymentNote]')).toHaveValue('Pago ficticio en preparación');
  await expect(date.locator('input[type=date]')).toHaveValue('2026-06-15');
  const reason = dialog
    .locator('[role=alert] p')
    .filter({ hasText: 'El monto que ingresaste supera el saldo pendiente.' });
  await expect(reason).toHaveCount(1);
  // Check each rendered line by hit-testing it: a fixed dialog footer can cover text
  // even when its bounding box is inside the viewport and Playwright considers it visible.
  const unobscured = async () =>
    page.evaluate(() => {
      const dialog = document.querySelector('app-payment-action-dialog');
      const reason = [...dialog.querySelectorAll('[role=alert] p')].find((node) =>
        node.textContent.includes('El monto que ingresaste supera el saldo pendiente.'),
      );
      const review = [...dialog.querySelectorAll('button')].find((button) =>
        /revisé los importes/i.test(button.innerText),
      );
      const amounts = [...dialog.querySelectorAll('[data-practice=payment-balances] dd')];
      const checks = [reason, review, ...amounts];
      return checks.map((element) => {
        if (!element) return { text: 'missing', visible: false };
        const range = document.createRange();
        range.selectNodeContents(element);
        const rects = [...range.getClientRects()].filter((rect) => rect.width && rect.height);
        const visible =
          rects.length > 0 &&
          rects.every((rect) => {
            if (
              rect.left < 0 ||
              rect.right > innerWidth ||
              rect.top < 0 ||
              rect.bottom > innerHeight
            )
              return false;
            return [0.1, 0.5, 0.9].every((fraction) => {
              const hit = document.elementFromPoint(
                rect.left + rect.width * fraction,
                rect.top + rect.height / 2,
              );
              return hit && (element === hit || element.contains(hit));
            });
          });
        return { text: element.textContent.trim(), visible };
      });
    });
  const verifyCapture = async () => {
    const checks = await unobscured();
    expect(checks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          text: expect.stringContaining('El monto que ingresaste supera el saldo pendiente.'),
          visible: true,
        }),
      ]),
    );
    expect(checks.every(({ visible }) => visible)).toBe(true);
  };
  await inspect(page, 'payment-balance-rejection', verifyCapture);
  for (const [width, height] of [
    [1366, 768],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height });
    expect(
      (await unobscured()).every(({ visible }) => visible),
      'Visible at ' + width,
    ).toBe(true);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  expect(requests).toBe(1);
  await review.click();
  await expect(dialog.locator('button[type=submit]')).toBeEnabled();
  await dialog.locator('[name=paymentAmount]').fill('10000');
  await expect(dialog.locator('[name=paymentNote]')).toHaveValue('Pago ficticio en preparación');
  await expect(date.locator('input[type=date]')).toHaveValue('2026-06-15');
  expect(requests).toBe(1);
  expect([...unexpected]).toEqual([]);
});

test('Resolve a family change before approving a received form @gallery', async ({ page }) => {
  const unexpected = new Set();
  const item = {
    id: 'mora-review',
    ownerId: 'ana',
    ownerName: 'Ana Ruiz',
    catId: 'mora-cat',
    catName: 'Mora',
    submittedAt: '2026-06-15T14:10:00Z',
  };
  let submitted = false;
  await page.route('/api/cat-intake/review', (route) =>
    route.fulfill({ json: submitted ? [item] : [] }),
  );
  await page.route('/api/cat-intake/review/mora-review', (route) =>
    route.fulfill({
      json: {
        ...item,
        current: { color: 'Gris', careInstructions: 'Dejarle tiempo para que se acerque.' },
        proposed: {
          color: 'Gris con el pecho blanco',
          careInstructions:
            'Dejale la manta azul en la cucha. Con gente nueva se esconde, pero a la tarde se acerca si le ofrecés su juguete de tela.',
        },
        conflictFields: ['color'],
        unansweredRequestedFields: [],
        photos: [],
        catUpdatedAt: '2026-06-15T14:40:00Z',
        revision: 3,
      },
    }),
  );
  await openAdminPage(page, '/cat-intake', unexpected);
  const empty = page.getByText('No hay fichas pendientes.');
  await expect(empty).toBeVisible();
  submitted = true;
  await returnToTab(page);
  await expect(page.locator('[data-review-item="mora-review"]')).toBeVisible();
  await expect(empty).toHaveCount(0);
  await inspect(page, 'intake-inbox');
  await page.locator('[data-review-item="mora-review"]').click();
  const approve = page.getByRole('button', { name: 'Aprobar cambios' });
  await expect(approve).toBeDisabled();
  await approve.evaluate((button) =>
    button.scrollIntoView({ block: 'center', behavior: 'instant' }),
  );
  await inspect(page, 'intake-review');
  const choice = page.locator('select[name="decision-color"]');
  await page.locator('.pending-decision button').click();
  await expect(choice).toBeFocused();
  await expect(choice).toBeInViewport();
  await choice.selectOption('apply');
  await expect(approve).toBeEnabled();
  expect([...unexpected]).toEqual([]);
});

test('Family receives a request on a phone @gallery', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/*', (route) => {
    const { origin: host, pathname } = new URL(route.request().url());
    if (host !== origin) return route.abort();
    if (pathname === '/api/intake/request') {
      return route.fulfill({
        json: {
          cats: [
            {
              catId: 'sample-cat',
              fields: { name: 'Luna' },
              requestedFields: ['foodBrand', 'foodDetail', 'lastRabiesDate'],
            },
          ],
        },
      });
    }
    if (pathname === '/') return route.fulfill({ path: 'intake-site/index.html' });
    if (/^\/intake(\.es-AR)?\.(js|css)$|^\/selection-colors\.css$/.test(pathname)) {
      return route.fulfill({ path: 'intake-site' + pathname });
    }
    if (/^\/(fonts\/[\w-]+\.woff2|catworld-logo\.png|catworld-mark\.svg)$/.test(pathname)) {
      return route.fulfill({ path: 'public' + pathname });
    }
    return route.abort();
  });
  await openWhileLogoLoads(page, '/#token=fictional', page.locator('#intake [name="foodBrand"]'));
  await inspect(page, 'family-request');
});

test('Return to the previous guide field below the publication toolbar @gallery', async ({
  context,
  page,
}) => {
  const unexpected = new Set();
  await serveBuild(context, unexpected, { practiceEnabled: false });
  await page.setViewportSize({ width: 768, height: 600 });
  await page.route('/runtime-config.json', (route) =>
    route.fulfill({ json: { publicSiteEditing: true } }),
  );
  await page.route('/api/admin/public-site', (route) =>
    route.fulfill({
      headers: { 'X-Guide-Revision': 'editor-fixture' },
      json: {
        descriptor: 'Guardería felina en Mar del Plata',
        introduction: 'Bienvenidos a Cat World',
        placeTitle: 'Conocé el lugar',
        placeDescription: 'Habitaciones con sol',
        photos: [],
      },
    }),
  );
  await page.goto('/login');
  await signIn(page);
  await page.getByRole('button', { name: 'Explorar por mi cuenta' }).click();
  await page.goto('/web-publica');
  const welcome = page.locator('#public-site-introduction');
  const description = page.locator('#public-site-descriptor');
  await welcome.fill('Melina te da la bienvenida a Cat World.');
  await welcome.evaluate((field) => field.scrollIntoView({ block: 'start' }));
  await page.keyboard.press('Shift+Tab');
  await expect(description).toBeFocused();
  await inspect(page, 'guide-editor-return');
  const toolbar = await page.locator('.editor-toolbar').boundingBox();
  const field = await description.boundingBox();
  expect(field.y).toBeGreaterThanOrEqual(toolbar.y + toolbar.height);

  // Press the visible edge of a partly obscured header and hold across a frame.
  const opening = page.locator('.opening-header');
  await opening.evaluate((header) => window.scrollBy(0, header.getBoundingClientRect().top - 12));
  const before = await opening.boundingBox();
  const bar = await page.locator('.editor-toolbar').boundingBox();
  const x = before.x + before.width / 2;
  const y = bar.y + bar.height + 4;
  expect(y).toBeLessThan(before.y + before.height);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  const pressed = await opening.boundingBox();
  const stillOverHeader = await opening.evaluate(
    (header, point) => header.contains(document.elementFromPoint(point.x, point.y)),
    { x, y },
  );
  await page.mouse.up();
  expect(Math.abs(pressed.y - before.y)).toBeLessThan(1);
  expect(stillOverHeader).toBe(true);
  await expect(opening).toHaveAttribute('aria-expanded', 'false');
  expect([...unexpected]).toEqual([]);
});

function splitGuideWords(element) {
  const text = element.firstChild;
  const range = document.createRange();
  // Keep the external-link arrow with the word it follows.
  return [...text.data.matchAll(/\S+(?:\s+↗)?/g)]
    .filter(({ index, 0: word }) => {
      range.setStart(text, index);
      range.setEnd(text, index + word.length);
      return range.getClientRects().length > 1;
    })
    .map(([word]) => word);
}

test('Guide appearance and shared section @gallery', async ({ page }) => {
  await serveGuide(page);
  // Keep the actual gallery and sandbox while replacing the provider transport.
  // The guide CSP blocks external scripts and frames even if routing misses them.
  await page.route(
    (url) => url.origin === origin && url.pathname === '/',
    (route) =>
      route.fulfill({
        path: '../public-site/index.html',
        headers: {
          'Content-Security-Policy': `script-src 'unsafe-inline' ${origin}; frame-src ${origin} data:`,
        },
      }),
  );
  await page.route('/memories.js', async (route) => {
    const source = await readFile(new URL('../public-site/memories.js', qaRoot), 'utf8');
    return route.fulfill({
      contentType: 'text/javascript',
      body: source.replaceAll('https://www.instagram.com', origin),
    });
  });
  const providerRequests = [];
  await page.route('/embed.js', (route) => {
    providerRequests.push(new URL(route.request().url()));
    return route.fulfill({
      contentType: 'text/javascript',
      body: `window.instgrm = { Embeds: { process() {
        const post = document.querySelector('blockquote.instagram-media');
        const frame = document.createElement('iframe');
        const url = new URL('${origin}/reel-player-fixture');
        url.searchParams.set('post', post.dataset.instgrmPermalink);
        url.searchParams.set('base', document.baseURI);
        url.searchParams.set('origin', self.origin);
        frame.src = url;
        post.replaceWith(frame);
      } } };`,
    });
  });
  await page.route('**/reel-player-fixture?*', (route) => {
    providerRequests.push(new URL(route.request().url()));
    return route.fulfill({ contentType: 'text/html', body: '<p>Reproductor de prueba</p>' });
  });
  const introduction = 'Bienvenidos a la guardería\nConocé cómo es una estadía en Cat World.';
  await page.route('**/published/site.json', (route) => route.fulfill({ json: { introduction } }));
  await page.goto('/?fixture=layout-query#la-guarderia');
  await page.locator('footer').waitFor();
  await inspect(page, 'guide');
  await page.setViewportSize({ width: 390, height: 844 });
  const splitWords = await page.locator('.welcome h1').evaluate(splitGuideWords);
  expect(splitWords, 'The illustration should leave room for ordinary words').toEqual([]);
  await page.getByRole('switch').click();
  await expect(page.getByRole('switch')).toBeChecked();
  await page.getByRole('link', { name: 'Llegada y retiro' }).click();
  await expect(page).toHaveURL(/#llegada-y-retiro$/);
  await inspect(page, 'guide-phone');

  const permalink = 'https://www.instagram.com/reel/fixture/';
  const items = ['Tarde de sol', 'Una visita', 'En el jardín'].map((title, index) => ({
    id: 'a14c3ce1-1965-498b-a310-03238b46a19' + index,
    title,
    permalink,
  }));
  const gallery = Promise.withResolvers();
  await page.route('**/published/memories.json', async (route) => {
    await gallery.promise;
    await route.fulfill({ json: { items } });
  });
  await page.route('**/published/memories/*.jpg', (route) =>
    route.fulfill({ path: 'public/catworld-logo.png' }),
  );
  await page.getByRole('link', { name: 'La guardería', exact: true }).click();
  const memory = page.getByRole('button', { name: 'Ver video · Tarde de sol' });
  await expect(page.getByRole('link', { name: /^Opiniones en Google Maps/ })).toHaveAttribute(
    'href',
    /^https:\/\/www\.google\.com\/maps\/place\//,
  );
  // The guide can be shared before its optional gallery arrives.
  const share = page.getByRole('button', { name: /^Compartir «/ });
  await share.focus();
  await expect(share).toBeInViewport({ ratio: 1 });
  const before = await share.boundingBox();
  gallery.resolve();
  await expect(memory).toBeVisible();
  await expect(share).toBeFocused();
  await expect(share).toBeInViewport({ ratio: 1 });
  expect(Math.abs((await share.boundingBox()).y - before.y)).toBeLessThan(2);
  await memory.scrollIntoViewIfNeeded();
  await expect(memory.locator('img')).toHaveJSProperty('complete', true);
  expect(providerRequests).toHaveLength(0);
  await memory.click();
  const dialog = page.getByRole('dialog', { name: 'Tarde de sol' });
  const player = dialog.locator('.memory-player');
  await expect(player).toBeVisible();
  await expect(
    player.contentFrame().frameLocator('iframe').getByText('Reproductor de prueba'),
  ).toBeVisible();
  expect(providerRequests.map(({ pathname }) => pathname)).toEqual([
    '/embed.js',
    '/reel-player-fixture',
  ]);
  const playerRequest = providerRequests[1];
  expect(playerRequest.searchParams.get('post')).toBe(permalink);
  expect(playerRequest.searchParams.get('origin')).toBe('null');
  expect(playerRequest.searchParams.get('base')).toBe('about:blank');
  const externalLink = dialog.getByRole('link');
  await expect(externalLink).toHaveAttribute('href', permalink);
  await expect(dialog.locator('img')).toBeVisible();
  const fontSize = (element) => parseFloat(getComputedStyle(element).fontSize);
  const normalSize = await externalLink.evaluate(fontSize);
  const largerText = await page.addStyleTag({ content: 'html { font-size: 200% !important }' });
  expect(await externalLink.evaluate(fontSize)).toBeGreaterThan(normalSize);
  expect(await externalLink.evaluate(splitGuideWords), 'Memory link with larger text').toEqual([]);
  await largerText.evaluate((style) => style.remove());
  await dialog.getByRole('button', { name: 'Cerrar recuerdo' }).click();
  await expect(page.locator('.memory-player')).toHaveCount(0);
  await expect(memory).toBeFocused();

  const next = page.getByRole('button', { name: 'Ver más recuerdos' });
  await next.focus();
  // Capture the first frame in which the forward arrow announces the end of the strip.
  await page.locator('.memory-strip').evaluate((strip) => {
    strip.addEventListener('scroll', () => {
      if (document.querySelector('.memory-next').getAttribute('aria-disabled') === 'true') {
        window.tabOrderAtEnd ??= [...strip.querySelectorAll('button')].map((item) => item.tabIndex);
      }
    });
  });
  await page.keyboard.press('Enter');
  await expect(next).toHaveAttribute('aria-disabled', 'true');
  await page.waitForFunction(() => window.tabOrderAtEnd);
  expect(await page.evaluate(() => window.tabOrderAtEnd)).toEqual([-1, 0, 0]);
  await page.keyboard.press('Tab');
  // Firefox also makes the scrolling list itself keyboard accessible.
  if (await page.locator('.memory-strip:focus').count()) await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Ver video · Una visita' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Ver video · En el jardín' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: /^Compartir «/ })).toBeFocused();
  expect(providerRequests).toHaveLength(2);
});

test('Guide sharing stays under the pointer while the first cover loads', async ({ page }) => {
  await serveGuide(page);
  await page.setViewportSize({ width: 390, height: 720 });
  const memory = {
    id: 'a14c3ce1-1965-498b-a310-03238b46a190',
    title: 'Tarde de sol',
    permalink: 'https://www.instagram.com/reel/fixture/',
  };
  const photo = Promise.withResolvers();
  await page.route('**/published/memories.json', (route) =>
    route.fulfill({ json: { items: [memory] } }),
  );
  await page.route('**/published/memories/*.jpg', async (route) => {
    await photo.promise;
    await route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="270" height="480"/>',
    });
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const cover = page.getByRole('button', { name: 'Ver video · Tarde de sol' }).locator('img');
  await expect(cover).toBeAttached();
  await page.evaluate(async () => {
    await document.fonts.ready;
    Object.defineProperty(navigator, 'share', { value: async () => (window.shared = true) });
  });
  const share = page.getByRole('button', { name: /^Compartir «/ });
  await share.hover();
  await page.mouse.down();
  photo.resolve();
  await cover.evaluate((img) => img.decode());
  await page.mouse.up();
  await expect.poll(() => page.evaluate(() => window.shared)).toBe(true);
});

for (const scrollAfterReturn of [false, true]) {
  const action = scrollAfterReturn ? 'respects a new scroll' : 'restores the saved position';
  test('Guide history ' + action + ' when memories load late', async ({ page }) => {
    await serveGuide(page);
    await page.route('/guide-preview/guide.js', (route) =>
      route.fulfill({ path: 'public/guide-preview/guide.js' }),
    );
    await page.setViewportSize({ width: 390, height: 720 });
    const items = Array.from({ length: 5 }, (_, index) => ({
      id: 'a14c3ce1-1965-498b-a310-03238b46a19' + index,
      title: 'Recuerdo de prueba ' + (index + 1),
      permalink: 'https://www.instagram.com/reel/fixture/',
    }));
    let loadGallery = Promise.resolve();
    await page.route('**/published/memories.json', async (route) => {
      await loadGallery;
      await route.fulfill({ json: { items } });
    });
    await page.route('**/published/memories/*.jpg', (route) =>
      route.fulfill({
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="270" height="480"/>',
      }),
    );

    await page.goto('/#que-llevar');
    await page.getByRole('link', { name: 'La guardería' }).click();
    const gallery = page.locator('.memories');
    const footer = page.locator('footer');
    const scrollY = () => page.evaluate(() => window.scrollY);
    await expect(gallery.getByRole('button', { name: /^Ver video/ })).toHaveCount(5);
    await page.evaluate(async () => {
      await document.fonts.ready;
      window.scrollTo(0, document.scrollingElement.scrollHeight);
    });
    const savedY = await scrollY();
    await expect(footer).toBeInViewport();

    await page.goBack();
    await expect(page).toHaveURL(/#que-llevar$/);
    const delayedGallery = Promise.withResolvers();
    loadGallery = delayedGallery.promise;
    const requestedGallery = page.waitForRequest('**/published/memories.json');
    await page.goForward();
    await requestedGallery;
    await expect(gallery).toHaveCount(0);
    await expect(footer).toBeInViewport();
    const limitedY = await scrollY();
    expect(limitedY).toBeGreaterThan(0);
    expect(limitedY).toBeLessThan(savedY);

    let expectedY = savedY;
    if (scrollAfterReturn) {
      await page.mouse.wheel(0, -160);
      await expect.poll(scrollY).toBeLessThan(limitedY);
      expectedY = await scrollY();
    }
    delayedGallery.resolve();
    await expect(gallery.getByRole('button', { name: /^Ver video/ })).toHaveCount(5);
    await expect.poll(scrollY).toBe(expectedY);
    if (!scrollAfterReturn) await expect(footer).toBeInViewport();
  });
}

test('Guide contact remains available after reading the instructions on a phone', async ({
  page,
}) => {
  await serveGuide(page);
  await page.route('/guide-preview/guide.js', (route) =>
    route.fulfill({ path: 'public/guide-preview/guide.js' }),
  );
  await page.route('/guide-preview/guide.css', (route) =>
    route.fulfill({ path: 'public/guide-preview/guide.css' }),
  );
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('/#que-llevar');
  const headerContact = page.locator('header a.contact');
  const readingContact = page.locator('main a.reading-contact');
  const destination = await headerContact.getAttribute('href');
  expect(destination).toMatch(/^https:\/\/wa\.me\//);

  for (const hash of ['#que-llevar', '#llegada-y-retiro']) {
    await page.goto('/' + hash);
    await expect(readingContact).toHaveAttribute('href', destination);
    await expect(readingContact).toHaveText(await headerContact.innerText());
    await page.evaluate(() => window.scrollTo(0, document.scrollingElement.scrollHeight));
    await expect(readingContact).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('button', { name: /^Compartir «/ })).toBeInViewport();
  }

  await page.getByRole('link', { name: 'La guardería' }).click();
  await expect(page.getByRole('link', { name: 'La guardería' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(readingContact).toHaveCount(0);
});

test('Guide preview shows the public contact row without providing a destination', async ({
  page,
}) => {
  await serveGuide(page);
  await page.route('/guide-preview/**', (route) =>
    route.fulfill({
      path: 'public/guide-preview/' + new URL(route.request().url()).pathname.split('/').pop(),
    }),
  );
  const guide = JSON.parse(await readFile(new URL('./public/guide-preview/defaults.json', qaRoot)));
  const content = {
    descriptor: 'Guardería felina en Mar del Plata',
    introduction: 'Bienvenidos a Cat World.',
    photos: [],
    guide,
  };
  await page.route('/published/site.json', (route) => route.fulfill({ json: content }));
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('/#que-llevar');
  const publicContact = page.locator('a.reading-contact');
  await expect(publicContact).toBeVisible();
  const label = await publicContact.innerText();
  const row = (action) =>
    action.evaluate(async (node) => {
      await document.fonts.ready;
      const rect = node.getBoundingClientRect();
      return {
        height: rect.height,
        gap: rect.top - node.previousElementSibling.getBoundingClientRect().bottom,
      };
    });
  const publishedRow = await row(publicContact);
  await page.evaluate(() => window.scrollTo(0, document.scrollingElement.scrollHeight));
  await page.screenshot({
    path: test.info().outputPath('publica-360.png'),
    animations: 'disabled',
  });

  await page.route('/editor-fixture', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<iframe title="Vista previa" width="360" height="640" style="border:0" src="/guide-preview/index.html"></iframe>',
    }),
  );
  await page.goto('/editor-fixture');
  const frame = page.frameLocator('iframe');
  await frame.getByRole('switch').waitFor();
  await page.evaluate((content) => {
    document
      .querySelector('iframe')
      .contentWindow.postMessage(
        { type: 'catworld-preview', tab: 'packing', content, media: {} },
        location.origin,
      );
  }, content);
  const previewContact = frame.locator('span.reading-contact');
  await expect(previewContact).toHaveText(label);
  expect(await row(previewContact)).toEqual(publishedRow);
  await expect(previewContact).toHaveJSProperty('tabIndex', -1);
  await expect(frame.locator('a.reading-contact, .reading-contact[href]')).toHaveCount(0);
  await frame
    .locator('body')
    .evaluate(() => window.scrollTo(0, document.scrollingElement.scrollHeight));
  await page.locator('iframe').screenshot({
    path: test.info().outputPath('vista-previa-360.png'),
    animations: 'disabled',
  });

  const outbound = [];
  page.on('request', (request) => {
    if (new URL(request.url()).origin !== origin) outbound.push(request.url());
  });
  const previewUrl = page.frame({ url: /guide-preview\/index\.html#que-llevar$/ })?.url();
  expect(previewUrl).toBeTruthy();
  await previewContact.click();
  expect(page.frames().map((entry) => entry.url())).toContain(previewUrl);
  expect(outbound).toEqual([]);
});

test('Guide contact and album during a cold mobile visit', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await serveGuide(page);
  const ids = Array.from(
    { length: 5 },
    (_, i) => `00000000-0000-0000-0000-${String(i + 1).padStart(12, '0')}`,
  );
  const requested = [];
  await page.route('**/published/site.json', (route) =>
    route.fulfill({ json: { photos: ids.map((id) => ({ id, alt: 'Foto de prueba' })) } }),
  );
  await page.route('**/published/photos/*.jpg', (route) => {
    requested.push(new URL(route.request().url()).pathname);
    return route.fulfill({ path: '../scripts/demo/photos/01-orange-tabby-b-gallery.jpg' });
  });
  const guide = Promise.withResolvers();
  await page.route('**/guide-preview/guide.js', async (route) => {
    await guide.promise;
    await route.fallback();
  });
  const guideRequested = page.waitForRequest('**/guide-preview/guide.js');
  await page.goto('/', { waitUntil: 'commit' });
  await guideRequested;
  const placeholder = page.locator('[data-theme-placeholder]');
  await expect(placeholder).toHaveCSS('visibility', 'hidden');
  // The pending guide module can keep the document-wide fonts.ready unresolved.
  await page.evaluate(async () => {
    await Promise.all([...document.fonts].map((face) => face.load()));
  });
  const contact = page.locator('.contact');
  const before = await contact.boundingBox();
  guide.resolve();
  await page.locator('footer').waitFor();
  const after = await contact.boundingBox();
  expect(after.x).toBeCloseTo(before.x, 0);

  const primary = page.locator('.album img').first();
  const secondary = page.locator('.album-secondary img');
  await expect.poll(() => primary.evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
  expect(requested).toEqual([`/published/photos/${ids[0]}.jpg`]);
  await expect(secondary).toBeHidden();

  await page.setViewportSize({ width: 1366, height: 844 });
  await expect(secondary).toBeVisible();
  await expect.poll(() => secondary.evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
  expect(requested).toEqual([`/published/photos/${ids[0]}.jpg`, `/published/photos/${ids[1]}.jpg`]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: /Ver las 5 fotos/ }).click();
  await expect(page.getByRole('dialog')).toContainText('2 de 5');
});

test('Guide welcome and contact remain available without published content or JavaScript', async ({
  browser,
  page,
}) => {
  const noScript = await browser.newContext({
    baseURL: origin,
    viewport: { width: 390, height: 844 },
    javaScriptEnabled: false,
  });
  const fallback = await noScript.newPage();
  await serveGuide(fallback);
  await fallback.goto('/');
  await expect(fallback.locator('h1')).toContainText('Hola, soy Melina.');
  await expect(fallback.locator('.gallery h2')).toHaveText('Conocé el lugar');
  await expect(fallback.locator('.contact')).toHaveAttribute('href', /^https:\/\/wa\.me\//);
  await noScript.close();

  await serveGuide(page);
  await page.route('**/published/site.json', (route) => route.fulfill({ status: 503 }));
  await page.goto('/');
  await page.locator('footer').waitFor();
  await expect(page.locator('h1')).toContainText('Hola, soy Melina.');
  await expect(page.locator('.gallery h2')).toHaveText('Conocé el lugar');
  await expect(page.locator('.contact')).toHaveAttribute('href', /^https:\/\/wa\.me\//);
});

test.describe('Short guided payment dialog', () => {
  test.use({ hasTouch: true });
  for (const motion of ['reduce', 'no-preference']) {
    test(`short guided payment correction ${motion} @short-payment`, async ({ context, page }) => {
      const unexpected = new Set();
      await serveBuild(context, unexpected);
      await page.clock.setSystemTime(new Date('2026-12-31T15:00:00Z'));
      await page.setViewportSize({ width: 375, height: 667 });
      await page.emulateMedia({ reducedMotion: motion });
      const scenario = {
        ownerId: 'owner',
        ownerName: 'Ana Ruiz',
        catId: 'cat',
        catName: 'Luna',
        stayId: 'practice-stay',
        arrivalDate: '2027-03-11',
        departureDate: '2027-03-14',
        depositAmount: '20000',
        agreedAmount: '60000',
        remainingAmount: '40000',
        month: '2026-12',
        outstandingStayId: 'other',
        historyStayId: 'other',
      };
      const stay = {
        id: 'practice-stay',
        stayId: 'practice-stay',
        status: 'RESERVED',
        ownerId: 'owner',
        ownerName: 'Ana Ruiz',
        catIds: ['cat'],
        cats: [{ id: 'cat', catId: 'cat', name: 'Luna' }],
        startAt: '2027-03-11T11:00:00',
        endAt: '2027-03-14T18:00:00',
        agreedAmount: null,
        totalPaid: '0',
        remainingAmount: null,
        payments: [],
        pricePending: true,
        firstPricePending: true,
      };
      const submissions = [];
      const response = Promise.withResolvers();
      await page.route(
        (url) => url.pathname === '/api/stays/practice-stay/payments',
        async (route) => {
          submissions.push(route.request().postDataJSON());
          await response.promise;
          await route.fulfill({
            status: 201,
            json: {
              ...stay,
              totalPaid: '20000',
              payments: [
                {
                  paymentId: 'payment',
                  amount: '20000',
                  paymentDate: '2026-12-31',
                  state: 'ACTIVE',
                },
              ],
            },
          });
        },
      );
      await page.route('/api/practice/runs', (route) =>
        route.fulfill({ status: 201, json: { handle: 'layout-practice' } }),
      );
      await page.route(
        (url) => url.pathname === '/api/practice/runs/current/scenario',
        (route) => route.fulfill({ json: scenario }),
      );
      await page.route(/\/api\/stays\/(sample-stay|practice-stay)(\?.*)?$/, (route) =>
        route.fulfill({ json: stay }),
      );
      await page.goto('/login');
      await signIn(page);
      await page.locator('button[aria-describedby=practice-work-data]').tap();
      await page.locator('.fc-daygrid-day').first().waitFor();
      await page.goto('/stays/sample-stay/pricing');
      await page.locator('.help-entry').tap();
      await page.getByText('Practicar esta sección', { exact: true }).tap();
      const card = page.locator('.practice-stage-card');
      const step = (key) => page.locator(`[data-practice="${key}"].driver-active-element`);
      const pointWhenStable = async (control) => {
        let last;
        let point;
        await expect
          .poll(
            async () => {
              point = await control.evaluate((element) => {
                const box = element.getBoundingClientRect();
                const x = box.x + box.width / 2;
                const y = box.y + box.height / 2;
                return { x, y, receives: element.contains(document.elementFromPoint(x, y)) };
              });
              const stable =
                last && Math.abs(last.x - point.x) < 1 && Math.abs(last.y - point.y) < 1;
              last = point;
              return !!stable && point.receives;
            },
            { intervals: [100, 100, 250] },
          )
          .toBe(true);
        return point;
      };
      await expect(card).toContainText('Una seña con el precio pendiente');
      await card.getByRole('button', { name: 'Continuar', exact: true }).tap();
      await step('register-payment').tap();
      const amount = step('payment-amount').locator('input');
      await expect(amount).toBeVisible();
      await amount.fill('2000');
      await expect(amount).toBeFocused();
      await page.setViewportSize({ width: 375, height: 350 });
      await expect(amount).toBeFocused();
      expect(await page.evaluate(() => matchMedia('(max-height: 420px)').matches)).toBe(true);
      await pointWhenStable(amount);
      await amount.fill('20000');
      const day = step('payment-date').locator('[data-part=day]');
      const datePoint = await pointWhenStable(day);
      await page.touchscreen.tap(datePoint.x, datePoint.y);
      await page.keyboard.type('31122026');
      await expect(page.locator('[data-practice=payment-date] input[type=date]')).toHaveValue(
        '2026-12-31',
      );
      const submit = await pointWhenStable(step('submit-payment'));
      await page.touchscreen.tap(submit.x, submit.y);
      await expect
        .poll(() => submissions)
        .toEqual([{ amount: '20000', paymentDate: '2026-12-31', note: null }]);
      try {
        const saving = page.locator('[data-practice=submit-payment]');
        await expect(saving).toHaveText(/Guardando/);
        const box = await saving.boundingBox();
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.y + box.height).toBeLessThanOrEqual(350);
      } finally {
        response.resolve();
      }
      await expect(page.locator('app-payment-action-dialog')).toHaveCount(0);
      expect(submissions).toHaveLength(1);
    });
  }
});
