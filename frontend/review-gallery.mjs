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
import { build, origin, qaRoot } from './layout-fixtures.mjs';

const root =
  process.env.REVIEW_GALLERY_HOME || join(homedir(), '.local/share/private-review-gallery');
const marker = join(root, 'catworld.enabled');
const here = fileURLToPath(qaRoot);
const dedicated = process.env.npm_lifecycle_event === 'gallery:capture';
const git = (...args) => execFileSync('git', args, { cwd: here, encoding: 'utf8' }).trim();
const repository = () => git('rev-parse', '--path-format=absolute', '--git-common-dir');
const enabled = () =>
  isAbsolute(root) && existsSync(marker) && readFileSync(marker, 'utf8') === repository();

// A named, isolated Design QA state is the only input. Never walk a report directory.
export const gallerySteps = {
  'sign-in': {
    title: 'Iniciar sesión',
    area: 'Acceso',
    caption: '¿Se entiende cómo entrar y cuándo conviene mantener la sesión?',
    path: '/login',
    ready: 'input[autocomplete="username"]',
  },
  calendar: {
    title: 'Calendario mensual',
    area: 'Calendario',
    caption: 'Revisá la distribución del mes y las acciones para empezar una reserva.',
    path: '/calendar',
    ready: '.fc-daygrid-day',
  },
  'filtered-calendar': {
    title: 'Calendario con filtros',
    area: 'Calendario',
    caption: '¿Se entiende por qué falta una salida al ocultar las estadías finalizadas?',
    path: '/calendar',
    ready: '#calendar-applied-filters:not(:empty)',
  },
  'filtered-day': {
    title: 'Día con estadías ocultas',
    area: 'Calendario',
    caption: 'Al abrir un día que parece vacío, ¿queda claro cómo volver a ver las salidas?',
    path: '/calendar',
    ready: '.daily-summary-body app-ui-state[kind="empty"]',
  },
  'day-retry': {
    title: 'Reintentar la consulta del día',
    area: 'Calendario',
    caption: '¿Se entiende que faltan datos y cómo volver a consultarlos sin cerrar el día?',
    path: '/calendar',
    ready: '.daily-summary-body app-ui-state[kind="error"] button',
  },
  'quote-copy': {
    title: 'Copiar cotización',
    area: 'Cotizar',
    caption: '¿Se ve el precio redondeado y la confirmación de copia junto al botón?',
    path: '/stays/quote',
    ready: '#quote-copy:not([disabled])',
    frameFrom: '.quote-total-value',
  },
  'quote-copy-recovery': {
    title: 'Ver texto de la cotización',
    area: 'Cotizar',
    caption: 'Si el navegador no permite copiar, el texto queda seleccionado para copiar a mano.',
    path: '/stays/quote',
    ready: 'mat-form-field:has(#quote-copy-text:focus)',
    frameFrom: '.quote-total-value',
    selectedText: '#quote-copy-text',
  },
  'quote-edit': {
    title: 'Cambiar el importe',
    area: 'Cotizar',
    caption: 'Al cambiar el importe, ¿se entiende qué hacer antes de copiarlo?',
    path: '/stays/quote',
    ready: '.quote-copy-action:has(#quote-copy)',
    frameFrom: 'mat-form-field:has(#quote-manual-total:focus)',
  },
  'stay-results': {
    title: 'Buscar una estadía',
    area: 'Estadías',
    caption: '¿Se distinguen dos reservas de la misma familia por sus gatos y fechas?',
    path: '/stays',
    ready: '#stay-luna',
    frameFrom: '#stay-mora',
    revision: 2,
  },
  'stay-dialog': {
    title: 'Detalle de la estadía',
    area: 'Estadías',
    caption: 'Revisá la reserva de Luna y las acciones disponibles sin salir del listado.',
    path: '/stays',
    ready: 'app-entity-detail-dialog app-stay-detail .detail-fields',
    revision: 2,
  },
  'stay-create-unconfirmed': {
    title: '¿Se guardó la estadía?',
    area: 'Estadías',
    caption:
      'Si no llega la respuesta, ¿se entiende cómo revisar la reserva antes de crearla otra vez?',
    path: '/stays/new',
    ready: '.stay-form > app-ui-state[kind="error"] [role="alert"]',
    frameFrom: '.stay-form > app-ui-state[kind="error"] [role="alert"]',
  },
  'stay-memory': {
    title: 'Preparar un recuerdo',
    area: 'Estadías',
    caption: '¿Se reconocen los gatos, la familia y las fechas antes de elegir el video?',
    path: '/stays',
    ready: 'app-stay-memories-dialog .memory-composer button[aria-describedby="memory-video-hint"]',
    frameFrom: 'app-stay-memories-dialog mat-dialog-content',
  },
  'payment-balance-rejection': {
    title: 'Pago con saldo actualizado',
    area: 'Pagos',
    caption: 'Revisá los importes actualizados y cómo continuar sin perder el pago preparado.',
    path: '/stays/sample-stay/pricing',
    ready: 'app-payment-action-dialog [data-practice=payment-balances]',
  },
  'outstanding-balance': {
    title: 'Saldo por cobrar',
    area: 'Pagos',
    caption: '¿Se distinguen el importe acordado, lo que ya se pagó y el saldo que falta cobrar?',
    path: '/payments',
    ready: '.payment-results .row-total',
    frameFrom: '[data-practice="payments-outstanding-total"]',
  },
  'intake-inbox': {
    title: 'Fichas pendientes',
    area: 'Fichas recibidas',
    caption: '¿Se reconoce de quién es la ficha y cómo empezar a revisarla?',
    path: '/cat-intake',
    ready: '[data-review-item]',
  },
  'intake-review': {
    title: 'Aprobar una ficha',
    area: 'Fichas recibidas',
    caption: '¿Se entiende qué falta para aprobar los cambios de la familia?',
    path: '/cat-intake',
    ready: '.review-actions',
    frameFrom: '.review-field.conflicting',
    revision: 2,
  },
  'demo-entry': {
    title: 'Entrada a la demo',
    area: 'Demo',
    caption: '¿Se distingue cómo empezar sin confundirlo con las opciones de reinicio?',
    path: '/login',
    ready: '.demo-schedule',
  },
  invitation: {
    title: 'Invitación a la práctica',
    area: 'Tutorial',
    caption: 'Comprobá si se distingue cómo empezar o seguir por tu cuenta.',
    path: '/practice',
    ready: 'dialog.practice-overlay--welcome[open]',
  },
  'practice-phone': {
    title: 'Primer paso del tutorial',
    area: 'Tutorial',
    caption: 'Mirá si las instrucciones dejan ver el calendario de referencia.',
    path: '/practice',
    ready: '.practice-stage-intro',
  },
  'family-request': {
    title: 'Ficha para la familia',
    area: 'Ficha',
    caption: '¿Queda claro qué datos del gato hay que completar?',
    path: '/',
    ready: '#intake [name="foodBrand"]',
    assets: './intake-site/',
  },
  'guide-editor-return': {
    title: 'Edición de la presentación',
    area: 'Web pública',
    caption: 'Revisá el espacio de lectura junto a la barra de publicación.',
    path: '/web-publica',
    ready: '#public-site-descriptor',
  },
  guide: {
    title: 'Portada de la guardería',
    area: 'Web pública',
    caption: 'Mirá la bienvenida, la navegación y el acceso al contacto.',
    path: '/',
    ready: '.welcome h1',
    assets: '../public-site/',
  },

  deposit: {
    title: 'Importe y fecha de la seña',
    caption: 'Mirá si el importe queda cerca de la fecha y podés leer los dos de un vistazo.',
  },
  empty: {
    title: 'Primer paso de la estadía',
    caption: 'Al abrir el formulario, ¿se entiende por dónde empezar a elegir al dueño?',
  },
};

function source(assets = []) {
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
  for (const dir of assets) {
    const path = fileURLToPath(new URL(dir, qaRoot));
    for (const file of readdirSync(path, { recursive: true }).sort()) {
      if (statSync(join(path, file)).isFile())
        hash.update(dir + file.replaceAll('\\', '/')).update(readFileSync(join(path, file)));
    }
  }
  return {
    head: git('rev-parse', 'HEAD'),
    dirty: Boolean(git('status', '--porcelain', '--', '.', '../public-site')),
    build: hash.digest('hex'),
    built: statSync(join(build, 'index.html')).mtime.toISOString(),
  };
}

function eligible(previous, current) {
  try {
    if (previous.built && current.built < previous.built) return false;
    const base = git('merge-base', previous.head, current.head);
    // A prior capture can be from a QA-only branch with identical product sources.
    if (base !== previous.head) {
      if (previous.dirty) return false;
      git(
        'diff',
        '--quiet',
        base,
        previous.head,
        '--',
        'src',
        'public',
        'intake-site',
        '../public-site',
        'angular.json',
        'tsconfig*.json',
        'package-lock.json',
      );
    }
    return true;
  } catch {
    return false;
  }
}

async function settledScreenshot(page, path) {
  // Finishing the ripple's first transition can start its fade during the screenshot.
  const pressRipples = page.locator(
    '.mat-ripple-element:not(.mat-radio-persistent-ripple, mat-slider *)',
  );
  await pressRipples.first().waitFor({
    state: 'detached',
    timeout: 2000,
  });
  return page.screenshot({ path, animations: 'disabled', scale: 'css', timeout: 5000 });
}

async function image(page, step, [width, height], existing) {
  const definition = gallerySteps[step];
  const deposit = step === 'deposit';
  if (!existing) {
    await page.setViewportSize({ width, height });
    // Wait for the responsive markup and width transition. The frames below then
    // let ResizeObserver and Angular redraw the navigation at its final size.
    await page.waitForFunction(
      () => {
        const sidebar = document.querySelector('.sidebar');
        return (
          !sidebar ||
          (Boolean(sidebar.querySelector('.app-brand')) ===
            matchMedia('(min-width: 768px)').matches &&
            !sidebar
              .getAnimations()
              .some(
                (animation) =>
                  animation.transitionProperty === 'width' &&
                  (animation.pending || animation.playState === 'running'),
              ))
        );
      },
      undefined,
      { timeout: 2000 },
    );
  }
  const ready = await page.evaluate(
    async ({ width, height, deposit, origin, definition, existing }) => {
      const settle = () =>
        new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      await settle();
      await document.fonts.ready;
      await Promise.all(
        [...document.images]
          .filter((el) => el.currentSrc && el.clientWidth)
          .map((el) => el.decode()),
      );
      if (definition.ready) {
        const element = document.querySelector(definition.ready);
        if (definition.frameFrom) {
          const first = document.querySelector(definition.frameFrom);
          if (!first || !element) return false;
          if (!existing) first.scrollIntoView({ block: 'start', behavior: 'instant' });
          await settle();
          const top = first.getBoundingClientRect();
          const bottom = element.getBoundingClientRect();
          if (
            !first.contains(document.elementFromPoint(top.x + top.width / 2, top.top + 4)) ||
            !element.contains(
              document.elementFromPoint(bottom.x + bottom.width / 2, bottom.bottom - 4),
            )
          )
            return false;
        }
        const selected = definition.selectedText && document.querySelector(definition.selectedText);
        return (
          location.origin === origin &&
          location.pathname === definition.path &&
          innerWidth === width &&
          innerHeight === height &&
          document.fonts.status === 'loaded' &&
          Boolean(element?.getClientRects().length) &&
          (definition.path !== '/stays/sample-stay/pricing' ||
            (() => {
              const dialog = document.querySelector('app-payment-action-dialog');
              const balances = element.innerText;
              const review = [...dialog.querySelectorAll('button')].find((button) =>
                /revisé los importes/i.test(button.innerText),
              );
              const onScreen = (node) => {
                if (!node) return false;
                const rect = node.getBoundingClientRect();
                return rect.width > 0 && rect.height > 0 && rect.top >= 0 && rect.bottom <= height;
              };
              return (
                [...element.querySelectorAll('dd')].every(onScreen) &&
                onScreen(review) &&
                balances.includes('60.000') &&
                balances.includes('50.000') &&
                balances.includes('10.000') &&
                !balances.includes('80.000') &&
                dialog.querySelector('[name=paymentAmount]')?.value === '25000' &&
                dialog.querySelector('[name=paymentNote]')?.value ===
                  'Pago ficticio en preparación' &&
                dialog.querySelector('input[type=date]')?.value === '2026-06-15' &&
                dialog.querySelector('button[type=submit]')?.disabled &&
                [...dialog.querySelectorAll('button')].some((button) =>
                  /revisé los importes/i.test(button.innerText),
                )
              );
            })()) &&
          (!definition.selectedText ||
            (selected?.value &&
              selected.selectionStart === 0 &&
              selected.selectionEnd === selected.value.length)) &&
          (definition.path !== '/login' ||
            [...document.querySelectorAll('input')].every(
              (input) => !['text', 'password', 'email'].includes(input.type) || input.value === '',
            ))
        );
      }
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
    { width, height, deposit, origin, definition, existing: Boolean(existing) },
  );
  if (
    !ready ||
    (deposit && !(await page.getByRole('checkbox', { name: 'Frida' }).isChecked({ timeout: 1000 })))
  ) {
    throw Error('Unexpected state ' + step + ' at ' + width);
  }
  const bytes = existing ?? (await settledScreenshot(page));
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

// Inspect only changed PNGs, in the existing synthetic browser. Keep the actual captures
// whenever any view changes beyond isolated 8-bit rounding in the renderer.
export async function roundingOnly([previous, current]) {
  const decode = (base64) =>
    createImageBitmap(new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))]));
  const images = await Promise.all([decode(previous), decode(current)]);
  const { width, height } = images[0];
  try {
    if (images[1].width !== width || images[1].height !== height) return false;
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.globalCompositeOperation = 'copy';
    const [a, b] = images.map((image) => {
      ctx.drawImage(image, 0, 0);
      return ctx.getImageData(0, 0, width, height).data;
    });
    let differences = 0;
    for (let i = 0; i < a.length; i++) {
      if (a[i] === b[i]) continue;
      if (Math.abs(a[i] - b[i]) > 1 || ++differences > a.length / 1000) return false;
    }
    return true;
  } finally {
    for (const image of images) image.close();
  }
}

async function comparisonHints(page, prior, card) {
  const hints = {};
  if (prior?.scenario !== card.scenario || prior.context !== card.context) return hints;
  for (const [view, data] of Object.entries(card.images)) {
    // Compare against a fixed representative, never a chain of tiny deltas.
    const hash = prior.equivalent?.[view] ?? prior.images[view];
    if (!/^[0-9a-f]{64}$/.test(hash)) continue;
    if (createHash('sha256').update(data, 'base64').digest('hex') === hash) continue;
    try {
      const png = readFileSync(join(root, 'public/media', hash + '.png'));
      if (createHash('sha256').update(png).digest('hex') !== hash) continue;
      if (await page.evaluate(roundingOnly, [png.toString('base64'), data])) hints[view] = hash;
    } catch {
      // Missing evidence must never hide an update.
    }
  }
  return hints;
}

function report(error) {
  if (dedicated) throw error;
  console.warn(
    'Gallery pending. Check npm run gallery -- status.',
    error.code || error.message.split('\n')[0],
  );
}

export async function startGallery(page, firstStep) {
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
    const assets = gallerySteps[firstStep]?.assets ? [gallerySteps[firstStep].assets] : [];
    const batch = {
      id: randomUUID(),
      captured: new Date().toISOString(),
      source: source(assets),
      cards: [],
    };
    let elapsed = 0;
    let failed = false;
    const failCapture = (step, error) => {
      failed = true;
      publisher.recordFailure(root, batch.id, step + ': capture failed. Run the journey again.');
      report(error);
    };
    return {
      async screenshot(step, path) {
        if (failed) return;
        const before = performance.now();
        try {
          // Park the pointer without clearing focus or the state under review.
          await page.mouse.move(1, 1);
          return await settledScreenshot(page, path);
        } catch (error) {
          failCapture(step, error);
        } finally {
          elapsed += performance.now() - before;
        }
      },
      async capture(step, original) {
        if (failed || !Object.hasOwn(gallerySteps, step)) return;
        const before = performance.now();
        const viewport = page.viewportSize();
        try {
          if (!original) {
            await page.mouse.move(1, 1);
            await page.evaluate(() => document.activeElement?.blur());
          }
          const images = {};
          const views = Object.entries(publisher.sizes);
          const matches = ([, [w, h]]) => original && viewport.width === w && viewport.height === h;
          for (const entry of [...views.filter(matches), ...views.filter((v) => !matches(v))]) {
            const [view, dimensions] = entry;
            images[view] = await image(
              page,
              step,
              dimensions,
              matches(entry) ? original : undefined,
            );
          }
          const { title, caption, area } = gallerySteps[step];
          const id = area ? step : 'stay-' + step;
          const key = 'catworld-' + id;
          const prior = previous.cards.find((c) => c.key === key)?.versions[0];
          const card = {
            title,
            caption,
            key,
            product: 'CatWorld',
            scenario: id + '-v' + (gallerySteps[step].revision ?? 1),
            context: area
              ? area + ' · Datos ficticios · es-AR · Animaciones detenidas'
              : 'Crear estadía · Datos ficticios · es-AR · Tema claro · Reloj fijo · Animaciones detenidas',
            base: prior?.id ?? null,
            images,
          };
          card.equivalent = await comparisonHints(page, prior, card);
          batch.cards.unshift(card);
        } catch (error) {
          failCapture(step, error);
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
            !batch.cards.length ||
            JSON.stringify(source(assets)) !== JSON.stringify(batch.source)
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
