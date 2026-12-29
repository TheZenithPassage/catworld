// Installed only on the private host, alongside its configured travel shortcuts.
(() => {
  const panel = document.querySelector('#privateViews');
  if (!panel) return;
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
  action.textContent = 'Tocá Actualizar CatWorld para comprobar la última versión disponible. Si hay una actualización, se instala.';
  action.hidden = true;
  const diagnostic = document.createElement('details');
  const heading = document.createElement('summary');
  heading.textContent = 'Datos técnicos';
  diagnostic.append(heading, services);
  block.append(button, status, info, action, diagnostic);
  panel.querySelector('#viewsIntro').after(block);

  let timer, pending, selected, state;
  function showSource() {
    info.textContent = '';
    if (!selected || !state?.target || !['ready', 'current', 'done'].includes(state.phase)) return;
    if (selected.historical)
      info.textContent = 'Estás viendo una captura anterior.';
    else if (selected.dirty)
      info.textContent = 'La captura incluye cambios locales que pueden faltar en la aplicación.';
    else if (state.outside?.includes(selected.head))
      info.textContent = 'La versión de esta captura no estaba incluida en la última comprobación.';
    else if (selected.head !== state.target)
      info.textContent = 'La última versión comprobada puede verse distinta a la captura.';
    else if (state.phase === 'ready')
      info.textContent = 'La captura coincide con la última versión comprobada. Los datos pueden variar.';
    else if (state.phase === 'current')
      info.textContent = 'En la última comprobación, la versión instalada coincidía con la captura. Los datos pueden variar.';
    else
      info.textContent = 'La captura corresponde a la versión instalada. Los datos pueden variar.';
  }
  document.addEventListener('gallery-selection', (event) => {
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
          current: 'Al día en la última comprobación',
          done: 'Actualización lista',
          ready: 'Actualización pendiente en la última comprobación',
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
