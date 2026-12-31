'use strict';
const $ = selector => document.querySelector(selector);
const stage = $('#stage');
const viewport = $('#viewport');
const portrait = matchMedia('(max-width: 600px) and (orientation: portrait)');
const deviceNames = {phone:'móvil', laptop:'portátil', desktop:'escritorio'};
const wide = matchMedia('(min-width: 900px)');
const sizes = { phone: [390, 844], laptop: [1366, 768], desktop: [1920, 1080] };
const date = value => new Date(value).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'medium' });
const clock = new Intl.DateTimeFormat('es-AR', {hour:'2-digit', minute:'2-digit', hourCycle:'h23'});
function when(value) {
  const then = new Date(value);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const day = then.toDateString() === today.toDateString() ? 'Hoy' :
    then.toDateString() === yesterday.toDateString() ? 'Ayer' :
    then.toLocaleDateString('es-AR', {
      day:'numeric', month:'short', year:then.getFullYear() === today.getFullYear() ? undefined : 'numeric',
    });
  return day + ', ' + clock.format(then);
}
const searchable = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const from = new URLSearchParams(location.hash.slice(1));
let device = Object.hasOwn(sizes, from.get('device')) ? from.get('device') : wide.matches ? 'laptop' : 'phone';
let side = ['before', 'after', 'both'].includes(from.get('side')) ? from.get('side') : 'after';
let cards = [];
let question, after, before, updates;
let filter = '';
let comparing = false;
const references = new Map();
const frames = new Map();
const seen = key => {
  try { return localStorage.getItem('gallery.viewed.' + key); } catch { return null; }
};
const productCards = (product = filter) => cards.filter(c => !product || c.product === product);
const available = () => comparing ? productCards().filter(hasPair) : productCards();
const keyForFrame = () => question.key + '/' + device;

function referencesFor(card, current, older) {
  const comparable = older.filter(v => v.context === current.context && v.scenario === current.scenario);
  const last = references.has(card.key) ? references.get(card.key) : seen(card.key);
  const previous = comparable.find(v => v.id === last);
  return { comparable, previous, baseline: previous || comparable.at(-1) };
}

function different(current, baseline, view) {
  return Boolean(current.images[view] && baseline?.images[view] &&
    current.images[view] !== baseline.images[view] &&
    (current.equivalent?.[view] ?? current.images[view]) !==
    (baseline.equivalent?.[view] ?? baseline.images[view]));
}

function hasPair(card) {
  const [current, ...older] = card.versions;
  const { baseline } = referencesFor(card, current, older);
  return different(current, baseline, device);
}

function changes(current, baseline) {
  if (!baseline) return '';
  const available = Object.keys(deviceNames).filter(k => current.images[k] && baseline.images[k]);
  if (!available.length) return '';
  const changed = available.filter(k => different(current, baseline, k));
  return changed.length === 3 ? 'Compará en los tres tamaños' :
    changed.length ? 'Compará en ' + changed.map(k => deviceNames[k]).join(' y ') :
    available.length === 3 ? 'Sin cambios visibles' : 'Sin cambios visibles en ' + available.map(k => deviceNames[k]).join(' y ');
}

function showNotice(message) {
  $('#notice').hidden = !message;
  $('#notice').textContent = message;
  $('main').hidden = Boolean(message);
  $('nav').hidden = Boolean(message);
  if (message) document.dispatchEvent(new CustomEvent('gallery-selection', { detail: {} }));
}

function list() {
  const box = $('#list');
  const query = searchable($('#find').value.trim());
  const exit = comparing && filter === $('#products').value;
  const all = productCards($('#products').value);
  const pairs = all.filter(hasPair);
  const shortcut = $('#compareChanges');
  shortcut.hidden = !exit && (Boolean(query) || !pairs.length);
  shortcut.textContent = exit ? 'Ver todas · ' + all.length :
    'Comparar en ' + deviceNames[device] + ' · ' + pairs.length;
  $('#browseTitle').textContent = exit ? 'Cambios en ' + deviceNames[device] : 'Capturas';
  box.replaceChildren();
  for (const card of exit ? pairs : all) {
    const current = card.versions[0];
    if (!searchable(current.title + ' ' + current.context.split(' · ')[0]).includes(query)) continue;
    const button = document.createElement('button');
    const info = document.createElement('small');
    button.setAttribute('aria-current', card === question);
    const name = document.createElement('span');
    name.textContent = current.title;
    const fresh = seen(card.key) !== current.id;
    button.classList.toggle('new', fresh);
    const { baseline } = referencesFor(card, current, card.versions.slice(1));
    const diff = changes(current, baseline);
    info.classList.toggle('changed', diff.startsWith('Compará'));
    info.textContent = ($('#products').options.length > 2 ? card.product + ' · ' : '') +
      (diff || (card.versions.length === 1 ? 'Primera captura' : 'Sin comparación'));
    button.setAttribute('aria-label', [current.title, info.textContent, fresh && 'Nueva'].filter(Boolean).join('. '));
    button.append(name, info);
    button.onclick = () => {
      $('#browse').close();
      filter = $('#products').value;
      comparing = exit;
      navigate(card);
    };
    box.append(button);
  }
  if (!box.childElementCount) box.textContent = 'No encontramos esa captura.';
  box.scrollTop = 0;
}

function navigation() {
  const items = available();
  $('#libraryName').textContent = comparing ? 'Cambios' : 'Galería';
  $('#library').setAttribute('aria-label', comparing ? 'Cambios. Abrir galería de capturas' : 'Abrir galería de capturas');
  const position = items.indexOf(question);
  $('#counter').textContent = (position + 1) + ' de ' + items.length;
  $('#prev').disabled = position <= 0;
  $('#next').disabled = position >= items.length - 1;
}

function openCard(card, revision, reference) {
  if (!card) return showNotice('No encontramos esta captura. Elegí otra en Galería.');
  const versions = card.versions;
  const index = revision ? versions.findIndex(v => v.id === revision) : 0;
  if (index < 0) return showNotice('Esta versión no está disponible. Abrí Galería para ver las actuales.');
  question = card;
  after = versions[index];
  const older = versions.slice(index + 1);
  if (!references.has(card.key)) references.set(card.key, seen(card.key));
  const { comparable, previous, baseline } = referencesFor(card, after, older);
  before = reference ? comparable.find(v => v.id === reference) : baseline;
  if (!index) {
    try { localStorage.setItem('gallery.viewed.' + card.key, after.id); } catch { /* private browsing */ }
  }

  showNotice('');
  $('#title').textContent = after.title;
  $('#caption').textContent = after.caption;
  $('#flow').textContent = card.product + ' · ' + after.context.split(' · ')[0] + ' · ' + when(after.published);
  navigation();
  const times = versions.map(v => when(v.published));
  const label = v => {
    const i = versions.indexOf(v);
    const time = times[i];
    return times.indexOf(time) === times.lastIndexOf(time) ? time : time + ' (' + (versions.length - i) + ')';
  };
  $('#version').replaceChildren(...versions.map((v, i) => new Option((i ? '' : 'Actual · ') + label(v), v.id)));
  $('#version').value = after.id;
  $('#version').closest('label').hidden = versions.length === 1;
  $('#reference').replaceChildren(...comparable.map(v => {
    const prefix = v === previous ? 'Última vista' : v === older[0] ? 'Anterior' :
      v === comparable.at(-1) ? 'Inicial' : '';
    return new Option((prefix ? prefix + ' · ' : '') + label(v), v.id);
  }));
  if (!before) $('#reference').prepend(new Option('Sin referencia comparable', reference || ''));
  $('#reference').value = before?.id || reference || '';
  $('#reference').closest('label').hidden = comparable.length === 0;
  if (!before && !reference) side = 'after';
  render();
}

function render() {
  if (!question) return;
  if (side === 'both' && !wide.matches) side = 'after';
  const view = $('[data-device=' + device + ']').textContent.trim();
  const only = question.versions.length === 1;
  const same = before && after.images[device] && before.images[device] === after.images[device];
  const previous = side === 'before' && !same;
  const historical = previous || after !== question.versions[0];
  document.dispatchEvent(new CustomEvent('gallery-selection', {
    detail: { ...(previous ? before : after)?.source, key: question.key, historical },
  }));
  const note = !before ? (only ? 'Primera captura' : 'Sin comparación') :
    same ? 'Sin cambios en ' + view.toLowerCase() : '';
  $('#subject').textContent = after.title + ' · ' + view;
  $('#comparisonNote').textContent = note;
  $('#comparisonNote').hidden = !note;
  $('#sides').hidden = Boolean(note) && (Boolean(before) || side === 'after');
  $('#comparisonHint').hidden = !note;
  $('#comparisonHint').textContent = only ? 'Primera captura · ' + when(after.published) :
    !before ? 'No hay una captura anterior con la misma vista.' :
    same ? 'Las dos capturas de ' + view.toLowerCase() + ' son iguales.' : '';
  $('#copy').textContent = before && !same ? 'Copiar enlace de la comparación' : 'Copiar enlace de la captura';
  for (const b of document.querySelectorAll('[data-device]')) b.setAttribute('aria-pressed', b.dataset.device === device);
  for (const b of document.querySelectorAll('[data-side]')) b.setAttribute('aria-pressed', b.dataset.side === side);
  const [width, height] = sizes[device];
  const detail = (title, v) => title + ' · ' + v.source.head.slice(0, 8) +
    (v.source.dirty ? ' + cambios locales' : '') + ' · Compilación ' + v.source.build.slice(0, 10) +
    '\nCaptura ' + date(v.captured) + '\nPublicación ' + date(v.published);
  $('#metadata').textContent = [after.context + ' · ' + width + ' × ' + height, detail('Después', after),
    before && detail('Antes', before)].filter(Boolean).join('\n\n');
  $('#copied').textContent = '';
  const pair = side === 'both' && !same;
  const key = [keyForFrame(), after.id, before?.id, pair].join('/');
  if (stage.dataset.comparison !== key) {
    stage.dataset.comparison = key;
    stage.replaceChildren();
    stage.classList.toggle('pair', pair);
    if (before || side !== 'after') addPane('Antes', before, 'before');
    addPane('Después', after, 'after');
  }
  for (const pane of stage.querySelectorAll('.pane')) {
    pane.hidden = !pair && pane.dataset.revision !== (same ? 'after' : side);
  }
  viewport.classList.toggle('reading', device === 'phone' && !frame().fit);
  function addPane(name, version, position) {
    const pane = document.createElement('div');
    pane.className = 'pane';
    pane.dataset.revision = position;
    if (pair) {
      const figure = document.createElement('figure');
      const title = document.createElement('figcaption');
      title.textContent = name;
      figure.append(title, pane);
      stage.append(figure);
    } else stage.append(pane);
    const unavailable = () => {
      const info = document.createElement('p');
      info.textContent = !version ? 'No hay una versión anterior comparable.' :
        'Falta la captura de ' + name + ' en este dispositivo.';
      pane.replaceChildren(info);
    };
    const hash = version?.images[device];
    if (!/^[0-9a-f]{64}$/.test(hash)) {
      unavailable();
      return;
    }
    const img = new Image();
    img.alt = name + ' · ' + version.title + ' · ' + width + ' × ' + height;
    img.onerror = unavailable;
    img.onload = () => {
      if (img.naturalWidth !== width || img.naturalHeight !== height) unavailable();
    };
    img.src = '/media/' + hash + '.png';
    pane.append(img);
  }
  history.replaceState(null, '', comparisonLink());
  draw();
  if (portrait.matches && viewport.classList.contains('reading')) {
    viewport.scrollTop = (frame().position || 0) * (viewport.scrollHeight - viewport.clientHeight);
  }
}

function comparisonLink() {
  const selection = new URLSearchParams({ card: question.key, version: after.id,
    ref: $('#reference').value, device, side });
  if (device === 'phone' && portrait.matches && frame().zoom === 1) {
    if (frame().fit) selection.set('fit', '1');
    else if (frame().position) selection.set('at', Math.round(100 * frame().position));
  }
  return new URL('#' + selection, location.href).href;
}

function navigate(next) {
  if (comparing) return openCard(next);
  const shared = next.versions.some(v => v.id === after?.id);
  openCard(next, shared ? after.id : undefined, shared ? $('#reference').value : undefined);
}

function step(direction) {
  const items = available();
  const next = items[items.indexOf(question) + direction];
  if (next) navigate(next);
}

$('#prev').onclick = () => step(-1);
$('#next').onclick = () => step(1);
$('#library').onclick = () => {
  $('#find').value = '';
  $('#products').value = filter;
  list();
  $('#browse').showModal();
};
$('#find').oninput = list;
$('#products').onchange = list;
$('#compareChanges').onclick = () => {
  $('#browse').close();
  if (comparing && filter === $('#products').value) {
    comparing = false;
    navigation();
    return;
  }
  filter = $('#products').value;
  comparing = true;
  side = 'after';
  openCard(available()[0]);
};
$('#browse').onclose = () => {
  if (question && !available().includes(question)) filter = '';
  if (question && !$('main').hidden) navigation();
};
$('#history').onclick = () => {
  $('#technical').open = false;
  $('#details').showModal();
  $('#details').scrollTop = 0;
};
$('#version').onchange = e => { comparing = false; openCard(question, e.target.value); };
$('#reference').onchange = e => { comparing = false; openCard(question, after.id, e.target.value); };
$('#copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(comparisonLink());
    $('#copied').textContent = 'Enlace copiado en este equipo.';
  } catch {
    $('#copied').textContent = 'Podés copiar el enlace desde la barra del navegador.';
  }
};
for (const b of document.querySelectorAll('[data-device]')) b.onclick = () => {
  if (device !== b.dataset.device) comparing = false;
  device = b.dataset.device;
  navigation();
  render();
};
for (const b of document.querySelectorAll('[data-side]')) b.onclick = () => { side = b.dataset.side; render(); };
wide.onchange = render;
portrait.onchange = render;
viewport.onscroll = () => {
  const range = viewport.scrollHeight - viewport.clientHeight;
  if (question && portrait.matches && device === 'phone' && !frame().fit && range > 0) {
    frame().position = viewport.scrollTop / range;
  }
};

// One normalized focal point per question and viewport. Both versions use it.
function frame() {
  const key = keyForFrame();
  if (!frames.has(key)) frames.set(key, { zoom: 1, x: .5, y: .5 });
  return frames.get(key);
}
function geometry() {
  const area = stage.querySelector('.pane:not([hidden])').getBoundingClientRect();
  const [w, h] = sizes[device];
  const fit = Math.min(area.width / w, area.height / h);
  return { area, width: w * fit * frame().zoom, height: h * fit * frame().zoom };
}
const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
function draw() {
  if (!question || !$('main').getClientRects().length) return;
  const { area, width, height } = geometry();
  if (!width || !height) return;
  const f = frame();
  const x = Math.min(area.width / width / 2, .5);
  const y = Math.min(area.height / height / 2, .5);
  f.x = clamp(f.x, x, 1-x);
  f.y = clamp(f.y, y, 1-y);
  for (const img of stage.querySelectorAll('img')) {
    img.style.width = width + 'px';
    img.style.height = height + 'px';
    img.style.left = area.width / 2 - f.x * width + 'px';
    img.style.top = area.height / 2 - f.y * height + 'px';
  }
  const phone = portrait.matches && device === 'phone';
  $('#fit').textContent = phone && f.zoom === 1 ? (f.fit ? 'Ancho' : 'Ajustar') : Math.round(f.zoom * 100) + ' %';
  $('#fit').setAttribute('aria-label', phone && f.fit && f.zoom === 1 ? 'Ancho de pantalla' : 'Ajustar a la pantalla');
  stage.classList.toggle('magnified', f.zoom > 1);
  $('#less').disabled = f.zoom <= 1;
  $('#more').disabled = f.zoom >= 8;
  stage.style.cursor = f.zoom > 1 ? 'grab' : 'default';
}
function zoom(factor, point) {
  const f = frame();
  const { area, width, height } = geometry();
  const next = clamp(f.zoom * factor, 1, 8);
  if (point) {
    const rect = point.target.closest('.pane')?.getBoundingClientRect() || area;
    f.x += (point.clientX - rect.x - rect.width / 2) / width * (1 - f.zoom / next);
    f.y += (point.clientY - rect.y - rect.height / 2) / height * (1 - f.zoom / next);
  }
  f.zoom = next;
  draw();
}
function pan(dx, dy) {
  const g = geometry();
  frame().x -= dx / g.width;
  frame().y -= dy / g.height;
  draw();
}
new ResizeObserver(draw).observe(stage);
$('#fit').onclick = () => {
  const fit = portrait.matches && device === 'phone' && !(frame().fit && frame().zoom === 1);
  frames.set(keyForFrame(), { zoom: 1, x: .5, y: .5, fit });
  render();
};
$('#more').onclick = () => zoom(1.5);
$('#less').onclick = () => zoom(1 / 1.5);
stage.ondblclick = e => zoom(frame().zoom === 1 ? 2 : 0, e);
stage.onkeydown = e => {
  const action = { '+': () => zoom(1.5), '-': () => zoom(1 / 1.5),
    ArrowLeft: () => pan(50,0), ArrowRight: () => pan(-50,0),
    ArrowUp: () => pan(0,50), ArrowDown: () => pan(0,-50) }[e.key];
  if (action) { e.preventDefault(); action(); }
};
const points = new Map();
stage.onpointerdown = e => {
  stage.setPointerCapture(e.pointerId);
  points.set(e.pointerId, e);
};
stage.onlostpointercapture = e => points.delete(e.pointerId);
stage.onpointermove = e => {
  const last = points.get(e.pointerId);
  if (!last) return;
  points.set(e.pointerId, e);
  if (points.size === 1) pan(e.clientX - last.clientX, e.clientY - last.clientY);
  if (points.size === 2) {
    const other = [...points.values()].find(p => p !== e);
    const distance = p => Math.hypot(p.clientX - other.clientX, p.clientY - other.clientY);
    zoom(distance(e) / Math.max(distance(last), 1), { target: e.target,
      clientX: (e.clientX + other.clientX) / 2, clientY: (e.clientY + other.clientY) / 2 });
  }
};
const panel = $('#comparison');
function expanded() {
  const on = document.fullscreenElement === panel || panel.classList.contains('expanded');
  $('#expand').setAttribute('aria-pressed', on);
  $('#expand').setAttribute('aria-label', on ? 'Salir de pantalla completa' : 'Pantalla completa');
  draw();
}
$('#expand').onclick = async () => {
  if (document.fullscreenElement) return document.exitFullscreen();
  if (panel.requestFullscreen && !panel.classList.contains('expanded')) {
    try { await panel.requestFullscreen(); return; } catch { /* use the in-page view */ }
  }
  panel.classList.toggle('expanded');
  expanded();
};
document.onfullscreenchange = expanded;
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && panel.classList.contains('expanded')) $('#expand').click();
});

function load(incoming, selection) {
  cards = incoming;
  comparing = false;
  filter = '';
  $('#products').replaceChildren(new Option('Todos', ''), ...[...new Set(cards.map(c => c.product))].map(p => new Option(p, p)));
  $('#products').closest('label').hidden = $('#products').options.length <= 2;
  $('#news').hidden = true;
  if (!cards.length) return showNotice('Todavía no hay capturas publicadas.');
  const key = selection?.get('card');
  const card = key ? cards.find(c => c.key === key) : cards[0];
  if (card && device === 'phone' && (selection?.has('at') || selection?.has('fit'))) {
    frames.set(card.key + '/phone', {
      zoom: 1, x: .5, y: .5, fit: selection.get('fit') === '1',
      position: clamp(Number(selection.get('at')) || 0, 0, 100) / 100,
    });
  }
  openCard(card, selection?.get('version'), selection?.get('ref'));
}
let loaded = false;
async function refresh() {
  try {
    const response = await fetch('/index.json', { cache: 'no-store' });
    if (!response.ok) throw Error();
    const data = await response.json();
    if (data.format !== 1 || !Array.isArray(data.cards)) throw Error();
    if (!loaded) {
      load(data.cards, from);
      loaded = true;
    } else if (JSON.stringify(data.cards) !== JSON.stringify(cards)) {
      updates = data.cards;
      $('#news').hidden = false;
    }
  } catch {
    if (!loaded) showNotice('No se pudo abrir la galería. Volvé a cargar la página.');
  }
}
$('#news').onclick = () => { references.clear(); load(updates); };
window.addEventListener('hashchange', () => {
  const selection = new URLSearchParams(location.hash.slice(1));
  if (Object.hasOwn(sizes, selection.get('device'))) device = selection.get('device');
  if (['before','after','both'].includes(selection.get('side'))) side = selection.get('side');
  load(updates || cards, selection);
});
window.addEventListener('focus', refresh);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
refresh();

// Check the small manifest only. Keep the current comparison until the owner opens the new items.
setInterval(() => { if (!document.hidden) refresh(); }, 45000);
