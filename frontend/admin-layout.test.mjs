import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { chromium, firefox, webkit } from 'playwright-core';
import {
  build,
  checkActionRows,
  checkAdjustedQuote,
  editRoundedQuote,
  origin,
  serveBuild,
  serveGuide,
  signIn,
} from './layout-fixtures.mjs';

const browserName = process.env.CATWORLD_LAYOUT_BROWSER;
const engine = browserName === 'webkit' ? webkit : browserName === 'firefox' ? firefox : chromium;

const calendarPath = '/calendar';
const bookingPath = '/stays/new';

test(
  'Password forms keep labels and actions readable on phones',
  { timeout: 60_000 },
  async (t) => {
    const browser = await launchLayoutBrowser(t);
    for (const path of ['/login/recover', '/login/reset-password#fixture', '/settings/password']) {
      const context = await browser.newContext({
        baseURL: origin,
        viewport: { width: 390, height: 844 },
        reducedMotion: 'reduce',
        locale: 'es-AR',
        serviceWorkers: 'block',
      });
      await serveBuild(context, new Set(), { practiceEnabled: false });
      if (path === '/settings/password') {
        await context.route('**/api/auth/session', (route) =>
          route.fulfill({
            json: {
              user: { accountId: 'fixture', username: 'sample', role: 'ADMIN' },
              csrfToken: 'fixture',
            },
          }),
        );
      }
      const page = await context.newPage();
      await page.goto(path);
      const form = page.locator('form');
      await form.locator('button[type="submit"]').waitFor();
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      for (const width of [195, 320, 390]) {
        await page.setViewportSize({ width, height: 844 });
        await page.goto('about:blank');
        await page.goto(path);
        await form.locator('button[type="submit"]').waitFor();
        await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 300)));
        for (const state of ['initial', 'error', 'corrected']) {
          if (state === 'error') await form.locator('button[type="submit"]').click();
          if (state === 'corrected') {
            for (const input of await form
              .locator('input:not([type="hidden"]):not([hidden])')
              .all()) {
              await input.fill('synthetic sample value');
            }
          }
          await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 300)));
          const layout = await form.evaluate((element) => {
            const formBox = element.getBoundingClientRect();
            const labels = [...element.querySelectorAll('mat-label')].map((label) => {
              const range = document.createRange();
              range.selectNodeContents(label);
              const text = range.getBoundingClientRect();
              const field = label.closest('mat-form-field');
              const fieldBox = field.getBoundingClientRect();
              const suffix = field.querySelector('[matIconSuffix]')?.getBoundingClientRect();
              const floating = label.closest('.mdc-floating-label').getBoundingClientRect();
              return {
                text: label.textContent.trim(),
                right: text.right,
                bottom: text.bottom,
                fieldRight: fieldBox.right,
                labelRight: floating.right,
                suffixTop: suffix?.top,
                suffixLeft: suffix?.left,
              };
            });
            const actions = [...element.querySelectorAll('button[type="submit"], a')].map(
              (action) => {
                const box = action.getBoundingClientRect();
                return {
                  left: box.left,
                  right: box.right,
                  top: box.top,
                  height: box.height,
                  scrollWidth: action.scrollWidth,
                  clientWidth: action.clientWidth,
                };
              },
            );
            const feedback = [...element.querySelectorAll('mat-error, mat-hint')].map((message) => {
              const box = message.getBoundingClientRect();
              return {
                bottom: box.bottom,
                fieldBottom: message.closest('mat-form-field').getBoundingClientRect().bottom,
                scrollWidth: message.scrollWidth,
                clientWidth: message.clientWidth,
              };
            });
            return {
              left: formBox.left,
              right: formBox.right,
              labels,
              actions,
              feedback,
              errors: element.querySelectorAll('mat-error').length,
            };
          });
          if (state === 'error')
            assert.ok(layout.errors > 0, `${path}: expected validation feedback`);
          if (state === 'corrected')
            assert.equal(layout.errors, 0, `${path}: correction cleared feedback`);
          for (const label of layout.labels) {
            assert.ok(
              label.right <= Math.min(label.fieldRight, label.labelRight) + 1,
              `${path} ${width}px ${state}: clipped label ${label.text}`,
            );
            if (label.suffixTop !== undefined)
              assert.ok(
                label.bottom <= label.suffixTop + 1 || label.right <= label.suffixLeft + 1,
                `${path} ${width}px ${state}: label overlaps the password control: ${JSON.stringify(label)}`,
              );
          }
          for (const action of layout.actions)
            assert.ok(
              action.left >= layout.left - 1 &&
                action.right <= layout.right + 1 &&
                action.height >= 44 &&
                action.scrollWidth <= action.clientWidth + 1,
              `${path} ${width}px ${state}: action does not fit its form`,
            );
          if (layout.actions.length === 2) {
            const [first, second] = layout.actions;
            assert.ok(
              Math.abs(first.right - first.left - (second.right - second.left)) <= 1,
              `${path} ${width}px ${state}: paired actions have unequal widths`,
            );
            if (Math.abs(first.top - second.top) > 1) {
              assert.ok(
                Math.abs(first.left - layout.left) <= 1 &&
                  Math.abs(first.right - layout.right) <= 1,
                `${path} ${width}px ${state}: wrapped actions do not fill the form`,
              );
            }
          }
          for (const message of layout.feedback)
            assert.ok(
              message.bottom <= message.fieldBottom + 1 &&
                message.scrollWidth <= message.clientWidth + 1,
              `${path} ${width}px ${state}: feedback is clipped`,
            );
        }
      }
      await context.close();
    }
  },
);

test('Navigation, stays and catalog actions reflow', { timeout: 60_000 }, async (t) => {
  const browser = await launchLayoutBrowser(t);
  const context = await browser.newContext({
    baseURL: origin,
    viewport: { width: 1366, height: 320 },
    reducedMotion: 'reduce',
    colorScheme: 'light',
    locale: 'es-AR',
    timezoneId: 'America/Argentina/Buenos_Aires',
    serviceWorkers: 'block',
  });
  const unexpectedApi = new Set();
  await serveBuild(context, unexpectedApi);
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  await page.clock.setFixedTime(new Date('2026-06-15T15:00:00Z'));

  await page.goto('/login');
  await signIn(page);
  await page.getByRole('dialog').locator('button[aria-describedby="practice-work-data"]').click();
  await page.waitForURL((url) => url.pathname === calendarPath);
  for (const direction of ['prev', 'next', 'today']) {
    const control = page.locator(`[data-calendar-navigation="${direction}"]`);
    await checkPointerTarget(control, `Calendar: ${direction}`);
  }
  const desktop = page.viewportSize();
  await page.setViewportSize({ width: 320, height: 270 });
  await page.locator('.sidebar .app-brand').waitFor({ state: 'detached' });
  const dismiss = page.getByRole('button', { name: 'Entendido', exact: true });
  await dismiss.scrollIntoViewIfNeeded();
  await dismiss.press('Enter');
  await dismiss.waitFor({ state: 'hidden' });
  const help = page.getByRole('button', { name: 'Ayuda', exact: true });
  assert.ok(await help.evaluate((button) => button === document.activeElement));
  await checkPointerTarget(help, 'Help after dismissing the reminder');
  await page.setViewportSize(desktop);
  await page.locator('.logout-button').click();
  await page.waitForURL((url) => url.pathname === '/login');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  // A declared duration alone does not guarantee a matching compiled keyframe.
  await page.evaluate(() => {
    document.addEventListener('animationstart', (event) => {
      if (event.target.matches('main') && event.animationName.includes('administration-content')) {
        window.calendarEntryStarted = true;
      }
    });
  });
  await signIn(page);
  await page.waitForURL((url) => url.pathname === calendarPath);
  await page.waitForFunction(() => window.calendarEntryStarted);
  await page.emulateMedia({ reducedMotion: 'reduce' });

  const sidebar = page.locator('aside').filter({
    has: page.locator(`[data-practice="nav:${calendarPath}"]`),
  });
  const toggle = sidebar.getByRole('button').and(page.locator('.collapse-button'));
  const expandedSidebar = sidebar.and(page.locator('aside:not(.compact)'));
  const compactSidebar = sidebar.and(page.locator('aside.compact'));
  const firstItem = sidebar.getByRole('navigation').getByRole('link').first();
  const newBooking = page.locator(`main a:is([href="${bookingPath}"], [href^="${bookingPath}?"])`);

  for (const expanded of [true, false]) {
    const state = expanded ? 'expanded' : 'compact';
    await newBooking.click();
    await page.waitForURL((url) => url.pathname === bookingPath);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const sidebarBeforeClick = expanded ? expandedSidebar : compactSidebar;
    await sidebarBeforeClick.waitFor();
    assert.equal(
      await firstItem.getAttribute('href'),
      calendarPath,
      `${state}: first menu destination`,
    );
    await checkSidebar(toggle, firstItem, state);

    await firstItem.click();
    await page.waitForURL((url) => url.pathname === calendarPath);
    assert.equal(
      await firstItem.getAttribute('aria-current'),
      'page',
      `${state}: Calendar activated`,
    );
    await toggle.click();
    const sidebarAfterClick = expanded ? compactSidebar : expandedSidebar;
    await sidebarAfterClick.waitFor();
    t.diagnostic(`${state}: Calendar and the sidebar toggle both responded to a click`);
  }

  await newBooking.click();
  await page.waitForURL((url) => url.pathname === bookingPath);
  // The pending-price content must be rendered before its row can be measured.
  await page.locator('.pricing-panel-heading h3').waitFor({ state: 'visible' });
  await page.locator('.pricing-panel > button').waitFor({ state: 'visible' });
  const row = page.locator('.date-transfer-row');
  await checkBookingRow(row, desktop.width);
  const deposit = page.locator('[name="depositAmount"]');
  const initialDeposit = await deposit.boundingBox();
  const price = await page.locator('.pricing-panel').boundingBox();
  assert.ok(
    initialDeposit.y < price.y + price.height && price.y < initialDeposit.y + initialDeposit.height,
    'Pending price and deposit should share a row on desktop',
  );
  await row.locator('mat-checkbox label').click();
  assert.ok(await row.getByRole('checkbox').isChecked(), 'Transfer options expanded');
  await deposit.fill('50000');
  await page.locator('.deposit-fields app-temporal-picker').waitFor();
  assert.ok(
    Math.abs(initialDeposit.x - (await deposit.boundingBox()).x) <= 1,
    'Showing the deposit date should keep the amount anchored while typing',
  );
  for (const width of [1366, 390, 195]) {
    await page.setViewportSize({ width, height: 844 });
    await row.scrollIntoViewIfNeeded();
    await checkBookingRow(row, width);
    await checkActionRows(page.locator('.create-page-actions--bottom'));
    await checkContents(page.locator('.stay-form'), width);
  }

  await page.addInitScript(() => {
    localStorage.setItem('catworld.reading-preferences', '{"size":"larger","font":"default"}');
  });
  await page.setViewportSize({ width: 320, height: 680 });
  await page.goto('/stays/sample-stay/pricing');
  await page.getByText('Traslado programado', { exact: true }).waitFor();
  for (const width of [1366, 920, 390, 320]) {
    await page.setViewportSize({ width, height: 680 });
    await checkFilledRows(page.locator('.stay-identity, app-captured-quote-breakdown dl'), width);
  }
  await page.setViewportSize({ width: 320, height: 320 });
  await page.route('/api/stays/quote-preview', (route) =>
    route.fulfill({ json: { total: '180000' } }),
  );
  await page.route('/api/stays/sample-stay/agreed-amount', (route) => {
    assert.equal(route.request().postDataJSON().agreedAmount, '40000');
    return route.fulfill({
      status: 409,
      // The backend sends an unquoted text body with this content type.
      contentType: 'application/json',
      body: 'Agreed amount cannot be lower than active payments',
    });
  });
  await page.locator('[data-pricing-action="correct-agreement"]').click();
  const correction = page.getByRole('dialog');
  await correction.locator('[name="agreedAmount"]').fill('40000');
  await correction.locator('[name="correctionReason"]').fill('Importe acordado por teléfono');
  await correction.locator('button[type="submit"]').click();
  const correctionError = correction.locator('[data-practice="agreement-form-error"]');
  await correctionError
    .getByRole('alert')
    .getByText('El precio acordado quedaría por debajo del total pagado.')
    .waitFor();
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  const errorState = await correctionError.evaluate((node) => {
    const text = node.querySelector('[role="alert"]') ?? node;
    const rect = text.getBoundingClientRect();
    const content = node.closest('mat-dialog-content').getBoundingClientRect();
    return {
      focused: node.contains(document.activeElement),
      readable:
        rect.top >= Math.max(0, content.top) - 1 &&
        rect.bottom <= Math.min(innerHeight, content.bottom) + 1 &&
        text.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)),
    };
  });
  assert.ok(
    errorState.focused && errorState.readable,
    `Correction rejection must receive focus and be readable: ${JSON.stringify(errorState)}`,
  );
  await page.keyboard.press('Escape');
  await correction.waitFor({ state: 'hidden' });
  await page.setViewportSize({ width: 320, height: 680 });

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.locator('[data-practice="register-payment"]').click();
  const dialog = page.getByRole('dialog');
  const amount = dialog.locator('[name="paymentAmount"]');
  const day = dialog.locator('input[data-part="day"]');
  await amount.fill('60000');
  await page.keyboard.press('Tab');
  await page.keyboard.press('1');
  // Keep typing without refocusing the field after the opening animation.
  await page.locator('mat-dialog-container.mdc-dialog--open:not(.mdc-dialog--opening)').waitFor();
  await page.keyboard.press('5');
  assert.equal(
    await amount.inputValue(),
    '60000',
    'A date digit must not reach the payment amount',
  );
  assert.equal(await day.inputValue(), '15');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const month = dialog.locator('input[data-part="month"]');
  await month.click();
  await page.setViewportSize({ width: 680, height: 320 });
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  assert.ok(await month.evaluate((input) => document.activeElement === input));
  await checkPointerTarget(month, 'Active payment month after rotation');
  await dialog.locator('[name="paymentNote"]').fill('Transferencia de la familia');
  for (const width of [195, 390, 1366]) {
    await page.setViewportSize({ width, height: 844 });
    await checkContents(dialog.locator('mat-dialog-content'), width);
  }
  await page.route('/api/cat-profile-options', (route) =>
    route.fulfill({ json: { breed: [], foodBrand: [], litterDetail: [] } }),
  );
  await page.goto('/cats/new');
  const label = 'Alimento para gatos adultos con sensibilidad digestiva';
  await page.locator('input[name="foodBrand"]').fill(label);
  const publish = page.getByRole('button', { name: label });
  await publish.waitFor();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  for (const width of [1024, 768, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await publish.scrollIntoViewIfNeeded();
    const inset = await publish.evaluate((button) => {
      const area = button.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(button.querySelector('.mdc-button__label'));
      const text = range.getBoundingClientRect();
      return Math.min(text.top - area.top, area.bottom - text.bottom);
    });
    assert.ok(inset > 1, `Catalog label meets its border at ${width}px, inset ${inset}`);
  }
  assert.deepEqual([...unexpectedApi], [], 'Unexpected API requests in the layout fixture');
});

test('Form actions stay with their fields and results as the working space changes', async (t) => {
  const browser = await launchLayoutBrowser(t);
  const page = await browser.newPage({
    baseURL: origin,
    viewport: { width: 1366, height: 768 },
    hasTouch: true,
    reducedMotion: 'reduce',
    locale: 'es-AR',
    timezoneId: 'America/Argentina/Buenos_Aires',
    serviceWorkers: 'block',
  });
  await checkAdjustedQuote(page);

  // Use a width where the two suggestion labels may take different numbers of lines.
  await page.setViewportSize({ width: 320, height: 844 });
  const action = await editRoundedQuote(page);
  await page.evaluate(() => (window.copiedQuote = null));
  assert.ok(await action.isEnabled(), 'The current field must not trap a touch on the next action');
  await action.tap({ trial: true });
  const before = await action.boundingBox();
  const calculation = Promise.withResolvers();
  await page.route('/api/stays/quote-preview', async (route) => {
    await calculation.promise;
    await route.fallback();
  });
  const status = page.locator('.quote-copy-status');
  const copy = page.getByRole('button', { name: 'Copiar cotización', exact: true });
  const checkPosition = async () => {
    const box = await copy.boundingBox();
    assert.ok(
      Math.abs(box.y - before.y) < 1,
      `Updating the amount moved the copy action from y=${before.y} to y=${box.y}`,
    );
    assert.equal(await page.evaluate(() => window.copiedQuote), null);
  };
  try {
    await action.tap();
    await status.filter({ hasText: /Calculando/ }).waitFor();
    await checkPosition();
  } finally {
    calculation.resolve();
  }
  await page.locator('.quote-total-value strong').filter({ hasText: '155.000' }).waitFor();
  await status.filter({ hasText: /actualizado.*Copiar/i }).waitFor();
  await checkPosition();
  await copy.tap();
  await page.getByText('Cotización copiada.', { exact: true }).waitFor();
  assert.match(await page.evaluate(() => window.copiedQuote), /155\.000$/);

  for (const path of ['/owners/new', '/cats/new', '/vets/new']) {
    await page.goto(path);
    const actions = page.locator('.create-page-actions--bottom');
    await actions.waitFor();
    assert.equal(await actions.getByRole('button').count(), 2, path);
    for (const width of [1366, 390, 320]) {
      await page.setViewportSize({ width, height: 768 });
      await checkActionRows(actions);
    }
  }
});

test('Booking date segments receive clicks and taps below the floating label', async (t) => {
  const browser = await launchLayoutBrowser(t);
  const context = await browser.newContext({
    baseURL: origin,
    viewport: { width: 390, height: 844 },
    isMobile: engine !== firefox,
    hasTouch: true,
    reducedMotion: 'reduce',
    locale: 'es-AR',
    timezoneId: 'America/Argentina/Buenos_Aires',
    serviceWorkers: 'block',
  });
  await context.addInitScript(() => {
    localStorage.setItem('catworld.language', 'es');
    localStorage.setItem('catworld.reading-preferences', '{"size":"larger","font":"default"}');
  });
  const unexpectedApi = new Set();
  await serveBuild(context, unexpectedApi, { practiceEnabled: false });
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date('2026-06-15T15:00:00Z'));
  await page.goto('/login?returnUrl=%2Fstays%2Fnew');
  await signIn(page);
  await page.waitForURL((url) => url.pathname === bookingPath);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));

  const dates = page.locator('.date-transfer-row .dates mat-form-field');
  for (const [index, touch] of [false, true].entries()) {
    const field = dates.nth(index);
    const month = field.locator('input[data-part="month"]');
    const day = field.locator('input[data-part="day"]');
    const initialDay = await day.inputValue();
    await month.scrollIntoViewIfNeeded();
    const box = await month.boundingBox();
    assert.ok(box);
    const x = box.x + box.width / 2;
    const y = box.y + 2;
    if (touch) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
    assert.ok(
      await month.evaluate((input) => document.activeElement === input),
      `${touch ? 'Tap' : 'Click'} on the upper edge of Month in date ${index + 1} focuses Month`,
    );
    await page.keyboard.type('07');
    assert.equal(await month.inputValue(), '07');
    assert.equal(await day.inputValue(), initialDay);
    assert.match(await field.locator('input[hidden]').inputValue(), /^\d{4}-07-\d{2}T/);
  }
  assert.deepEqual([...unexpectedApi], []);
});

test('Calendar keyboard focus stays visible beneath the sticky month', async (t) => {
  const browser = await launchLayoutBrowser(t);
  const context = await browser.newContext({
    baseURL: origin,
    viewport: { width: 1366, height: 650 },
    reducedMotion: 'reduce',
    locale: 'es-AR',
    timezoneId: 'America/Argentina/Buenos_Aires',
    serviceWorkers: 'block',
  });
  await context.addInitScript(() =>
    localStorage.setItem('catworld.help.layout-operator.disabled', '1'),
  );
  const unexpectedApi = new Set();
  await serveBuild(context, unexpectedApi, {
    practiceEnabled: false,
    stays: [
      transferStay(
        'focus',
        ['Simón', 'Mancha'],
        '2026-06-01T10:00:00',
        '2026-06-25T18:30:00',
        false,
      ),
    ],
  });
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date('2026-06-15T15:00:00Z'));
  await page.goto('/login');
  await signIn(page);
  await page.waitForURL((url) => url.pathname === calendarPath);
  const start = page.locator('.fc-daygrid-day[data-date="2026-06-29"] .fc-daygrid-day-number');
  await start.focus();
  await page.waitForTimeout(300);

  const seen = new Set();
  const reached = new Set();
  for (const [key, steps] of [
    ['Shift+Tab', 55],
    ['Tab', 55],
  ]) {
    for (let i = 0; i < steps; i++) {
      await page.keyboard.press(key);
      await page.waitForTimeout(25);
      const state = await page.evaluate(() => {
        const element = document.activeElement;
        const date = element.closest('.fc-daygrid-day')?.getAttribute('data-date');
        if (!date) return { date };
        const rect = element.getBoundingClientRect();
        const hit = document.elementFromPoint(
          rect.left + rect.width / 2,
          rect.top + rect.height / 2,
        );
        return {
          date,
          kind: element.classList.contains('fc-daygrid-day-number') ? 'day' : 'stay',
          top: rect.top,
          bottom: rect.bottom,
          hit: Boolean(hit && (element.contains(hit) || hit.contains(element))),
        };
      });
      if (!state.date) continue;
      seen.add(state.kind);
      assert.ok(
        state.top >= 0 && state.bottom <= 650 && state.hit,
        `${key}: ${JSON.stringify(state)}`,
      );
      if (
        state.kind === 'day' &&
        ((key === 'Shift+Tab' && state.date === '2026-06-01') ||
          (key === 'Tab' && state.date === '2026-06-29'))
      ) {
        reached.add(key);
        break;
      }
    }
  }
  assert.deepEqual([...seen].sort(), ['day', 'stay']);
  assert.deepEqual([...reached].sort(), ['Shift+Tab', 'Tab']);
  assert.deepEqual([...unexpectedApi], []);
  await context.close();
});

test('Calendar markers keep the transfer direction and similar cat names visible', async (t) => {
  const browser = await launchLayoutBrowser(t);
  const context = await browser.newContext({
    baseURL: origin,
    viewport: { width: 390, height: 844 },
    isMobile: engine !== firefox,
    hasTouch: true,
    reducedMotion: 'reduce',
    locale: 'es-AR',
    timezoneId: 'America/Argentina/Buenos_Aires',
    serviceWorkers: 'block',
  });
  await context.addInitScript(() => {
    localStorage.setItem('catworld.language', 'es');
    localStorage.setItem('catworld.reading-preferences', '{"size":"larger","font":"default"}');
  });
  const unexpectedApi = new Set();
  await serveBuild(context, unexpectedApi, {
    practiceEnabled: false,
    stays: [
      transferStay(
        'leaving',
        ['Lunita', 'Milo'],
        '2026-06-13T10:00:00',
        '2026-06-15T14:15:00',
        false,
      ),
      transferStay(
        'arriving',
        ['Lunito', 'Mila'],
        '2026-06-15T15:10:00',
        '2026-06-17T18:00:00',
        true,
      ),
    ],
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  await page.clock.setFixedTime(new Date('2026-06-15T15:00:00Z'));
  await page.goto('/login?returnUrl=%2Fcalendar%3Fview%3Dentry-exit-markers');
  await signIn(page);
  await page.waitForURL((url) => url.pathname === calendarPath);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const day = page.locator('.fc-daygrid-day[data-date="2026-06-15"]');
  const arrival = day.getByRole('button', { name: /Traslado de llegada.*Lunito, Mila/ });
  const departure = day.getByRole('button', { name: /Traslado de salida.*Lunita, Milo/ });
  for (const [marker, side] of [
    [arrival, 'left'],
    [departure, 'right'],
  ]) {
    const geometry = await marker.evaluate((node) => {
      const { borderLeftWidth, borderRightWidth } = getComputedStyle(node);
      const name = node.querySelector('.stay-event__first-name');
      const icon = node.querySelector('.cw-transfer-icon');
      const { top } = name.getBoundingClientRect();
      return {
        leftStripe: parseFloat(borderLeftWidth),
        rightStripe: parseFloat(borderRightWidth),
        nameOverflow: name.scrollWidth - name.clientWidth,
        iconWidth: icon.getBoundingClientRect().width,
        iconAboveName: icon.getBoundingClientRect().bottom <= top,
      };
    });
    const detail = `Transfer marker on the ${side}: ${JSON.stringify(geometry)}`;
    assert.ok(geometry.nameOverflow <= 1, detail);
    assert.ok(geometry.iconWidth > 0 && geometry.iconAboveName, detail);
    const [active, inactive] =
      side === 'left'
        ? [geometry.leftStripe, geometry.rightStripe]
        : [geometry.rightStripe, geometry.leftStripe];
    assert.ok(active > 0 && inactive === 0, detail);
  }
  assert.deepEqual(
    [...unexpectedApi],
    [],
    'Unexpected API requests in the calendar layout fixture',
  );
});

test('Stay review leaves room above the floating date label', async (t) => {
  const browser = await launchLayoutBrowser(t);
  const page = await browser.newPage({
    baseURL: origin,
    viewport: { width: 320, height: 650 },
    reducedMotion: 'reduce',
    locale: 'es-AR',
    timezoneId: 'America/Argentina/Buenos_Aires',
    serviceWorkers: 'block',
  });
  page.setDefaultTimeout(7500);
  await page.addInitScript(() => {
    localStorage.setItem('catworld.language', 'es');
    localStorage.setItem('catworld.reading-preferences', '{"size":"larger","font":"default"}');
    localStorage.setItem('catworld.help.layout-operator.disabled', '1');
  });
  const stay = {
    ...transferStay('review-stay', ['Luna'], '2026-06-17T10:00:00', '2026-06-21T18:00:00', true),
    id: 'review-stay',
    editRevision: 'initial',
    notes: 'Original',
    pricePending: true,
  };
  const unexpectedApi = new Set();
  await serveBuild(page.context(), unexpectedApi, { practiceEnabled: false });
  await page.route('/api/stays/overview?*', (route) =>
    route.fulfill({ json: { items: [stay], page: 0, totalElements: 1, totalPages: 1 } }),
  );
  await page.route('/api/stays/review-stay/detail', (route) =>
    route.fulfill({
      json: {
        ...stay,
        owner: { id: stay.ownerId, fullName: stay.ownerName },
        cats: {
          items: stay.cats.map(({ catId, name }) => ({ id: catId, name })),
          totalElements: 1,
        },
        canEdit: true,
        canCancel: true,
      },
    }),
  );
  let conflicted = false;
  await page.route('/api/stays/review-stay', (route) => {
    if (route.request().method() === 'GET') {
      const current = conflicted
        ? { ...stay, editRevision: 'revised', notes: 'Saved elsewhere' }
        : stay;
      return route.fulfill({ json: current });
    }
    conflicted = true;
    return route.fulfill({ status: 409, json: { code: 'STAY_EDIT_STALE' } });
  });
  await page.clock.setFixedTime(new Date('2026-06-15T15:00:00Z'));
  await page.goto('/login?returnUrl=%2Fstays');
  await signIn(page);
  await page.locator('#stay-review-stay').click();
  const dialog = page.locator('app-entity-detail-dialog');
  await dialog.locator('.stay-header-menu').click();
  await page.getByRole('menuitem', { name: 'Editar', exact: true }).click();
  const editor = dialog.locator('app-stay-editor');
  const review = editor.locator('app-edit-conflict-review');
  const save = editor.locator('button[type=submit]');
  await editor.locator('[name=notes]').fill('Edited draft');
  await save.click();
  await review.getByRole('heading', { name: 'La ficha cambió mientras la editabas' }).waitFor();
  await review.getByText('Conservar el dato del borrador', { exact: true }).click();
  await checkReviewSpacing(editor, 320);
  await review.getByRole('button', { name: 'Aplicar al borrador' }).click();
  await review.getByRole('heading', { name: 'Revisión completada' }).waitFor();
  await checkReviewSpacing(editor, 320);
  await save.click({ trial: true });

  await page.setViewportSize({ width: 1366, height: 820 });
  await checkReviewSpacing(editor, 1366);
  assert.deepEqual([...unexpectedApi], [], 'Unexpected API requests in the stay review fixture');
});

test('Owner list paging and deletion help keep adjacent actions separate on a phone', async (t) => {
  const browser = await launchLayoutBrowser(t);
  const page = await browser.newPage({
    baseURL: origin,
    viewport: { width: 390, height: 844 },
    isMobile: engine !== firefox,
    hasTouch: true,
    reducedMotion: 'reduce',
    colorScheme: 'dark',
    locale: 'es-AR',
    serviceWorkers: 'block',
  });
  page.setDefaultTimeout(7500);
  await page.addInitScript(() => localStorage.setItem('catworld.language', 'es'));
  const unexpectedApi = new Set();
  await serveBuild(page.context(), unexpectedApi, { practiceEnabled: false });
  const owner = { id: 'sample-owner', fullName: 'Ana Ruiz de muestra', primaryPhone: '0005550321' };
  await page.route('/api/owners/overview?*', (route) => {
    const index = Number(new URL(route.request().url()).searchParams.get('page'));
    const id = index ? `page-${index}` : owner.id;
    return route.fulfill({
      json: { items: [{ ...owner, id, cats: [] }], page: index, totalElements: 30, totalPages: 3 },
    });
  });
  await page.route('/api/owners/sample-owner/detail', (route) =>
    route.fulfill({
      json: {
        owner: { ...owner, canDelete: true },
        cats: { items: [], totalElements: 0 },
        stays: { items: [], totalElements: 0 },
      },
    }),
  );

  await page.goto('/login?returnUrl=%2Fowners');
  await signIn(page);
  const pager = page.locator('app-paginator-layout');
  const next = pager.getByRole('button', { name: 'Página siguiente' });
  const previous = pager.getByRole('button', { name: 'Página anterior' });
  await next.tap();
  await page.locator('#owner-page-1').waitFor();
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await pager.scrollIntoViewIfNeeded();
    await checkPointerTarget(previous, `${width}px: previous page`);
    await checkPointerTarget(next, `${width}px: next page`);
  }
  await previous.tap();
  const opener = page.locator('#owner-sample-owner');
  await opener.click();
  const details = page.locator('app-entity-detail-dialog');
  const action = details.getByRole('button', { name: 'Eliminar de forma permanente' });
  const help = details.getByRole('button', { name: /Antes de eliminar un registro/ });
  await action.scrollIntoViewIfNeeded();
  const actionBox = await action.boundingBox();
  const helpBox = await help.boundingBox();
  assert.ok(actionBox && helpBox);
  // Playwright can report 43.999998 for a 44 CSS pixel target in Firefox.
  const size = await help.evaluate((button) => button.getBoundingClientRect().toJSON());
  assert.ok(size.width >= 44 && size.height >= 44);
  const gap = actionBox.x - (helpBox.x + helpBox.width);
  const centerDifference = helpBox.y + helpBox.height / 2 - (actionBox.y + actionBox.height / 2);
  assert.ok(
    Math.abs(centerDifference) <= 1 && gap >= 0 && gap <= 12,
    `Deletion help and action should share one row without overlapping: ${JSON.stringify({ actionBox, helpBox })}`,
  );

  await help.tap();
  const explanation = page.getByRole('region', { name: 'Antes de eliminar un registro' });
  await explanation.getByRole('button', { name: 'Cerrar' }).tap();
  assert.equal(await help.evaluate((node) => node === document.activeElement), true);
  await action.tap();
  const confirmation = page.locator('app-permanent-deletion-confirmation-dialog');
  await confirmation.getByRole('button', { name: 'Eliminar de forma permanente' }).waitFor();
  await confirmation.getByRole('button', { name: 'Cancelar' }).click();
  await confirmation.waitFor({ state: 'hidden' });
  await page.keyboard.press('Escape');
  await details.waitFor({ state: 'hidden' });
  assert.equal(await opener.evaluate((node) => node === document.activeElement), true);
  assert.deepEqual([...unexpectedApi], [], 'Unexpected API requests in the owner details fixture');
});

async function checkReviewSpacing(editor, width) {
  const { gap, fontSize } = await editor.evaluate((element) => {
    const notice = element.querySelector('app-edit-conflict-review').getBoundingClientRect();
    const label = element.querySelector('.dates .mdc-floating-label').getBoundingClientRect();
    return {
      gap: label.top - notice.bottom,
      fontSize: parseFloat(getComputedStyle(document.documentElement).fontSize),
    };
  });
  assert.ok(
    gap >= fontSize / 2,
    `Stay review at ${width}px leaves only ${gap}px above the field label`,
  );
  await checkContents(editor.locator('form'), width);
}

test('Retrying practice opens a readable first lesson on a short phone', async (t) => {
  const browser = await launchLayoutBrowser(t);
  const context = await browser.newContext({
    baseURL: origin,
    viewport: { width: 390, height: 844 },
    isMobile: engine !== firefox,
    hasTouch: true,
    colorScheme: 'dark',
    locale: 'es-AR',
    timezoneId: 'America/Argentina/Buenos_Aires',
    serviceWorkers: 'block',
  });
  const unexpectedApi = new Set();
  await serveBuild(context, unexpectedApi);
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  await page.clock.install({ time: new Date('2026-06-15T15:00:00Z') });
  let attempts = 0;
  await context.route('**/api/practice/runs', async (route) => {
    if (++attempts === 1) {
      // Reject while the opening calendar has mounted and the logo is entering.
      await page.locator('.practice-overlay--preparing').waitFor();
      await page.locator('.fc-daygrid-day').first().waitFor({ state: 'attached' });
      await page.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
      );
      await route.fulfill({ status: 429, json: { code: 'PRACTICE_CAPACITY' } });
    } else await route.fulfill({ status: 201, json: { handle: 'layout-practice' } });
  });
  await context.route('**/api/practice/runs/current', (route) => route.fulfill({ status: 204 }));
  await page.addInitScript(() => {
    localStorage.setItem('catworld.reading-preferences', '{"size":"larger","font":"default"}');
  });
  await page.goto('/login');
  await signIn(page);
  await page.getByRole('dialog').getByRole('button', { name: 'Iniciar tutorial' }).click();
  await page.getByRole('heading', { name: 'La práctica está ocupada' }).waitFor();
  const started = page.waitForResponse(
    (response) => response.url().endsWith('/api/practice/runs') && response.status() === 201,
  );
  await page.getByRole('button', { name: 'Volver a intentar' }).click();
  await started;
  await page.getByRole('heading', { name: 'El calendario de tu guardería' }).waitFor();
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  await page.getByRole('heading', { name: /^Hoy es / }).waitFor();
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  await page.getByRole('button', { name: 'Crear estadía', exact: true }).click();
  const field = page.locator('input[name="fullName"]');
  await page.getByText('Nombre completo', { exact: true }).tap();
  assert.ok(await field.evaluate((input) => document.activeElement === input));
  await page.setViewportSize({ width: 390, height: 345 });
  const card = page.locator('.practice-stage-card');
  await card.locator('.driver-popover-description').waitFor();
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  await checkPointerTarget(field, 'Active name in the first lesson');
  await checkPointerTarget(page.getByRole('button', { name: 'Crear dueño' }), 'Create owner');
  const readable = await card.evaluate((element) => {
    const text = document.createRange();
    text.selectNodeContents(element.querySelector('.driver-popover-description'));
    const bar = element.querySelector('.practice-stage-bar');
    const first = text.getClientRects()[0];
    return (
      first.top >= bar.getBoundingClientRect().bottom &&
      first.bottom <= element.getBoundingClientRect().bottom
    );
  });
  assert.ok(readable, 'The practice exit must leave room to read the first instruction');
  await page.getByRole('button', { name: 'Salir de la práctica' }).click();
  const released = page.waitForResponse(
    (response) =>
      response.url().endsWith('/api/practice/runs/current') && response.status() === 204,
  );
  await page.getByRole('button', { name: 'Guardar y salir' }).click();
  assert.equal((await released).request().headers()['x-catworld-practice'], 'layout-practice');
  await page.waitForURL((url) => url.pathname === calendarPath);
  assert.equal(attempts, 2);
  assert.deepEqual([...unexpectedApi], []);
});

test('A slow guide opens the shared tab and respects navigation before sharing', async (t) => {
  const browser = await launchLayoutBrowser(t);
  const page = await browser.newPage({
    viewport: { width: 390, height: 720 },
    hasTouch: true,
    reducedMotion: 'reduce',
  });
  await serveGuide(page);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: undefined });
    Object.defineProperty(navigator, 'clipboard', { value: undefined });
  });

  let release;
  const pending = new Promise((resolve) => (release = resolve));
  await page.route('**/published/site.json', async (route) => {
    await pending;
    await route.fulfill({ status: 503 });
  });
  await page.goto(origin + '/?from=message#que-llevar', { waitUntil: 'domcontentloaded' });
  assert.equal(await page.locator('main[aria-busy="true"] h1').innerText(), 'Qué llevar');
  await page.locator('nav a[href="#llegada-y-retiro"]').tap();
  await page.locator('nav a[href="#llegada-y-retiro"][aria-current]').waitFor();
  release();
  await page.getByRole('heading', { level: 2 }).first().waitFor();
  await page.evaluate(async () => {
    document.documentElement.style.fontSize = '125%';
    await document.fonts.ready;
  });
  const toggle = page.getByRole('switch');
  await checkPointerTarget(toggle, 'Appearance');
  const hasNeighbor = await toggle.evaluate((button) => {
    const rect = button.getBoundingClientRect();
    const middle = rect.top + rect.height / 2;
    return Array.from(document.querySelectorAll('header a')).some((link) => {
      const { top, bottom } = link.getBoundingClientRect();
      return top <= middle && bottom >= middle;
    });
  });
  assert.ok(hasNeighbor, 'The theme control sits on an otherwise empty row');

  const share = page.getByRole('button', { name: 'Compartir «Llegada y retiro»' });
  assert.equal(await share.innerText(), 'Compartir');
  await share.scrollIntoViewIfNeeded();
  await checkPointerTarget(share, 'Share the current tab');

  await page.setViewportSize({ width: 680, height: 320 });
  await share.tap();
  const link = page.getByRole('textbox', { name: /Enlace de Llegada y retiro/ });
  assert.equal(await link.inputValue(), origin + '/#llegada-y-retiro');
  await checkPointerTarget(link, 'Manual share link');
});

async function launchLayoutBrowser(t) {
  await access(join(build, 'index.html')).catch(() => {
    assert.fail('Angular browser build is missing. Run npm run build first.');
  });
  const browser = await engine.launch({
    channel: engine === chromium && browserName !== 'chromium' ? browserName : undefined,
  });
  t.after(() => browser.close());
  return browser;
}

function transferStay(stayId, names, startAt, endAt, arriving) {
  return {
    stayId,
    createdAt: '2026-06-10T12:00:00Z',
    startAt,
    endAt,
    status: arriving ? 'RESERVED' : 'CHECKED_IN',
    ownerId: `${stayId}-owner`,
    ownerName: arriving ? 'Ana Sosa' : 'Ana Ruiz',
    cats: names.map((name, index) => ({ catId: `${stayId}-cat-${index}`, name })),
    arrivalTransferRequired: arriving,
    departureTransferRequired: !arriving,
  };
}

async function checkContents(group, width) {
  const problems = await group.evaluate((container) => {
    const box = container.getBoundingClientRect();
    const fields = container.querySelectorAll('mat-form-field, mat-checkbox, fieldset');
    const issues = [];
    if (container.scrollWidth > container.clientWidth + 1) {
      issues.push(`Content width ${container.scrollWidth} exceeds ${container.clientWidth}`);
    }
    for (const field of fields) {
      const { left, right, width } = field.getBoundingClientRect();
      if (width && (left < box.left - 1 || right > box.right + 1)) {
        const label = field.querySelector('mat-label, legend, label')?.textContent?.trim();
        issues.push(`${label}: [${left}, ${right}] outside [${box.left}, ${box.right}]`);
      }
    }
    return issues;
  });
  assert.deepEqual(problems, [], `${group} at ${width}px: ${problems.join(', ')}`);
}

async function checkFilledRows(groups, width) {
  const gaps = await groups.evaluateAll((lists) =>
    lists.flatMap((list) => {
      const style = getComputedStyle(list);
      const edge =
        list.getBoundingClientRect().right -
        parseFloat(style.paddingRight) -
        parseFloat(style.borderRightWidth);
      const rows = new Map();
      for (const item of list.children) {
        const { top, right } = item.getBoundingClientRect();
        rows.set(Math.round(top), {
          label: item.querySelector('dt').textContent,
          gap: edge - right,
        });
      }
      return [...rows.values()].filter(({ gap }) => Math.abs(gap) > 1);
    }),
  );
  assert.deepEqual(gaps, [], `Incomplete pricing rows at ${width}px`);
}

async function checkBookingRow(row, width) {
  const result = await row.evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    const items = [...element.children].map((child) => {
      const { left, right, top, bottom } = child.getBoundingClientRect();
      return { left, right, top, bottom, overflow: child.scrollWidth - child.clientWidth };
    });
    return { left: bounds.left, right: bounds.right, items };
  });
  const { left, right, items } = result;
  const detail = `Booking at ${width}px: ${JSON.stringify(result)}`;
  assert.equal(items.length, 2, detail);
  assert.ok(left >= -1 && right <= width + 1, `Row outside viewport. ${detail}`);
  for (const item of items) {
    assert.ok(
      item.left >= left - 1 && item.right <= right + 1 && item.overflow <= 1,
      `Clipped dates or transfer. ${detail}`,
    );
  }
  const [dates, transfer] = items;
  assert.ok(Math.abs(dates.left - left) <= 1, `Inset date group. ${detail}`);
  if (width >= 1366) {
    assert.ok(
      dates.right <= transfer.left && dates.top < transfer.bottom && transfer.top < dates.bottom,
      `Dates and transfer should fit side by side. ${detail}`,
    );
    assert.ok(Math.abs(right - transfer.right) <= 1, `Inset transfer group. ${detail}`);
  } else {
    assert.ok(dates.bottom <= transfer.top, `Transfer should wrap below dates. ${detail}`);
    assert.ok(Math.abs(transfer.left - left) <= 1, `Detached transfer group. ${detail}`);
  }
}

async function checkSidebar(toggle, firstItem, state) {
  const toggleBox = await toggle.boundingBox();
  const firstBox = await firstItem.boundingBox();
  assert.ok(toggleBox && firstBox, `${state}: sidebar toggle and Calendar must both be visible`);

  const overlapWidth =
    Math.min(toggleBox.x + toggleBox.width, firstBox.x + firstBox.width) -
    Math.max(toggleBox.x, firstBox.x);
  const overlapHeight =
    Math.min(toggleBox.y + toggleBox.height, firstBox.y + firstBox.height) -
    Math.max(toggleBox.y, firstBox.y);
  assert.ok(
    overlapWidth <= 0 || overlapHeight <= 0,
    `${state}: sidebar toggle overlaps Calendar by ${overlapWidth} × ${overlapHeight} CSS pixels`,
  );

  await checkPointerTarget(toggle, `${state}: sidebar toggle`);
  await checkPointerTarget(firstItem, `${state}: Calendar`);
}

async function checkPointerTarget(control, name) {
  await control.waitFor({ state: 'visible' });
  const missed = await control.evaluate((element) => {
    const { left, top, right, bottom, width, height } = element.getBoundingClientRect();
    const x = left + width / 2;
    const y = top + height / 2;
    // An adjacent control's touch target can extend beyond its visible bounds.
    const points = {
      center: [x, y],
      left: [left + 1, y],
      right: [right - 1, y],
      top: [x, top + 1],
      bottom: [x, bottom - 1],
    };
    return Object.entries(points)
      .filter(([, [px, py]]) => !element.contains(document.elementFromPoint(px, py)))
      .map(([edge]) => edge);
  });
  assert.deepEqual(missed, [], `${name} loses pointer input at: ${missed.join(', ')}`);
}
