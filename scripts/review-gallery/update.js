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
  block.append(button, status, services, info);
  panel.querySelector('#viewsIntro').after(block);

  let timer, pending, selected, state;
  function showSource() {
    const target = state?.target;
    const local = selected && (selected.dirty || state?.outside?.includes(selected.head));
    info.textContent = local
      ? 'Esta captura todavía no está en la candidata.'
      : selected && target && selected.head !== target
        ? 'La captura corresponde a otra revisión.'
        : 'Las capturas y las pruebas interactivas se actualizan por separado.';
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
    if (target) pieces.push('Candidata ' + target.slice(0, 8));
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
        { current: 'Al día', done: 'Actualización lista', ready: 'Disponible para actualizar' }[
          phase
        ] ?? 'Vistas de prueba',
      );
    if (!progress[phase] && at)
      pieces.push(new Date(at).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' }));
    status.textContent = pieces.join(' · ');
    services.replaceChildren(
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
    block.dataset.phase = phase;
    if (button.disabled && panel.open && !document.hidden) timer = setTimeout(() => check(), 2500);
  }
  async function check(start = false) {
    if (pending) return;
    clearTimeout(timer);
    pending = true;
    button.disabled = true;
    status.textContent = start ? progress.checking : status.textContent || 'Consultando el estado…';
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
  document.querySelector('#openViews').addEventListener('click', () => check());
  panel.addEventListener('close', () => clearTimeout(timer));
  document.addEventListener('visibilitychange', () => {
    if (panel.open && !document.hidden) check();
  });
})();
