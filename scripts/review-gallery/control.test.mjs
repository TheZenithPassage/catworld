import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { serve } from './serve.mjs';
import { updateControl } from './control.mjs';
import { activationRevision, affected, sourceRevision, refresh } from './preview.mjs';

const origin = 'https://gallery.example.test';
const action = { 'x-catworld-action': 'update', origin, 'cf-access-jwt-assertion': 'verified' };
test('only the authorized, same-origin button can request a fixed update and repeat taps share it', async (t) => {
  const block = Promise.withResolvers();
  let starts = 0;
  const control = updateControl({
    origin,
    authorize: async (token) => token === 'verified',
    read: async () => ({}),
    update: async () => {
      starts++;
      await block.promise;
    },
  });
  const server = serve('.', 0, control);
  t.after(() => {
    block.resolve();
    server.close();
  });
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port + '/preview-update';
  const post = (headers, body) => fetch(url, { headers, method: 'POST', body });
  assert.equal((await fetch(url)).status, 403);
  assert.equal((await fetch(url, { headers: action })).status, 200);
  assert.equal((await post({ origin })).status, 403);
  assert.equal((await post({ ...action, origin: 'https://other.example.test' })).status, 403);
  assert.equal((await post({ ...action, 'x-catworld-action': '' })).status, 403);
  assert.equal((await post({ ...action, 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal((await post(action, 'branch=arbitrary')).status, 400);
  assert.equal(starts, 0);
  assert.equal((await post(action)).status, 202);
  assert.equal((await post(action)).status, 202);
  assert.equal(starts, 1);
});
test('only the designated PR at its own branch tip, across independent release units', () => {
  const sha = '1'.repeat(40);
  const a = sha + '\trefs/pull/492/head',
    b = sha + '\trefs/heads/feature/boarding-workflows-1-3';
  assert.equal(sourceRevision(a + '\n' + b), sha);
  assert.throws(() => sourceRevision(a));
  assert.throws(() => sourceRevision(a + '\n' + b.replace(sha, '2'.repeat(40))));
  assert.deepEqual(affected(['docs/x', 'frontend/design-qa.spec.mjs']), []);
  assert.deepEqual(affected(['frontend/src/app/app.scss']), ['frontend']);
  assert.deepEqual(affected(['src/main/java/Service.java']), ['app']);
  assert.deepEqual(affected(['frontend/public/guide-preview/site.js']), ['frontend', 'site']);
  assert.deepEqual(affected(['public-site/index.html']), ['site']);
});
test('healthy services are left alone, builds precede activation and partial failures stay visible', async () => {
  for (const fail of ['none', 'build', 'verify', 'current']) {
    const log = [];
    const services = fail === 'current' ? [] : ['frontend', 'site'];
    const a = async (op, s) => {
      log.push(op + ' ' + s);
      if (s === 'site' && op === fail) throw Error('private data');
    };
    const io = {
      plan: async () => ({ target: 'a'.repeat(40), services }),
      build: (s) => a('build', s),
      activate: (s) => a('activate', s),
      verify: (s) => a('verify', s),
      rollback: (s) => a('rollback', s),
      save: (s) => a('save', s),
    };
    const events = [];
    const result = await refresh(io, (p) => events.push(p));
    if (fail === 'current') {
      assert.equal(log.length, 0);
      assert.equal(result.phase, 'current');
    }
    if (fail === 'none') {
      assert.equal(result.phase, 'done');
      assert.deepEqual(log.slice(0, 2), ['build frontend', 'build site']);
    }
    if (fail === 'build') {
      assert.equal(result.phase, 'failed');
      assert.equal(
        log.some((l) => l.startsWith('activate')),
        false,
      );
    }
    if (fail === 'verify') {
      assert.equal(result.phase, 'failed');
      assert.ok(log.includes('rollback site'));
      assert.ok(log.includes('save frontend'));
      assert.equal(log.includes('save site'), false);
    }
    assert.doesNotMatch(JSON.stringify([events, result]), /private data/);
  }
});

test('a failed end-to-end availability check cannot be reported as a successful refresh', async () => {
  const io = {
    plan: async () => ({ services: ['app'] }),
    build: async () => {},
    activate: async () => {},
    verify: async () => {},
    save: async () => ({ app: { ok: true }, frontend: { ok: false }, site: { ok: true } }),
  };
  const result = await refresh(io);
  assert.equal(result.phase, 'failed');
  assert.equal(result.service, 'frontend');
});

test('repairing a reused frontend keeps its own bind mounts until its image really changes', () => {
  const prior = { image: 'client:1', revision: 'one' };
  assert.equal(activationRevision('frontend', prior, 'client:1', 'two'), 'one');
  assert.equal(activationRevision('frontend', prior, 'client:2', 'two'), 'two');
  assert.equal(activationRevision('site', prior, 'client:1', 'two'), 'two');
});
