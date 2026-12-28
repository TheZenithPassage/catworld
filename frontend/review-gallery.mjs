// Local Playwright integration only. CI and other checkouts have no gallery by default.
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, origin } from './layout-fixtures.mjs';

const root =
  process.env.REVIEW_GALLERY_HOME || join(homedir(), '.local/share/private-review-gallery');
const marker = join(root, 'catworld.enabled');
const here = fileURLToPath(new URL('.', import.meta.url));
const dedicated = process.env.npm_lifecycle_event === 'gallery:capture';
const git = (...args) => execFileSync('git', args, { cwd: here, encoding: 'utf8' }).trim();
const repository = () => git('rev-parse', '--path-format=absolute', '--git-common-dir');
const enabled = () =>
  isAbsolute(root) && existsSync(marker) && readFileSync(marker, 'utf8') === repository();

const questions = {
  deposit: {
    title: 'Importe y fecha de la seña',
    caption: 'Mirá si el importe queda cerca de la fecha y podés leer los dos de un vistazo.',
  },
  empty: {
    title: 'Primer paso de la estadía',
    caption: 'Al abrir el formulario, ¿se entiende por dónde empezar a elegir al dueño?',
  },
};

function source() {
  const hash = createHash('sha256');
  for (const name of readdirSync(build, { recursive: true, withFileTypes: true })
    .filter((file) => file.isFile())
    .map((file) => join(file.parentPath, file.name).slice(build.length + 1))
    .sort()) {
    hash
      .update(name.replaceAll('\\', '/'))
      .update('\0')
      .update(readFileSync(join(build, name)));
  }
  return {
    head: git('rev-parse', 'HEAD'),
    dirty: Boolean(git('status', '--porcelain', '--', '.')),
    build: hash.digest('hex'),
    built: statSync(join(build, 'index.html')).mtime.toISOString(),
  };
}

function eligible(previous, current) {
  try {
    if (previous.built && current.built < previous.built) return false;
    git('merge-base', '--is-ancestor', previous.head, current.head);
    return true;
  } catch {
    return false;
  }
}

// Only the isolated booking fixture can reach this hook. Keep a visual defect visible
// if it is the requested state. Do not rank, crop or classify the screenshot.
async function image(page, step, [width, height]) {
  const deposit = step === 'deposit';
  await page.setViewportSize({ width, height });
  const ready = await page.evaluate(
    async ({ width, height, deposit, origin }) => {
      const settle = () =>
        new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      await settle();
      await document.fonts.ready;
      await Promise.all(
        [...document.images]
          .filter((el) => el.currentSrc && el.clientWidth)
          .map((el) => el.decode()),
      );
      const field = document.querySelector('[name="depositAmount"]');
      if (deposit) field?.scrollIntoView({ block: 'center', behavior: 'instant' });
      else
        document
          .querySelector('.stay-form')
          ?.closest('main')
          ?.scrollTo({ top: 0, behavior: 'instant' });
      await settle();
      const box = field?.getBoundingClientRect();
      const date = document.querySelector('.deposit-fields app-temporal-picker');
      const lookup = document.querySelector('.stay-form input[role="combobox"]');
      return (
        location.origin === origin &&
        location.pathname === '/stays/new' &&
        innerWidth === width &&
        innerHeight === height &&
        document.fonts.status === 'loaded' &&
        !document.querySelector('[role="dialog"]') &&
        document.querySelector('.stay-form')?.clientWidth > 0 &&
        (deposit
          ? field?.value === '50000' &&
            box.top >= 0 &&
            box.bottom <= height &&
            Boolean(date?.getClientRects().length) &&
            document.querySelector('.stay-form').innerText.includes('Frida')
          : field?.value === '' &&
            !date &&
            lookup?.value === '' &&
            lookup.getBoundingClientRect().top < height)
      );
    },
    { width, height, deposit, origin },
  );
  if (
    !ready ||
    (deposit && !(await page.getByRole('checkbox', { name: 'Frida' }).isChecked({ timeout: 1000 })))
  ) {
    throw Error('Unexpected booking state at ' + width);
  }
  const bytes = await page.screenshot({ animations: 'disabled', scale: 'css', timeout: 5000 });
  const data = bytes.toString('base64');
  const readable = await page.evaluate(
    async ({ data, width, height }) => {
      const bitmap = await createImageBitmap(
        new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))]),
      );
      const valid = bitmap.width === width && bitmap.height === height;
      bitmap.close();
      return valid;
    },
    { data, width, height },
  );
  if (!readable) throw Error('Unreadable screenshot');
  return data;
}

function report(error) {
  if (dedicated) throw error;
  console.warn(
    'Gallery pending. Check npm run gallery -- status.',
    error.code || error.message.split('\n')[0],
  );
}

export async function startGallery(page) {
  try {
    if (
      process.env.CI ||
      process.env.REVIEW_GALLERY_OFF === '1' ||
      !enabled() ||
      page.context().browser()?.browserType().name() !== 'chromium'
    ) {
      if (dedicated) throw Error('Enable this local checkout first with npm run gallery -- enable');
      return;
    }
    const publisher = await import('../scripts/review-gallery/publisher.mjs');
    const previous = publisher.readIndex(root);
    const batch = {
      id: randomUUID(),
      captured: new Date().toISOString(),
      source: source(),
      cards: [],
    };
    let elapsed = 0;
    let failed = false;
    return {
      async capture(step) {
        if (failed) return;
        const before = performance.now();
        const viewport = page.viewportSize();
        try {
          await page.mouse.move(1, 1);
          await page.evaluate(() => document.activeElement?.blur());
          const images = {};
          for (const view of ['desktop', 'phone', 'laptop']) {
            images[view] = await image(page, step, publisher.sizes[view]);
          }
          const key = 'catworld-stay-' + step;
          batch.cards.unshift({
            ...questions[step],
            key,
            product: 'CatWorld',
            scenario: 'stay-' + step + '-v1',
            context:
              'Crear estadía · Datos ficticios · es-AR · Tema claro · Reloj fijo · Animaciones detenidas',
            base: previous.cards.find((c) => c.key === key)?.versions[0].id ?? null,
            images,
          });
        } catch (error) {
          failed = true;
          publisher.recordFailure(
            root,
            batch.id,
            step + ': capture failed. Run the journey again.',
          );
          report(error);
        } finally {
          await page.setViewportSize(viewport);
          elapsed += performance.now() - before;
        }
      },
      finish() {
        if (failed) return;
        try {
          if (
            !enabled() ||
            batch.cards.length !== 2 ||
            JSON.stringify(source()) !== JSON.stringify(batch.source)
          ) {
            publisher.recordFailure(root, batch.id, 'Run changed during capture. Capture again.');
            throw Error('Inconsistent gallery run');
          }
          publisher.enqueue(root, batch);
          const result = publisher.publish(root, eligible, batch.id);
          console.log(
            'Gallery: %s, %d updates, %d ms capturing.',
            result.state,
            result.added,
            Math.round(elapsed),
          );
          if (result.state !== 'done' && dedicated) throw Error('Check npm run gallery -- status');
        } catch (error) {
          report(error);
        }
      },
    };
  } catch (error) {
    report(error);
  }
}

async function command(action, id) {
  if (!isAbsolute(root)) throw Error('REVIEW_GALLERY_HOME must be absolute');
  if (action === 'serve') {
    const { serve } = await import('../scripts/review-gallery/serve.mjs');
    return serve(root);
  }
  const publisher = await import('../scripts/review-gallery/publisher.mjs');
  if (action === 'enable') {
    mkdirSync(root, { recursive: true, mode: 0o700 });
    if (!enabled()) writeFileSync(marker, repository(), { flag: 'wx', mode: 0o600 });
  } else if (action === 'disable' && enabled()) rmSync(marker);
  else if (action === 'retry' || action === 'discard') {
    if (!enabled()) throw Error('This checkout is not enrolled');
    if (action === 'retry') console.log(publisher.publish(root, eligible));
    else if (!id || !publisher.discardConflict(root, id))
      throw Error('Expected a failed or conflicting ID');
  } else if (action && !['status', 'disable'].includes(action)) {
    throw Error('Use enable, disable, status, serve, retry or discard <id>');
  }
  console.log(
    'Gallery: %s, %d questions',
    enabled() ? 'enabled' : 'disabled',
    publisher.readIndex(root).cards.length,
  );
  if (existsSync(root)) console.table(publisher.pending(root));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await command(process.argv[2], process.argv[3]);
}
