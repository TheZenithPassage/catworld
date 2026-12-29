import { strict as assert } from 'node:assert';
import { stat } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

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
      const area = group.getBoundingClientRect();
      if (!area.width || !area.height) continue;
      const style = getComputedStyle(group);
      const left = area.left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft);
      const right =
        area.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight);
      const gap = parseFloat(style.columnGap) || 0;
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
