// Installed on the owner's Windows host. Configuration and the private overrides stay outside Git.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { readFile, writeFile, rename, mkdir, mkdtemp, copyFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import {
  activationRevision,
  affected,
  units,
  pr,
  branch,
  sourceRevision,
  refresh,
} from './preview.mjs';

const run = promisify(execFile);
const repo = 'TheZenithPassage/catworld';
const remote = 'https://github.com/' + repo + '.git';
const initial = '8778e3fc4c04f0b356701085c8ca9d23efc13e39';
const approved = '3ed51d991dd077c2968c1790b9bfd487307613d9';
const database = 'catworld-private-db-1';
const privateFiles = [
  'compose.prod.yml',
  'compose.public-site-admin.yml',
  'compose.cat-intake.yml',
  'private.yml',
];
const webFiles = ['compose.public-site.yml', 'site-private.yml'];
const project = (s) => (s === 'site' ? 'catworld-private-web' : 'catworld-private');
const name = (s) => project(s) + '-' + s + '-1';
const text = (path) => readFile(path, 'utf8');
const readJSON = async (path) => JSON.parse(await text(path));
function ensure(ok, reason) {
  if (!ok) throw Error(reason);
}
const assertSha = (sha) => ensure(/^[0-9a-f]{40}$/.test(sha), 'Invalid revision');
const clean = Object.fromEntries(
  Object.entries(process.env).filter(
    ([k]) =>
      !/^(?:COMPOSE_|DOCKER_|DB_|MYSQL_|CATWORLD_|PRACTICE_|SPRING_|BUSINESS_|FRONTEND_|BACKEND_)/i.test(
        k,
      ),
  ),
);
const options = { windowsHide: true, timeout: 60000, maxBuffer: 16 * 1024 * 1024, env: clean };
async function command(exe, args, opts) {
  return (await run(exe, args, { ...options, ...opts })).stdout.trim();
}
const docker = (...args) => command('docker', ['--context', 'desktop-linux', ...args]);
const inspect = (container, format) => docker('inspect', '--format', format, container);
const inspectImage = async (image) =>
  JSON.parse(
    await docker(
      'image',
      'inspect',
      '--format',
      '[{{json .Id}},{{json (index .Config.Labels "org.opencontainers.image.revision")}}]',
      image,
    ),
  );
const label = (key) => '{{json (index .Config.Labels "' + key + '")}}';
const format =
  '[' +
  [
    '{{json .Config.Image}}',
    '{{json .Image}}',
    '{{json .State.Running}}',
    label('org.opencontainers.image.revision'),
    label('com.docker.compose.config-hash'),
    label('com.docker.compose.project'),
    label('com.docker.compose.service'),
  ].join(',') +
  ']';
async function running(s) {
  const [image, id, up, revision, hash, group, service] = JSON.parse(
    await inspect(name(s), format),
  );
  assertSha(revision);
  ensure(group === project(s) && service === s, 'Unexpected service');
  return { image, id, up, revision, hash };
}
async function probe(unit) {
  async function get(suffix) {
    const response = await fetch('http://127.0.0.1:' + suffix, {
      redirect: 'error',
      signal: AbortSignal.timeout(3500),
    });
    ensure(response.ok, 'Unavailable');
    return response.text();
  }
  if (unit === 'app') {
    // The JRE image has bash, but no HTTP client. Check its own listener even if nginx is absent.
    await docker(
      'exec',
      name('app'),
      'bash',
      '-c',
      'exec 3<>/dev/tcp/127.0.0.1/8080 && printf "GET /api/auth/session HTTP/1.0\\r\\nHost: localhost\\r\\n\\r\\n" >&3 && read -r -t 4 version status rest <&3 && test "$status" = 200',
    );
    return true;
  }
  if (unit === 'viaProxy') {
    const session = JSON.parse(await get('4430/api/auth/session'));
    return session.user === null && Boolean(session.csrfToken);
  }
  if (unit === 'site') return (await get('4432/')).includes('Cat World');
  return (
    (await get('4430/')).includes('<app-root') &&
    (await get('4431/')).includes('id="intake"') &&
    (await get('4431/intake.js')).includes("credentials: 'same-origin'")
  );
}
async function observe() {
  const result = {};
  await Promise.all(
    units.map(async (s) => {
      const current = await running(s).catch(() => null);
      result[s] = {
        revision: current?.revision,
        ok: !!current?.up && (await probe(s).catch(() => false)),
      };
    }),
  );
  result.frontend.staticOk = result.frontend.ok;
  result.frontend.ok =
    result.app.ok && result.frontend.staticOk && (await probe('viaProxy').catch(() => false));
  return result;
}

export function preview({ root, repository }) {
  const home = join(root, 'catworld');
  const dir = (rev) => {
    assertSha(rev);
    return join(home, rev);
  };
  const git = (...args) =>
    command('git', args, {
      cwd: repository,
      env: { ...clean, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'Never' },
    });
  const state = join(home, 'private-update.json');
  const recovery = join(home, 'private-units.json');
  const base = dir(initial);
  const credentials = join(home, 'runtime.env');
  const current = {},
    chosen = {};
  let replacement;
  let target, migrations, env, frontendPending;
  const pins = () => ({ ...clean, BACKEND_IMAGE: chosen.app, FRONTEND_IMAGE: chosen.frontend });
  async function compose(unit, rev, args, images = pins()) {
    const files = unit === 'site' ? webFiles : privateFiles;
    return command(
      'docker',
      [
        '--context',
        'desktop-linux',
        'compose',
        '--env-file',
        credentials,
        '-p',
        project(unit),
        ...files.flatMap((f) => ['-f', join(dir(rev), f)]),
        ...args,
      ],
      { cwd: dir(rev), env: images, timeout: 120000 },
    );
  }
  async function candidate() {
    const sha = sourceRevision(await git('ls-remote', remote, pr, branch));
    try {
      await git('cat-file', '-e', sha + '^{commit}');
    } catch {
      await git('fetch', '--no-tags', '--no-write-fetch-head', remote, sha);
    }
    await git('merge-base', '--is-ancestor', approved, sha);
    // A changed deployment contract or an unreviewed migration needs separate review.
    await git(
      'diff',
      '--quiet',
      approved,
      sha,
      '--',
      'compose*.yml',
      'Dockerfile',
      'frontend/Dockerfile',
      'frontend/nginx-intake.conf',
      'src/main/resources/db/migration',
    );
    return sha;
  }
  const normalized = (value) => value.replaceAll('\r\n', '\n');
  async function intake(rev) {
    const source = await git('show', rev + ':frontend/intake-site/intake.js');
    ensure(source.split("credentials: 'omit'").length === 2, 'Intake override needs review');
    return source.replace("credentials: 'omit'", "credentials: 'same-origin'") + '\n';
  }
  async function checkFiles(service, rev) {
    if (service === 'frontend') {
      return (
        normalized(await text(join(dir(rev), 'intake-access.js'))).trim() ===
        normalized(await intake(rev)).trim()
      );
    }
    if (service === 'site') {
      for (const f of ['public-site/index.html', 'public-site.nginx.conf']) {
        if (
          normalized(await text(join(dir(rev), f))).trim() !==
          normalized(await git('show', rev + ':' + f)).trim()
        )
          return false;
      }
    }
    return true;
  }
  async function prepare() {
    const destination = dir(target);
    if ((await text(join(destination, '.prepared')).catch(() => null)) === target) return;
    const tmp = await mkdtemp(join(home, 'prepare-'));
    const archive = join(tmp, 'source.tar');
    const paths = [
      '.dockerignore',
      '.mvn',
      'mvnw',
      'pom.xml',
      'src',
      'Dockerfile',
      'frontend',
      'public-site',
      'public-site.nginx.conf',
    ];
    const entries = await git('ls-tree', '-r', target, '--', ...paths);
    ensure(!/^(?:120000|160000) /m.test(entries), 'Unexpected mount');
    await git('archive', '--format=tar', '--output=' + archive, target, '--', ...paths);
    await command('tar', ['-xf', archive, '-C', tmp]);
    await unlink(archive);
    // Never use new Compose instructions from a candidate. Reuse the isolated, known configuration.
    for (const f of [...privateFiles, webFiles[0]]) await copyFile(join(base, f), join(tmp, f));
    const override = (await text(join(base, webFiles[1]))).replace(initial, target);
    await writeFile(join(tmp, webFiles[1]), override);
    await writeFile(join(tmp, 'intake-access.js'), await intake(target));
    await writeFile(join(tmp, '.prepared'), target);
    await rename(tmp, destination);
  }
  async function outside(revision) {
    if (!/^[0-9a-f]{40}$/.test(revision)) return [];
    const data = await readJSON(join(root, 'public/index.json')).catch(() => ({ cards: [] }));
    const heads = [...new Set(data.cards.map((card) => card.versions[0]?.source.head))];
    const missing = [];
    for (const head of heads) {
      if (!/^[0-9a-f]{40}$/.test(head) || head === revision) continue;
      try {
        await git('merge-base', '--is-ancestor', head, revision);
      } catch (error) {
        // An unknown commit or failed local check cannot establish exclusion.
        if (error.code === 1) missing.push(head);
      }
    }
    return missing;
  }
  // A host restart may land between Compose removing and creating a container.
  // Only an explicit update restores an absent unit. Never recreate the database.
  async function restore() {
    const names = new Set((await docker('ps', '-a', '--format', '{{.Names}}')).split(/\r?\n/));
    for (const s of units) {
      if (names.has(name(s))) {
        const unit = await running(s);
        if (unit.up) continue;
        await docker('start', name(s));
      } else {
        const previous = await readJSON(recovery);
        const { revision, image, id } = previous[s];
        assertSha(revision);
        await git('merge-base', '--is-ancestor', revision, target);
        ensure((await inspectImage(image))[0] === id, 'Missing previous image');
        await compose(
          s,
          revision,
          ['up', '-d', '--no-deps', '--no-build', '--pull', 'never', '--no-recreate', s],
          { ...clean, BACKEND_IMAGE: previous.app.image, FRONTEND_IMAGE: previous.frontend.image },
        );
      }
      if (s === 'app') {
        for (let i = 0; i < 30 && !(await probe(s).catch(() => false)); i++) await delay(1500);
        if ((await running('frontend').catch(() => null))?.up)
          await docker('exec', name('frontend'), 'nginx', '-s', 'reload');
      }
    }
  }
  async function remember() {
    const snapshot = {};
    for (const s of units) snapshot[s] = await running(s);
    await persist(snapshot, recovery);
  }
  async function plan(recover = false) {
    replacement = undefined;
    target = await candidate();
    env = await text(credentials);
    for (const pair of [
      'FRONTEND_PORT=4430',
      'CATWORLD_INTAKE_PORT=4431',
      'CATWORLD_PUBLIC_PORT=4432',
      'CATWORLD_PUBLIC_SITE_DATA=../data/site',
      'CATWORLD_REEL_TRANSFER_PATH=../data/site/reel-transfer',
    ]) {
      ensure(env.split(/\r?\n/).includes(pair), 'Wrong private environment');
    }
    const db = await inspect(
      database,
      '{{.State.Health.Status}} {{index .Config.Labels "com.docker.compose.project"}}',
    );
    ensure(db === 'healthy catworld-private', 'Private database unavailable');
    if (recover) await restore();
    for (const s of units) {
      current[s] = await running(s);
      chosen[s] = current[s].image;
      await git('merge-base', '--is-ancestor', initial, current[s].revision);
      await git('merge-base', '--is-ancestor', current[s].revision, target);
    }
    const active = await observe();
    const services = [],
      hashes = new Map(),
      diffs = new Map();
    for (const s of units) {
      const { revision, hash, image, id } = current[s];
      const key = project(s) + revision;
      if (!hashes.has(key)) hashes.set(key, await compose(s, revision, ['config', '--hash=*']));
      const config = hashes
        .get(key)
        .split(/\r?\n/)
        .includes(s + ' ' + hash);
      if (!diffs.has(revision))
        diffs.set(
          revision,
          (await git('diff', '--no-renames', '--name-only', revision, target)).split('\n'),
        );
      const files = diffs.get(revision);
      const [tagged, sha] = await inspectImage(image);
      ensure(tagged === id && (s === 'site' || sha === revision), 'Image tag changed');
      if (s === 'app')
        migrations = files.some((f) => f.startsWith('src/main/resources/db/migration/'));
      if (
        affected(files).includes(s) ||
        !(s === 'frontend' && !active.app.ok ? active[s].staticOk : active[s].ok) ||
        !config ||
        !(await checkFiles(s, revision).catch(() => false))
      )
        services.push(s);
    }
    frontendPending = services.includes('frontend');
    if (recover) await remember();
    return { target, active, services, outside: await outside(target) };
  }
  async function backup() {
    const { stdout } = await run(
      'docker',
      [
        '--context',
        'desktop-linux',
        'exec',
        database,
        'sh',
        '-c',
        'export MYSQL_PWD="$MYSQL_ROOT_PASSWORD"; exec mysqldump --single-transaction --no-tablespaces -uroot "$MYSQL_DATABASE"',
      ],
      { ...options, encoding: 'buffer', timeout: 120000, maxBuffer: 128 * 1024 * 1024 },
    );
    ensure(stdout.includes('CREATE TABLE'), 'Empty backup');
    const folder = join(home, 'backups');
    await mkdir(folder, { recursive: true });
    await writeFile(
      join(folder, Date.now() + '-before-' + target + '.sql.gz'),
      await promisify(gzip)(stdout),
      { mode: 0o600, flag: 'wx' },
    );
  }
  async function build(s) {
    await prepare();
    if (s === 'site') return;
    if (s === 'app' && migrations) await backup();
    if (
      !affected(
        (await git('diff', '--no-renames', '--name-only', current[s].revision, target)).split('\n'),
      ).includes(s)
    )
      return;
    const tag = 'catworld-private-' + s + ':' + target;
    const found = await inspectImage(tag).catch(() => null);
    if (!found) {
      await command(
        'docker',
        [
          '--context',
          'desktop-linux',
          'build',
          '--build-arg',
          'SOURCE_SHA=' + target,
          '--build-arg',
          'SOURCE_REPOSITORY=' + repo,
          '--tag',
          tag,
          s === 'app' ? dir(target) : join(dir(target), 'frontend'),
        ],
        { timeout: 20 * 60 * 1000, maxBuffer: 48 * 1024 * 1024 },
      );
    }
    ensure((await inspectImage(tag))[1] === target, 'Wrong build');
    chosen[s] = tag;
  }
  async function switchUnit(s, rev) {
    ensure((await text(credentials)) === env, 'Environment changed');
    replacement = s;
    await compose(s, rev, [
      'up',
      '-d',
      '--no-deps',
      '--no-build',
      '--pull',
      'never',
      '--force-recreate',
      s,
    ]);
    if (s === 'app' && current.frontend.up)
      await docker('exec', name('frontend'), 'nginx', '-s', 'reload');
  }
  async function verify(s, expected = target) {
    for (let count = 0; count < 50; count++) {
      const actual = await running(s).catch(() => null);
      if (actual?.up && actual.revision === expected && (await probe(s).catch(() => false))) {
        ensure(await checkFiles(s, expected), 'Mounted files inconsistent');
        return;
      }
      await delay(2000);
    }
    throw Error('Readiness check failed');
  }
  const revisionFor = (s) => activationRevision(s, current[s], chosen[s], target);
  const io = {
    plan: () => plan(true),
    build,
    observe,
    activate: async (s) => {
      // Refuse to replace an instance changed during the build.
      const actual = await running(s);
      ensure(actual.id === current[s].id && actual.hash === current[s].hash, 'Changed since check');
      const revision = revisionFor(s);
      if (s === 'frontend' && !(await checkFiles(s, revision).catch(() => false))) {
        await writeFile(join(dir(revision), 'intake-access.js'), await intake(revision));
      }
      await switchUnit(s, revision);
    },
    verify: (s) => verify(s, revisionFor(s)),
    async save() {
      const active = await observe();
      if (
        (replacement === 'frontend' || (replacement === 'app' && !frontendPending)) &&
        (!active.frontend.ok || !active.app.ok)
      )
        throw Error('Proxy verification failed');
      await remember();
      return active;
    },
    async rollback(s) {
      ensure(replacement === s, 'No replace attempted');
      chosen[s] = current[s].image;
      await switchUnit(s, current[s].revision);
      await verify(s, current[s].revision);
    },
  };
  async function persist(value, file = state) {
    await writeFile(file + '.tmp', JSON.stringify(value), { flush: true, mode: 0o600 });
    await rename(file + '.tmp', file);
  }
  async function read() {
    const value = await readJSON(state).catch(() => ({ phase: 'idle' }));
    if (value.phase === 'started') value.phase = 'interrupted';
    // Screenshots can arrive after the check. Compare against its recorded target
    // without fetching a new candidate or starting any part of an update.
    const [active, excluded] = await Promise.all([observe(), outside(value.target)]);
    if (units.some((s) => !active[s].ok || active[s].revision !== value.active?.[s]?.revision)) {
      if (!['failed', 'interrupted'].includes(value.phase)) value.phase = 'idle';
    }
    return { ...value, active, outside: excluded };
  }
  async function update(announce) {
    await persist({ phase: 'started', at: new Date().toISOString() });
    const result = await refresh(io, announce);
    await persist(result);
    return result;
  }
  return { plan, read, update, remember };
}
