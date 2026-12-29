export const pr = 'refs/pull/492/head';
export const branch = 'refs/heads/feature/boarding-workflows-1-3';
export const units = ['app', 'frontend', 'site'];
export function sourceRevision(refs) {
  const values = new Map(
    refs
      .trim()
      .split(/\r?\n/)
      .map((line) => line.split('\t').reverse()),
  );
  const target = values.get(pr);
  if (!/^[a-f0-9]{40}$/.test(target) || target !== values.get(branch))
    throw Error('Candidate mismatch');
  return target;
}

// Mirror the two Docker contexts and the website's three code mounts.
export function affected(files) {
  const inputs = {
    app: /^(?:src\/main\/|\.mvn\/|mvnw$|pom\.xml$|Dockerfile$|\.dockerignore$)/,
    frontend:
      /^frontend\/(?:src\/|public\/|intake-site\/|docker-entrypoint\.d\/|(?:nginx[^/]*\.conf|package(?:-lock)?\.json|angular\.json|tsconfig[^/]*\.json|Dockerfile|\.dockerignore)$)/,
    site: /^(?:public-site\/|public-site\.nginx\.conf$|frontend\/public\/guide-preview\/)/,
  };
  return units.filter((unit) => files.some((path) => inputs[unit].test(path)));
}

// Bind mounts and the effective Compose configuration follow the reused artifact.
export function activationRevision(unit, current, chosenImage, target) {
  return unit === 'site' || chosenImage !== current.image ? target : current.revision;
}

// Build everything first. Commit each independently verified unit, never the intended target.
export async function refresh(io, announce = () => {}) {
  const state = { completed: [] };
  const emit = (phase, service) => {
    const event = { ...state, phase, service, at: new Date().toISOString() };
    announce(structuredClone(event));
    return event;
  };
  let unit;
  let changed = false;
  try {
    emit('checking');
    Object.assign(state, await io.plan());
    if (!state.services.length) return emit('current');
    for (unit of state.services) {
      emit('building', unit);
      await io.build(unit);
    }
    for (unit of state.services) {
      emit('activating', unit);
      changed = true;
      await io.activate(unit);
      emit('verifying', unit);
      await io.verify(unit);
      state.active = (await io.save(unit)) ?? state.active;
      changed = false;
      state.completed.push(unit);
    }
    const unavailable = units.find((s) => state.active?.[s]?.ok === false);
    if (unavailable) return emit('failed', unavailable);
    return emit('done');
  } catch {
    if (changed) {
      emit('recovering', unit);
      try {
        await io.rollback(unit);
        state.recovered = true;
      } catch {
        state.recovered = false;
      }
    }
    if (io.observe) state.active = await io.observe().catch(() => undefined);
    return emit('failed', unit);
  }
}
