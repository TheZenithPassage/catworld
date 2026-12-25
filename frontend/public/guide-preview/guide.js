const tabs = [
  {
    key: 'home',
    hash: '#la-guarderia',
    label: 'La guardería',
    scene: 'rambla',
    description: 'Un gato al sol en la Rambla de Mar del Plata, junto al lobo de piedra',
  },
  {
    key: 'packing',
    hash: '#que-llevar',
    label: 'Qué llevar',
    scene: 'harbor',
    description: 'Un gato en un bolso con las lanchitas del puerto al fondo',
  },
  {
    key: 'arrival',
    hash: '#llegada-y-retiro',
    label: 'Llegada y retiro',
    scene: 'seaside',
    description: 'El gato descansa frente al faro de Punta Mogotes',
  },
];

// Match the bundled view boxes so late artwork can fill the reserved space.
const drawingSizes = new Map([
  ['rambla', '440 264'],
  ['harbor', '440 264'],
  ['seaside', '380 256'],
  ['peek', '140 118'],
  ['door', '154 136'],
  ['together', '170 112'],
  ['meal', '152 119'],
  ['book', '152 119'],
  ['carrier', '152 119'],
  ['over', '160 126'],
]);

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function button(label, className, action) {
  const node = element('button', className);
  node.type = 'button';
  node.setAttribute('aria-label', label);
  node.onclick = action;
  return node;
}

// Only the bundled drawings are part of the DOM. Operator artwork is always an image.
const artwork = fetch(new URL('./illustrations.svg', import.meta.url))
  .then((response) => (response.ok ? response.text() : ''))
  .then((source) => {
    const svg = new DOMParser().parseFromString(source, 'image/svg+xml').documentElement;
    if (svg.localName === 'svg') document.body.append(svg);
  })
  .catch(() => {
    /* Keep the guide readable if the illustration file is unavailable. */
  });

function drawing(key, description) {
  const size = drawingSizes.get(key);
  if (!size) return;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 ' + size);
  svg.setAttribute('aria-hidden', 'true');
  artwork.then(() => {
    if (!svg.isConnected) return;
    const symbol = document.getElementById('cw-' + key);
    if (!symbol) {
      svg.remove();
      return;
    }
    svg.setAttribute('viewBox', symbol.getAttribute('viewBox'));
    if (description) {
      svg.removeAttribute('aria-hidden');
      svg.setAttribute('role', 'img');
      svg.setAttribute('aria-label', description);
    }
    for (const part of symbol.children) {
      const copy = part.cloneNode(true);
      copy.removeAttribute('id');
      svg.append(copy);
    }
  });
  return svg;
}

function illustration(item, mediaUrl) {
  if (!item.image) return item.art && drawing(item.art);
  const url = mediaUrl(item.image, false, false);
  if (!url) return;
  const image = new Image();
  image.alt = '';
  image.loading = 'lazy';
  if (item.image.format !== 'gif') {
    image.src = url;
    return image;
  }

  const still = mediaUrl(item.image, false, true);
  const picture = element('picture');
  const animated = element('source');
  animated.media = '(prefers-reduced-motion: no-preference)';
  animated.srcset = url;
  if (still) {
    image.src = still;
  } else {
    // A freshly selected GIF in the editor has no published still yet.
    const frame = new Image();
    frame.onload = () => {
      const canvas = element('canvas');
      canvas.width = frame.naturalWidth;
      canvas.height = frame.naturalHeight;
      canvas.getContext('2d').drawImage(frame, 0, 0);
      image.src = canvas.toDataURL();
    };
    frame.src = url;
  }
  picture.append(animated, image);
  return picture;
}

function copyWithArt(item, mediaUrl, className) {
  const row = element('div', className);
  const copy = element('div', 'copy');
  if (className !== 'answer') copy.append(element('h2', '', item.title));
  if (item.text) copy.append(element('p', '', item.text));
  row.append(copy);
  const art = illustration(item, mediaUrl);
  if (art) {
    const spot = element('div', 'spot');
    spot.append(art);
    row.append(spot);
  }
  return row;
}

function questions(items, mediaUrl, group) {
  const faq = element('section', 'questions');
  faq.setAttribute('aria-label', 'Preguntas frecuentes');
  items.forEach((item, index) => {
    const details = element('details');
    details.name = 'questions-' + group;
    details.open = index === 0;
    details.append(element('summary', '', item.title), copyWithArt(item, mediaUrl, 'answer'));
    faq.append(details);
  });
  return faq;
}

function openAlbum(photos, start) {
  const dialog = element('dialog', 'viewer');
  dialog.setAttribute('aria-label', 'Fotos de la guardería');
  const image = new Image();
  const caption = element('p');
  const position = element('span', 'position');
  const controls = element('div', 'controls');
  controls.setAttribute('aria-live', 'polite');
  const close = button('Cerrar', 'close', () => dialog.close());
  close.textContent = '×';
  dialog.append(close, image, caption, controls);
  let index = start;

  function show(next) {
    index = (next + photos.length) % photos.length;
    const photo = photos[index];
    image.alt = photo.alt;
    image.src = photo.url;
    caption.textContent = photo.alt;
    position.textContent = index + 1 + ' de ' + photos.length;
  }

  if (photos.length > 1) {
    const back = button('Foto anterior', 'back', () => show(index - 1));
    const forward = button('Foto siguiente', 'forward', () => show(index + 1));
    controls.append(back, position, forward);
    dialog.onkeydown = (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.key === 'ArrowLeft') back.click();
      if (event.key === 'ArrowRight') forward.click();
    };
    // In the same-origin editor preview the outer page owns pinch zoom.
    const viewport = window.frameElement ? window.parent.visualViewport : window.visualViewport;
    const zoomed = () => viewport?.scale > 1;
    let swipe;
    // A second finger can land on the caption or the margin.
    dialog.ontouchstart = (event) => {
      swipe =
        event.target === image && event.touches.length === 1 && !zoomed() ? event.touches[0] : null;
    };
    dialog.ontouchcancel = () => {
      swipe = null;
    };
    dialog.ontouchend = (event) => {
      const first = swipe;
      swipe = null;
      if (!first || event.touches.length || zoomed()) return;
      const last = event.changedTouches[0];
      const dx = last.clientX - first.clientX;
      const dy = last.clientY - first.clientY;
      if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy)) show(index - Math.sign(dx));
    };
  }
  dialog.onclick = (event) => {
    if (event.target === dialog) dialog.close();
  };
  dialog.onclose = () => dialog.remove();
  show(index);
  document.body.append(dialog);
  dialog.showModal();
}

function gallery(content, mediaUrl) {
  const section = element('section', 'gallery');
  section.id = 'lugar';
  const photos = content.photos
    .map((photo) => ({ alt: photo.alt ?? '', url: mediaUrl(photo, true, false) }))
    .filter((photo) => photo.url);

  if (photos.length) {
    const spread = element('div', 'album');
    photos.slice(0, 2).forEach(({ url, alt }, index) => {
      const label = alt || 'Foto ' + (index + 1);
      const item = button('Ampliar · ' + label, '', () => openAlbum(photos, index));
      const image = new Image();
      image.src = url;
      image.alt = alt;
      const more = index === 1 && photos.length > 2;
      const badge = element('span', more ? 'more' : 'zoom', more ? '+' + (photos.length - 2) : '');
      if (more) item.setAttribute('aria-label', 'Ver las ' + photos.length + ' fotos · ' + label);
      badge.setAttribute('aria-hidden', 'true');
      item.append(image, badge);
      spread.append(item);
    });
    section.append(spread);
  }
  section.append(element('h2', '', content.placeTitle), element('p', '', content.placeDescription));
  return section;
}

function sectionsFor(sections, content, mediaUrl) {
  const blocks = element('div', 'sections');
  sections.forEach((section, index) => {
    if (section.kind === 'gallery') {
      blocks.append(gallery(content, mediaUrl));
    } else if (section.kind === 'faq' && section.items.length) {
      blocks.append(questions(section.items, mediaUrl, index));
    } else if (section.kind === 'things' && section.items.length) {
      const list = element('section', 'things');
      for (const item of section.items) list.append(copyWithArt(item, mediaUrl, 'thing'));
      blocks.append(list);
    } else if (section.kind === 'feature') {
      blocks.append(copyWithArt(section, mediaUrl, 'feature'));
    }
  });
  return blocks;
}

function welcome(tab, title, text) {
  const lead = element('div', 'welcome');
  const heading = element('h1', '', title);
  const split = title.indexOf(', ');
  if (split > 0 && split < 18 && split + 2 < title.length) {
    heading.replaceChildren(title.slice(0, split + 2), element('em', '', title.slice(split + 2)));
  }
  lead.append(heading);
  if (text) lead.append(element('p', '', text));
  const scene = drawing(tab.scene, tab.description);
  if (scene) lead.append(scene);
  return lead;
}

export function showGuide(content, mediaUrl, previewTab) {
  const header = document.querySelector('header');
  const main = document.querySelector('main');
  const nav = element('nav');
  nav.setAttribute('aria-label', 'Guía de la guardería');
  for (const tab of tabs) {
    const link = element('a', '', tab.label);
    link.href = tab.hash;
    nav.append(link);
  }
  header.querySelector('#descriptor').textContent = content.descriptor;
  header.querySelector('nav')?.remove();
  header.querySelector('.contact').before(nav);

  function visit(tab) {
    document.querySelector('dialog.viewer')?.close();
    for (const link of nav.children) {
      if (link.hash === tab.hash) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    const [title, ...lines] = content.introduction.trim().split(/\r\n?|\n/);
    const page =
      tab.key === 'home'
        ? { title, text: lines.join('\n').trim(), sections: content.guide.home }
        : content.guide[tab.key];
    main.replaceChildren(
      welcome(tab, page.title, page.text),
      sectionsFor(page.sections, content, mediaUrl),
    );
    if (location.hash === '#lugar') document.getElementById('lugar')?.scrollIntoView();
    else window.scrollTo(0, 0);
  }

  function fromHash() {
    visit(tabs.find((tab) => tab.hash === location.hash) ?? tabs[0]);
  }
  window.onhashchange = fromHash;
  if (previewTab) {
    const selected = tabs.find((tab) => tab.key === previewTab) ?? tabs[0];
    history.replaceState(null, '', selected.hash);
  }
  fromHash();
}
