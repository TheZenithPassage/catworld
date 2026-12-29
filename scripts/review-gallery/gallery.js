'use strict';
const $ = selector => document.querySelector(selector);
const stage = $('#stage');
const wide = matchMedia('(min-width: 900px)');
const sizes = { phone: [390, 844], laptop: [1366, 768], desktop: [1920, 1080] };
const date = value => new Date(value).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'medium' });
const label = version => date(version.published) + ' · ' + version.source.head.slice(0, 8);
const from = new URLSearchParams(location.hash.slice(1));
let device = Object.hasOwn(sizes, from.get('device')) ? from.get('device') : wide.matches ? 'laptop' : 'phone';
let side = ['before', 'after', 'both'].includes(from.get('side')) ? from.get('side') : 'after';
let cards = [];
let question, after, before, updates;
let filter = '';
const references = new Map();
const frames = new Map();
const seen = key => {
  try { return localStorage.getItem('gallery.viewed.' + key); } catch { return null; }
};
const available = () => cards.filter(c => !filter || c.product === filter);
const keyForFrame = () => question.key + '/' + device;

function showNotice(message) {
  $('#notice').hidden = !message;
  $('#notice').textContent = message;
  $('main').hidden = Boolean(message);
  $('nav').hidden = Boolean(message);
}

function list() {
  const box = $('#list');
  box.replaceChildren();
  for (const card of available()) {
    const current = card.versions[0];
    const button = document.createElement('button');
    const info = document.createElement('small');
    button.setAttribute('aria-current', card === question);
    button.textContent = current.title;
    info.textContent = (seen(card.key) === current.id ? '' : 'Nueva · ') + card.product + ' · ' + date(current.published);
    button.append(info);
    button.onclick = () => {
      $('#browse').close();
      filter = $('#products').value;
      navigate(card);
    };
    box.append(button);
  }
}

function navigation() {
  const items = available();
  const position = items.indexOf(question);
  $('#counter').textContent = (position + 1) + ' de ' + items.length;
  $('#prev').disabled = position <= 0;
  $('#next').disabled = position >= items.length - 1;
}

function openCard(card, revision, reference) {
  if (!card) return showNotice('No encontramos esta pregunta. Elegí otra en Galería.');
  const versions = card.versions;
  const index = revision ? versions.findIndex(v => v.id === revision) : 0;
  if (index < 0) return showNotice('Esta versión no está disponible. Abrí Galería para ver las actuales.');
  question = card;
  after = versions[index];
  const older = versions.slice(index + 1);
  const comparable = older.filter(v => v.context === after.context && v.scenario === after.scenario);
  if (!references.has(card.key)) references.set(card.key, seen(card.key));
  const last = references.get(card.key);
  const previous = comparable.find(v => v.id === last);
  before = reference ? comparable.find(v => v.id === reference) : previous || comparable.at(-1);
  if (!index) {
    try { localStorage.setItem('gallery.viewed.' + card.key, after.id); } catch { /* private browsing */ }
  }

  showNotice('');
  document.dispatchEvent(new CustomEvent('gallery-selection', {detail: after.source}));
  $('#title').textContent = after.title;
  $('#caption').textContent = after.caption;
  $('#flow').textContent = card.product + ' / ' + after.context.split(' · ')[0] + ' · Datos ficticios';
  navigation();
  $('#version').replaceChildren(...versions.map((v, i) => new Option((i ? '' : 'Actual · ') + label(v), v.id)));
  $('#version').value = after.id;
  $('#reference').replaceChildren(...comparable.map(v => {
    const prefix = [v === previous && 'Última vista', v === older[0] && 'Anterior', v === versions.at(-1) && 'Inicial'].filter(Boolean);
    return new Option(prefix.join(' · ') + (prefix.length ? ' · ' : '') + label(v), v.id);
  }));
  if (!before) $('#reference').prepend(new Option('Sin referencia comparable', reference || ''));
  $('#reference').value = before?.id || reference || '';
  $('#reference').disabled = comparable.length === 0;
  render();
}

function render() {
  if (!question) return;
  if (side === 'both' && !wide.matches) side = 'after';
  for (const b of document.querySelectorAll('[data-device]')) b.setAttribute('aria-pressed', b.dataset.device === device);
  for (const b of document.querySelectorAll('[data-side]')) b.setAttribute('aria-pressed', b.dataset.side === side);
  const [width, height] = sizes[device];
  const detail = (title, v) => title + ' · ' + v.source.head.slice(0, 8) +
    (v.source.dirty ? ' + cambios locales' : '') + ' · Compilación ' + v.source.build.slice(0, 10) +
    '\nCaptura ' + date(v.captured) + '\nPublicación ' + date(v.published);
  $('#metadata').textContent = [after.context + ' · ' + width + ' × ' + height, detail('Después', after),
    before && detail('Antes', before)].filter(Boolean).join('\n\n');
  $('#copied').textContent = '';
  stage.replaceChildren();
  stage.classList.toggle('pair', side === 'both');
  for (const [name, version] of side === 'both' ? [['Antes', before], ['Después', after]] :
    side === 'before' ? [['Antes', before]] : [['Después', after]]) {
    const pane = document.createElement('div');
    pane.className = 'pane';
    if (side === 'both') {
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
      continue;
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
  const link = new URLSearchParams({ card: question.key, version: after.id,
    ref: $('#reference').value, device, side });
  history.replaceState(null, '', '#' + link);
  draw();
}

function navigate(next) {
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
  $('#products').value = filter;
  list();
  $('#browse').showModal();
};
$('#products').onchange = e => { filter = e.target.value; list(); };
$('#browse').onclose = () => {
  if (question && !available().includes(question)) filter = '';
  if (question && !$('main').hidden) navigation();
};
$('#history').onclick = () => $('#details').showModal();
$('#version').onchange = e => openCard(question, e.target.value);
$('#reference').onchange = e => openCard(question, after.id, e.target.value);
$('#copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    $('#copied').textContent = 'Enlace copiado en este equipo.';
  } catch {
    $('#copied').textContent = 'Podés copiar el enlace desde la barra del navegador.';
  }
};
for (const b of document.querySelectorAll('[data-device]')) b.onclick = () => { device = b.dataset.device; render(); };
for (const b of document.querySelectorAll('[data-side]')) b.onclick = () => { side = b.dataset.side; render(); };
wide.onchange = render;

// One normalized focal point per question and viewport. Both versions use it.
function frame() {
  const key = keyForFrame();
  if (!frames.has(key)) frames.set(key, { zoom: 1, x: .5, y: .5 });
  return frames.get(key);
}
function geometry() {
  const area = stage.querySelector('.pane').getBoundingClientRect();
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
  $('#fit').textContent = Math.round(f.zoom * 100) + ' %';
  $('#fit').setAttribute('aria-label', $('#fit').textContent + ' · Ajustar a la pantalla');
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
$('#fit').onclick = () => { frames.delete(keyForFrame()); draw(); };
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
  filter = '';
  $('#products').replaceChildren(new Option('Todos', ''), ...[...new Set(cards.map(c => c.product))].map(p => new Option(p, p)));
  $('#news').hidden = true;
  if (!cards.length) return showNotice('Todavía no hay capturas publicadas.');
  const key = selection?.get('card');
  openCard(key ? cards.find(c => c.key === key) : cards[0], selection?.get('version'), selection?.get('ref'));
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
