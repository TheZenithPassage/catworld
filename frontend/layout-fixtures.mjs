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
