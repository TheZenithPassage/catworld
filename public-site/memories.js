const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const instagramPost = /^https:\/\/www\.instagram\.com\/(?:reel|p)\/[a-zA-Z0-9_-]+\//;

async function publishedMemories(signal) {
  try {
    const response = await fetch('/published/memories.json', { cache: 'no-store', redirect: 'error', signal });
    if (!response.ok || response.status === 204) return [];
    const { items } = await response.json();
    if (!Array.isArray(items)) return [];

    return items.filter((item) => {
      if (!item || Object.keys(item).length !== 3) return false;
      const { id, title, permalink } = item;
      return typeof id === 'string' && id.length === 36 && uuid.test(id)
        && typeof title === 'string' && title.trim().length > 0 && title.length <= 80
        && typeof permalink === 'string' && instagramPost.exec(permalink)?.[0] === permalink;
    });
  } catch {
    // The rest of the guide is available without a published manifest.
    return [];
  }
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function button(className, label, action) {
  const control = element('button', className);
  control.type = 'button';
  control.setAttribute('aria-label', label);
  control.onclick = action;
  return control;
}

function cover(id, loading) {
  const photo = element('span', 'memory-cover');
  const image = new Image();
  image.alt = '';
  image.loading = loading;
  image.decoding = 'async';
  image.onerror = () => image.remove();
  image.src = '/published/memories/' + id + '.jpg';
  photo.append(image);
  return photo;
}

function mountInstagramPlayer(permalink, player, status) {
  const frame = element('iframe', 'memory-player');
  frame.title = 'Reproductor de Instagram';
  frame.referrerPolicy = 'no-referrer';
  frame.sandbox = 'allow-scripts';
  frame.allow = 'fullscreen *';
  frame.setAttribute('aria-hidden', 'true');

  // Use the Embed button's blockquote pattern with the validated canonical link.
  // https://developers.facebook.com/documentation/instagram-platform/oembed#embed-js
  // Give the sandboxed document its own URL so it cannot inherit the guide URL as its base.
  const playerDocument = `<!doctype html>
    <html lang="es-AR">
    <meta charset="utf-8">
    <meta name="referrer" content="no-referrer">
    <base href="about:blank">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' https://www.instagram.com https://platform.instagram.com; style-src 'unsafe-inline'; frame-src https://www.instagram.com; base-uri 'none'; form-action 'none'">
    <title>Reproductor de Instagram</title>
    <style>
      body { margin: 0; }
      blockquote { margin: 0; }
      iframe { display: block; width: 100% !important; min-width: 0 !important; max-width: 100%; margin: 0 !important; border: 0; }
    </style>
    <blockquote class="instagram-media" data-instgrm-permalink="${permalink}" data-instgrm-version="14"></blockquote>
    <script>
      document.addEventListener('load', ({ target }) => {
        if (target instanceof HTMLIFrameElement && target.src.startsWith('https://www.instagram.com/')) {
          parent.postMessage('instagram-frame-loaded', '*');
        }
      }, true);
      const embed = document.createElement('script');
      embed.src = 'https://www.instagram.com/embed.js';
      embed.onload = () => window.instgrm?.Embeds?.process();
      embed.onerror = () => parent.postMessage('instagram-script-error', '*');
      document.head.append(embed);
    </script>
    </html>`;
  frame.src = 'data:text/html;charset=utf-8,' + encodeURIComponent(playerDocument);

  function stopWaiting() {
    clearTimeout(timeout);
    window.removeEventListener('message', receivePlayerMessage);
  }

  function unmount() {
    stopWaiting();
    frame.remove();
  }

  function unavailable() {
    unmount();
    status.textContent = 'No se pudo cargar el reproductor de Instagram.';
  }

  function receivePlayerMessage(event) {
    if (event.source !== frame.contentWindow || event.origin !== 'null') return;
    if (event.data === 'instagram-frame-loaded') {
      stopWaiting();
      // The player frame loaded. Playback and post availability are still up to Instagram.
      frame.removeAttribute('aria-hidden');
      status.textContent = '';
    } else if (event.data === 'instagram-script-error') {
      unavailable();
    }
  }

  const timeout = setTimeout(unavailable, 10000);
  window.addEventListener('message', receivePlayerMessage);
  player.append(frame);
  return unmount;
}

function viewMemory(memory, section, trigger) {
  const dialog = element('dialog', 'memory-dialog');
  const heading = element('h2', '', memory.title);
  heading.id = 'memory-dialog-title';
  dialog.setAttribute('aria-labelledby', heading.id);
  const close = button('memory-close', 'Cerrar recuerdo', () => dialog.close());
  close.textContent = '×';
  close.autofocus = true;
  const top = element('div', 'memory-dialog-top');
  top.append(heading, close);

  const external = element('a', 'memory-outbound', 'Abrir en Instagram ↗');
  external.href = memory.permalink;
  external.target = '_blank';
  external.rel = 'noopener noreferrer';
  external.setAttribute('aria-label', 'Abrir en Instagram (se abre en otra pestaña)');
  const preview = element('div', 'memory-preview');
  preview.append(cover(memory.id, 'eager'), external);

  const player = element('div', 'memory-video');
  const status = element('p', 'memory-status', 'Cargando el reproductor de Instagram…');
  status.setAttribute('role', 'status');
  player.append(status);
  const unmountPlayer = mountInstagramPlayer(memory.permalink, player, status);

  const body = element('div', 'memory-dialog-body');
  body.append(preview, player);
  dialog.append(top, body);
  dialog.onclose = () => {
    unmountPlayer();
    dialog.remove();
    if (trigger.isConnected) trigger.focus({ preventScroll: true });
  };
  section.append(dialog);
  dialog.showModal();
}

export function appendMemories(sections) {
  const request = new AbortController();
  let section;
  let resize;
  publishedMemories(request.signal).then((items) => {
    if (!items.length || !sections.isConnected) return;

    section = element('section', 'memories');
    const title = element('h2', '', 'Recuerdos de la guardería');
    title.id = 'memories-title';
    section.setAttribute('aria-labelledby', title.id);
    const top = element('div', 'memories-top');
    const strip = element('ul', 'memory-strip');
    strip.setAttribute('role', 'list');
    const controls = element('div', 'memory-controls');
    controls.hidden = true;

    function move(direction, event) {
      if (event.currentTarget.getAttribute('aria-disabled') === 'true') return;
      const first = strip.firstElementChild;
      const second = first.nextElementSibling;
      if (second) {
        strip.scrollBy({ left: direction * (second.offsetLeft - first.offsetLeft) });
        updateControls();
      }
    }

    const previous = button('memory-previous', 'Ver recuerdos anteriores', (event) => move(-1, event));
    const next = button('memory-next', 'Ver más recuerdos', (event) => move(1, event));
    controls.append(previous, next);
    top.append(title, controls);

    const cards = [];
    for (const memory of items) {
      const item = element('li');
      const trigger = button('memory-card', 'Ver video · ' + memory.title, () => {
        viewMemory(memory, section, trigger);
      });
      trigger.setAttribute('aria-haspopup', 'dialog');
      const caption = element('span', 'memory-caption');
      caption.append(element('span', 'memory-title', memory.title));
      trigger.append(cover(memory.id, 'lazy'), caption);
      item.append(trigger);
      strip.append(item);
      cards.push(trigger);
    }

    function updateControls() {
      const last = strip.scrollWidth - strip.clientWidth;
      // Update keyboard order with the arrows so Tab never takes the visitor back
      // to the previous view while waiting for an observer notification.
      const bounds = strip.getBoundingClientRect();
      for (const card of cards) {
        const { left, right } = card.getBoundingClientRect();
        const tabIndex = left >= bounds.left - 1 && right <= bounds.right + 1 ? 0 : -1;
        if (card.tabIndex !== tabIndex) card.tabIndex = tabIndex;
      }
      controls.hidden = last <= 1;
      previous.setAttribute('aria-disabled', String(strip.scrollLeft <= 1));
      next.setAttribute('aria-disabled', String(strip.scrollLeft >= last - 1));
    }

    strip.addEventListener('scroll', updateControls);
    section.append(top, strip);
    // The optional gallery can arrive while a visitor is using the footer.
    const footer = document.querySelector('footer:is(:focus-within, :hover, :active, [data-pressing])');
    const before = footer?.getBoundingClientRect();
    sections.append(section);
    updateControls();
    if (before && before.top < window.innerHeight && before.bottom > 0) {
      window.scrollBy({ top: footer.getBoundingClientRect().top - before.top, behavior: 'instant' });
    }
    resize = new ResizeObserver(updateControls);
    resize.observe(strip);
  });

  return () => {
    request.abort();
    resize?.disconnect();
    section?.querySelector('dialog[open]')?.close();
  };
}
