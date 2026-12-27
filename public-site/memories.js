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

function instagramPlayer(permalink) {
  const frame = element('iframe', 'memory-player');
  frame.title = 'Reproductor de Instagram';
  frame.referrerPolicy = 'no-referrer';
  frame.sandbox = 'allow-scripts allow-same-origin';
  frame.allow = 'fullscreen';
  // https://developers.facebook.com/documentation/instagram-platform/oembed#embed-js
  // Meta documents embed.js, which generates its cross-origin player iframe.
  // The direct /embed/ URL avoids that script in our page, but Meta does not
  // document the URL as an API. Verify it with the first authorized live Reel.
  frame.src = permalink + 'embed/';
  return frame;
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
  const status = element('p', 'memory-status', 'Cargando video de Instagram…');
  status.setAttribute('role', 'status');
  const frame = instagramPlayer(memory.permalink);
  function unavailable() {
    frame.remove();
    status.textContent = 'El video no está disponible acá. Probá abrirlo en Instagram.';
  }
  const timeout = setTimeout(unavailable, 10000);
  frame.onload = () => {
    clearTimeout(timeout);
    // A cross-origin load event does not establish that playback is available.
    status.textContent = '';
  };
  frame.onerror = () => {
    clearTimeout(timeout);
    unavailable();
  };
  player.append(status, frame);

  const body = element('div', 'memory-dialog-body');
  body.append(preview, player);
  dialog.append(top, body);
  dialog.onclose = () => {
    clearTimeout(timeout);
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
  let visibleCards;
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
      if (second) strip.scrollBy({ left: direction * (second.offsetLeft - first.offsetLeft) });
    }

    const previous = button('memory-previous', 'Ver recuerdos anteriores', (event) => move(-1, event));
    const next = button('memory-next', 'Ver más recuerdos', (event) => move(1, event));
    controls.append(previous, next);
    top.append(title, controls);

    // Tab through the current view without scrolling back to the first memory.
    // Partially visible cards remain available by touch and via the arrow buttons.
    visibleCards = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        entry.target.tabIndex = entry.intersectionRatio >= 0.99 ? 0 : -1;
      }
    }, { root: strip, threshold: 0.99 });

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
      visibleCards.observe(trigger);
    }

    function updateControls() {
      const last = strip.scrollWidth - strip.clientWidth;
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
    if (before && before.top < window.innerHeight && before.bottom > 0) {
      updateControls();
      window.scrollBy({ top: footer.getBoundingClientRect().top - before.top, behavior: 'instant' });
    }
    resize = new ResizeObserver(updateControls);
    resize.observe(strip);
  });

  return () => {
    request.abort();
    resize?.disconnect();
    visibleCards?.disconnect();
    section?.querySelector('dialog[open]')?.close();
  };
}
