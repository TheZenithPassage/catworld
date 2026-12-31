// Installed only on the private host, alongside its configured travel shortcuts.
(() => {
  const panel = document.querySelector('#privateViews');
  if (!panel) return;
  const intro = panel.querySelector('#viewsIntro');
  const stay = panel.querySelector('#testStay');
  const adminOrigin = ['http:', 'https:'].includes(stay?.protocol) ? stay.origin : undefined;
  const otherLinks = [...panel.querySelectorAll('a:not([id])')];
  const emptyStay = otherLinks.find(
    (link) => link.origin === adminOrigin && link.pathname === '/stays/new' && !link.search && !link.hash,
  );
  const existing = new Map([
    ['catworld-stay-deposit', stay],
    ['catworld-stay-empty', emptyStay],
    ['catworld-stay-create-unconfirmed', emptyStay],
    ['catworld-family-request', panel.querySelector('#testForm')],
    [
      'catworld-guide',
      otherLinks.find((link) => link.protocol === 'https:' && link.origin !== adminOrigin && link.pathname === '/'),
    ],
  ]);
  const calendar = ['/calendar', 'Calendario'];
  const stays = ['/stays', 'Estadías'];
  const quote = ['/stays/quote', 'Cotizar'];
  const intake = ['/cat-intake', 'Fichas recibidas'];
  const destinations = new Map([
    ['catworld-sign-in', ['/login', 'Iniciar sesión']],
    ['catworld-quote-copy', quote],
    ['catworld-quote-copy-recovery', quote],
    ['catworld-quote-edit', quote],
    ['catworld-calendar', calendar],
    ['catworld-filtered-calendar', calendar],
    ['catworld-filtered-day', calendar],
    ['catworld-day-retry', calendar],
    ['catworld-stay-results', stays],
    ['catworld-stay-dialog', stays],
    ['catworld-stay-create-unconfirmed', ['/stays/new', 'Crear estadía']],
    ['catworld-stay-memory', ['/stays?statusFilter=CHECKED_OUT', 'Estadías finalizadas']],
    ['catworld-outstanding-balance', ['/payments', 'Pagos']],
    ['catworld-payment-balance-rejection', ['/payments', 'Pagos']],
    ['catworld-intake-inbox', intake],
    ['catworld-intake-review', intake],
    ['catworld-guide-editor-return', ['/web-publica', 'Editor de la web pública']],
  ]);
  const shortcut = document.createElement('a');
  shortcut.target = '_blank';
  shortcut.rel = 'noopener noreferrer';
  const originalPosition = document.createComment('Original shortcut position');
  let highlighted;

  function showDestination(key) {
    if (highlighted) {
      delete highlighted.dataset.previewDestination;
      if (highlighted === shortcut) shortcut.remove();
      else originalPosition.replaceWith(highlighted);
    }
    highlighted = existing.get(key);
    const route = destinations.get(key);
    if (highlighted) highlighted.before(originalPosition);
    else if (route && adminOrigin) {
      const [path, title] = route;
      shortcut.href = new URL(path, adminOrigin).href;
      shortcut.textContent = title;
      highlighted = shortcut;
    }
    if (highlighted) {
      highlighted.dataset.previewDestination = '';
      intro.after(highlighted);
    }
  }

  const labels = { app: 'Servidor', frontend: 'Administración y ficha', site: 'Web pública' };
  const progress = {
    checking: 'Comprobando versiones…',
    building: 'Preparando',
    activating: 'Actualizando',
    verifying: 'Comprobando',
    recovering: 'Recuperando la versión anterior de',
  };
  const block = document.createElement('section');
  block.className = 'preview-update';
  panel.querySelector('.checked')?.remove();
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Actualizar CatWorld';
  button.disabled = true;
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  const services = document.createElement('ul');
  const info = document.createElement('p');
  const action = document.createElement('p');
  action.textContent = 'Busca la última versión e instala solo los cambios pendientes.';
  action.hidden = true;
  const diagnostic = document.createElement('details');
  const heading = document.createElement('summary');
  heading.textContent = 'Datos técnicos';
  diagnostic.append(heading, services);
  block.append(button, status, info, action, diagnostic);
  intro.after(block);

  let timer, pending, selected, state;
  function showSource() {
    info.textContent = '';
    if (!selected?.head || !state?.target || !['ready', 'current', 'done'].includes(state.phase)) return;
    if (selected.historical)
      info.textContent = 'Estás viendo una captura anterior.';
    else if (selected.dirty)
      info.textContent = 'La captura incluye cambios locales que pueden faltar en la aplicación.';
    else if (state.outside?.includes(selected.head))
      info.textContent = 'La última comprobación no incluía la versión de esta captura.';
    else if (selected.head !== state.target)
      info.textContent = 'La versión comprobada puede verse distinta.';
    else
      info.textContent = 'La captura coincide con la versión comprobada.';
  }
  document.addEventListener('gallery-selection', (event) => {
    if (event.detail.key !== selected?.key) showDestination(event.detail.key);
    selected = event.detail;
    showSource();
  });
  function render(result) {
    state = result;
    showSource();
    const { phase, service, at, active, target, recovered } = result;
    const pieces = [];
    if (progress[phase])
      pieces.push([progress[phase], labels[service]].filter(Boolean).join(' · '));
    else if (phase === 'failed') {
      pieces.push(
        service
          ? 'No se pudo actualizar ' + labels[service] + '.'
          : 'No se pudo comprobar la actualización.',
      );
      if (recovered === true) pieces.push('Se recuperó la versión anterior.');
      if (recovered === false) pieces.push('Revisá el servicio antes de usarlo.');
    } else if (phase === 'interrupted')
      pieces.push('Actualización interrumpida. Volvé a comprobar.');
    else
      pieces.push(
        {
          current: 'Estaba al día',
          done: 'Actualización lista',
          ready: 'Se detectaron cambios',
        }[phase] ?? 'Vistas de prueba',
      );
    if (!progress[phase] && at)
      pieces.push(new Date(at).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' }));
    status.textContent = pieces.join(' · ');
    const revision = document.createElement('li');
    revision.textContent = target ? 'Última versión comprobada · ' + target.slice(0, 8) : '';
    services.replaceChildren(
      revision,
      ...Object.entries(labels).map(([key, title]) => {
        const row = document.createElement('li');
        const value = active?.[key];
        row.textContent =
          title +
          ' · ' +
          (value?.revision?.slice(0, 8) ?? 'Sin comprobar') +
          (value?.ok === true ? ' · disponible' : value?.ok === false ? ' · sin verificar' : '');
        return row;
      }),
    );
    button.disabled = Boolean(progress[phase]);
    action.hidden = button.disabled;
    block.dataset.phase = phase;
    if (button.disabled && panel.open && !document.hidden) timer = setTimeout(() => check(), 2500);
  }
  async function check(start = false) {
    if (pending) return;
    clearTimeout(timer);
    pending = true;
    button.disabled = true;
    if (start || !progress[state?.phase]) {
      state = undefined;
      showSource();
      action.hidden = true;
      services.replaceChildren();
      status.textContent = start ? progress.checking : 'Consultando el estado…';
    }
    try {
      const response = await fetch('/preview-update', {
        method: start ? 'POST' : 'GET',
        cache: 'no-store',
        redirect: 'error',
        headers: start ? { 'X-CatWorld-Action': 'update' } : {},
      });
      if (!response.ok) throw Error();
      render(await response.json());
    } catch {
      status.textContent =
        'No se pudo comprobar el estado. Volvé a abrir la galería para verificar tu acceso.';
      services.replaceChildren();
    } finally {
      pending = false;
    }
  }
  button.addEventListener('click', () => check(true));
  document.querySelector('#openViews').addEventListener('click', () => {
    diagnostic.open = false;
    check();
  });
  panel.addEventListener('close', () => clearTimeout(timer));
  document.addEventListener('visibilitychange', () => {
    if (panel.open && !document.hidden) check();
  });
})();
