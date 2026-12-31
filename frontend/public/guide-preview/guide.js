const tabs = [
  {
    key: 'home',
    hash: '#la-guarderia',
    label: 'La guardería',
    scene: 'rambla',
    description: 'Un gato en la Rambla de Mar del Plata, junto al lobo de piedra',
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

// Public media has a URL immediately. Private preview media comes through the editor.
function withMedia(source, use) {
  if (source instanceof Promise) source.then(use);
  else use(source);
}

function illustration(item, mediaUrl) {
  if (!item.image) return item.art && drawing(item.art);
  const source = mediaUrl(item.image, false, false);
  if (!source) return;
  const image = new Image();
  image.alt = '';
  image.loading = 'lazy';
  if (item.image.format !== 'gif') {
    withMedia(source, (url) => {
      if (url) image.src = url;
      else image.remove();
    });
    return image;
  }

  const picture = element('picture');
  const animated = element('source');
  animated.media = '(prefers-reduced-motion: no-preference)';
  picture.append(animated, image);
  withMedia(source, (url) => {
    if (!url) {
      picture.remove();
      return;
    }

    animated.srcset = url;
    withMedia(mediaUrl(item.image, false, true), (still) => {
      if (still) {
        image.src = still;
        return;
      }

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
    });
  });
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

function openAlbum(photos, start, trigger) {
  const dialog = element('dialog', 'viewer');
  dialog.setAttribute('aria-label', 'Fotos de la guardería');
  const picture = element('div', 'viewer-picture');
  const feedback = element('p');
  feedback.setAttribute('role', 'status');
  const caption = element('p');
  picture.append(feedback, caption);
  const position = element('span', 'position');
  const controls = element('div', 'controls');
  controls.setAttribute('aria-live', 'polite');
  const close = button('Cerrar', 'close', () => dialog.close());
  close.textContent = '×';
  dialog.append(close, picture, controls);
  let index = start;
  let activeImage;

  function show(next) {
    index = (next + photos.length) % photos.length;
    const photo = photos[index];
    activeImage?.remove();
    const image = new Image();
    activeImage = image;
    image.hidden = true;
    image.alt = photo.alt;
    caption.textContent = photo.alt;
    position.textContent = index + 1 + ' de ' + photos.length;
    feedback.textContent = 'Cargando foto…';
    image.onload = () => {
      if (activeImage !== image || !dialog.open) return;
      image.hidden = false;
      feedback.textContent = '';
    };
    image.onerror = () => {
      if (activeImage !== image || !dialog.open) return;
      feedback.textContent = 'No pudimos cargar esta foto.';
    };
    picture.prepend(image);
    withMedia(photo.source, (url) => {
      if (activeImage !== image || !dialog.open) return;
      if (url) image.src = url;
      else feedback.textContent = 'No pudimos cargar esta foto.';
    });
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
        event.target === activeImage && event.touches.length === 1 && !zoomed()
          ? event.touches[0]
          : null;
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
  document.body.append(dialog);
  trigger.focus({ preventScroll: true });
  dialog.showModal();
  show(index);
}

function gallery(content, mediaUrl, reviewsUrl) {
  const section = element('section', 'gallery');
  section.id = 'lugar';
  const photos = content.photos
    .map((photo) => ({ alt: photo.alt ?? '', source: mediaUrl(photo, true, false) }))
    .filter((photo) => photo.source);

  if (photos.length) {
    const spread = element('div', 'album');
    photos.slice(0, 2).forEach(({ source, alt }, index) => {
      const label = alt || 'Foto ' + (index + 1);
      const secondary = index === 1;
      const count = 'Ver las ' + photos.length + ' fotos';
      const item = button(
        secondary ? count + ' · ' + label : 'Ampliar · ' + label,
        secondary ? 'album-secondary' : '',
        () => openAlbum(photos, index, item),
      );
      const image = new Image();
      image.alt = alt;
      if (secondary) image.loading = 'lazy';
      withMedia(source, (url) => {
        if (url) image.src = url;
      });
      const more = secondary && photos.length > 2;
      const badge = element('span', more ? 'more' : 'zoom', more ? '+' + (photos.length - 2) : '');
      badge.setAttribute('aria-hidden', 'true');
      item.append(image, badge);
      if (secondary) item.append(element('span', 'album-count', count));
      spread.append(item);
    });
    section.append(spread);
  }
  section.append(element('h2', '', content.placeTitle), element('p', '', content.placeDescription));
  const reviews = element('a', 'reviews');
  const arrow = element('span', '', '↗');
  arrow.setAttribute('aria-hidden', 'true');
  reviews.append(element('span', '', 'Opiniones en Google Maps'), arrow);
  if (reviewsUrl) {
    reviews.href = reviewsUrl;
    reviews.target = '_blank';
    reviews.rel = 'noopener noreferrer';
    reviews.setAttribute('aria-label', 'Opiniones en Google Maps (se abre en otra pestaña)');
  }
  section.append(reviews);
  return section;
}

function sectionsFor(sections, content, mediaUrl, reviewsUrl) {
  const blocks = element('div', 'sections');
  sections.forEach((section, index) => {
    if (section.kind === 'gallery') {
      blocks.append(gallery(content, mediaUrl, reviewsUrl));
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

function welcome(tab) {
  const lead = element('div', 'welcome');
  const scene = drawing(tab.scene, tab.description);
  if (scene) lead.append(scene);
  return lead;
}

function setWelcomeCopy(lead, title, text) {
  lead.querySelector('h1')?.remove();
  lead.querySelector('p')?.remove();
  const heading = element('h1', '', title);
  const split = title.indexOf(', ');
  if (split > 0 && split < 18 && split + 2 < title.length) {
    heading.replaceChildren(title.slice(0, split + 2), element('em', '', title.slice(split + 2)));
  }
  lead.prepend(heading);
  if (text) heading.after(element('p', '', text));
}

export function setupTheme(preference, remember) {
  const system = matchMedia('(prefers-color-scheme: dark)');
  const toggle = button('Modo oscuro', 'theme', () => {
    preference = isDark() ? 'light' : 'dark';
    apply();
    remember?.(preference);
  });
  toggle.setAttribute('role', 'switch');
  toggle.innerHTML = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
         stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path class="day" d="M20.5 14A9 9 0 0 1 10 3.5 9 9 0 1 0 20.5 14Z"/>
      <g class="night">
        <circle cx="12" cy="12" r="4"/>
        <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>
      </g>
    </svg>`;
  const header = document.querySelector('header');
  const placeholder = header.querySelector('[data-theme-placeholder]');
  if (placeholder) placeholder.replaceWith(toggle);
  else header.append(toggle);

  function isDark() {
    return preference ? preference === 'dark' : system.matches;
  }

  function apply() {
    const dark = isDark();
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    toggle.setAttribute('aria-checked', String(dark));
    toggle.title = dark ? 'Activar modo claro' : 'Activar modo oscuro';
    const color = document.querySelector('meta[name="theme-color"]');
    if (color) color.content = dark ? '#191714' : '#fff9f1';
  }

  system.addEventListener('change', apply);
  apply();
}

function guideFooter(tab, enableFooter) {
  const footer = element('footer');
  footer.innerHTML = `
    <div class="footer-row">
      <div class="identity">
        <svg viewBox="0 0 76 56" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle class="day" cx="47" cy="27" r="13" fill="var(--orange)"/>
          <path class="night" d="M53 8a13 13 0 1 0 10 20A15 15 0 0 1 53 8Z" fill="var(--orange)"/>
          <path class="night" d="m38 6 1 3 3 1-3 1-1 3-1-3-3-1 3-1zM66 14v6m-3-3h6" stroke="var(--plum)" stroke-width="1.2"/>
          <path class="day" d="M48 8q4-3 8 .5q2-5 7-5M60 16q3-4 6 0q1-3 5-4" stroke="var(--plum)" stroke-width="1.7"/>
          <path d="M8 41q7-6 14-4q8-2 17 2l12 3" fill="var(--paper)" stroke="var(--plum)" stroke-width="2"/>
          <g stroke="var(--plum)" stroke-width="1.85">
            <path d="m17 37 4-20h7l4 20" fill="var(--paper)"/>
            <path d="m20 23 9 2 .8 6-10.9-3Z" stroke="none" fill="var(--orange)"/>
            <path d="M20 17v-6h9v6M18 17h13M24.5 3v3M17.5 11l7-5 7 5Z" fill="var(--orange)"/>
          </g>
          <path d="M3 43q6 4 12 0t12 0 12 0 12 0 12 0 10 0M19 50q5 3 10 0t11 0M49 50q5 3 10 0" stroke="var(--sea)" stroke-width="2.1"/>
        </svg>
        <div><strong>Cat World</strong><small>Mar del Plata</small></div>
      </div>
      <button type="button" class="share" disabled>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V2m-5 5 5-5 5 5M6 10H4a1 1 0 0 0-1 1v9a1.5 1.5 0 0 0 1.5 1.5h15A1.5 1.5 0 0 0 21 20v-9a1 1 0 0 0-1-1h-2"/></svg>
        <span>Compartir</span>
      </button>
    </div>
    <p role="status"></p>
    <div class="signature">
      <span>Web y sistema de gestión por</span>
      <a class="credit">N. Sanchez <svg viewBox="0 0 14 14" stroke="currentColor" fill="none" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 11.5 11 3M4 3h7v7"/></svg></a>
    </div>`;
  footer.querySelector('.share').setAttribute('aria-label', 'Compartir «' + tab.label + '»');
  // The editor never receives a public URL, a sharing handler or an external link.
  enableFooter?.(footer, tab);
  return footer;
}

export function showGuide(
  content,
  mediaUrl,
  { previewTab, enableFooter, reviewsUrl, appendHome } = {},
) {
  const header = document.querySelector('header');
  const main = document.querySelector('main');
  const nav = element('nav');
  nav.setAttribute('aria-label', 'Guía de la guardería');
  for (const tab of tabs) {
    const link = element('a');
    link.href = tab.hash;
    link.append(element('span', '', tab.label));
    nav.append(link);
  }
  header.querySelector('nav')?.remove();
  const contact = header.querySelector('.contact');
  contact.before(nav);
  const hasReadingContact = previewTab || contact.matches('a[href]');

  function isInViewport(node) {
    const { top, bottom } = node.getBoundingClientRect();
    return bottom > 0 && top < window.innerHeight;
  }

  let leaveHome;
  let cancelOffsetRetry;
  function visit(tab, reading) {
    cancelOffsetRetry?.();
    cancelOffsetRetry = undefined;
    leaveHome?.();
    document.querySelector('dialog.viewer')?.close();
    for (const link of nav.children) {
      if (link.hash === tab.hash) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    const lead = welcome(tab);
    main.replaceChildren(lead);
    document.querySelector('footer')?.remove();
    window.scrollTo(0, 0);
    if (content instanceof Promise) {
      main.setAttribute('aria-busy', 'true');
      setWelcomeCopy(lead, tab.label);
      const notice = setTimeout(() => {
        if (lead.isConnected) lead.querySelector('h1').after(element('p', '', 'Cargando la guía…'));
      }, 250);
      content.then((published) => {
        clearTimeout(notice);
        if (!lead.isConnected) return;
        content = published;
        render(tab, lead, reading);
      });
    } else {
      render(tab, lead, reading);
    }
  }

  function render(tab, lead, reading) {
    header.querySelector('#descriptor').textContent = content.descriptor;
    const [title, ...lines] = content.introduction.trim().split(/\r\n?|\n/);
    const page =
      tab.key === 'home'
        ? {
            title,
            text: lines.join('\n').trim(),
            sections: content.guide?.home ?? [{ kind: 'gallery' }],
          }
        : (content.guide?.[tab.key] ?? { title: tab.label, sections: [] });
    const sections = sectionsFor(page.sections, content, mediaUrl, reviewsUrl);
    if (hasReadingContact && tab.key !== 'home' && sections.childElementCount) {
      const action = element(
        previewTab ? 'span' : 'a',
        'reading-contact',
        contact.textContent.trim(),
      );
      if (!previewTab) action.href = contact.href;
      sections.append(action);
    }
    if (!content.guide) {
      sections.append(
        element('p', '', 'No pudimos cargar la guía completa. Probá recargar la página.'),
      );
    }
    setWelcomeCopy(lead, page.title, page.text);
    main.append(sections);
    main.removeAttribute('aria-busy');
    leaveHome = tab.key === 'home' ? appendHome?.(sections) : undefined;
    main.after(guideFooter(tab, enableFooter));
    if (reading) {
      const questions = sections.querySelectorAll('.questions details');
      questions.forEach((question, index) => {
        question.open = reading.openQuestions.includes(index);
      });
      window.scrollTo(0, reading.y);
      if (tab.key === 'home' && appendHome && window.scrollY < reading.y) {
        cancelOffsetRetry = retryOffsetWhenSectionsGrow(sections, reading.y);
      }
      const summary = questions[reading.focusedQuestion]?.firstElementChild;
      if (summary) {
        summary.focus({ preventScroll: true });
        if (reading.focusedQuestionWasVisible) {
          // Check visibility after the browser finishes handling the fragment.
          requestAnimationFrame(() => {
            if (document.activeElement === summary && !isInViewport(summary)) {
              summary.scrollIntoView({ block: 'nearest' });
            }
          });
        }
      }
    } else if (location.hash === '#lugar') {
      document.getElementById('lugar')?.scrollIntoView();
    }
  }

  function retryOffsetWhenSectionsGrow(sections, desiredOffset) {
    // The optional home gallery may make the saved position reachable again.
    const limitedOffset = window.scrollY;
    const addedSections = new MutationObserver(() => {
      cancel();
      if (window.scrollY === limitedOffset) window.scrollTo(0, desiredOffset);
    });
    function cancelIfMoved() {
      if (window.scrollY !== limitedOffset) cancel();
    }
    function cancel() {
      addedSections.disconnect();
      window.removeEventListener('scroll', cancelIfMoved);
    }
    window.addEventListener('scroll', cancelIfMoved);
    addedSections.observe(sections, { childList: true });
    return cancel;
  }

  function fromHash() {
    visit(tabs.find((tab) => tab.hash === location.hash) ?? tabs[0]);
  }
  if (previewTab) {
    const selected = tabs.find((tab) => tab.key === previewTab) ?? tabs[0];
    history.replaceState(null, '', selected.hash);
    window.onhashchange = fromHash;
    fromHash();
    return;
  }

  // Keep the reading state with each entry for this live document.
  const readings = new Map();
  const documentId = Math.random().toString(36);
  let nextEntry = 0;
  let currentEntry;
  history.scrollRestoration = 'manual';
  function fromHistory() {
    const entry = history.state?.guideEntry;
    if (entry && entry === currentEntry) return;
    if (currentEntry && !main.hasAttribute('aria-busy')) {
      const questions = [...main.querySelectorAll('.questions details')];
      const focusedQuestion = questions.findIndex(
        (question) => question.firstElementChild === document.activeElement,
      );
      readings.set(currentEntry, {
        y: window.scrollY,
        openQuestions: questions.flatMap((question, index) => (question.open ? [index] : [])),
        focusedQuestion,
        focusedQuestionWasVisible: focusedQuestion >= 0 && isInViewport(document.activeElement),
      });
    }
    currentEntry = entry ?? documentId + ':' + ++nextEntry;
    if (!entry) history.replaceState({ ...history.state, guideEntry: currentEntry }, '');
    visit(tabs.find((tab) => tab.hash === location.hash) ?? tabs[0], readings.get(currentEntry));
  }
  // On traversal, capture the outgoing view before the browser handles the fragment.
  window.onpopstate = fromHistory;
  window.onhashchange = fromHistory;
  fromHistory();
}
