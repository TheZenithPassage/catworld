import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, readFileSync, readdirSync, rmSync, mkdirSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { enqueue, publish, pending, readIndex, sizes } from './publisher.mjs';

// Tiny shaped fixtures exercise the publisher. The browser test checks actual PNG decoding.
function batch(label, base = null) {
  const images = {};
  for (const [view, [w, h]] of Object.entries(sizes)) {
    const bytes = Buffer.alloc(60);
    Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').copy(bytes);
    bytes.writeUInt32BE(w, 16);
    bytes.writeUInt32BE(h, 20);
    bytes.write(label, 30);
    Buffer.from('0000000049454e44ae426082', 'hex').copy(bytes, 48);
    images[view] = bytes.toString('base64');
  }
  return {
    id: randomUUID(), captured: new Date().toISOString(),
    source: { head: 'a'.repeat(40), build: label.toLowerCase().repeat(64), dirty: false },
    cards: [{ key: 'demo-deposit', product: 'Demo', title: 'Seña', caption: 'Fecha',
      scenario: 'deposit-1', context: 'synthetic · es-AR', base, images }]
  };
}

function sandbox(t) {
  const root = mkdtempSync(join(tmpdir(), 'review-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

test('only suppress noise against the compared base and preserve changed device evidence', t => {
  const root = sandbox(t);
  const first = batch('A');
  enqueue(root, first);
  publish(root);
  const prior = readIndex(root).cards[0].versions[0].images;
  const quiet = batch('B', first.id);
  quiet.cards[0].equivalent = prior;
  enqueue(root, quiet);
  assert.equal(publish(root).added, 0);

  const next = batch('C', first.id);
  next.cards[0].equivalent = { phone: prior.phone };
  const competing = batch('D', first.id);
  competing.cards[0].equivalent = prior;
  enqueue(root, next);
  enqueue(root, competing);
  assert.deepEqual(publish(root), { added: 1, conflicts: 1 });
  const latest = readIndex(root).cards[0].versions[0];
  assert.equal(latest.id, next.id);
  assert.notEqual(latest.images.phone, prior.phone);
  assert.deepEqual(latest.equivalent, { phone: prior.phone });
  assert.equal(pending(root)[0].id, competing.id);
});

test('replays a durable proposal once, rejects a competing writer and reuses assets', t => {
  const root = sandbox(t);
  const a = batch('A');
  enqueue(root, a);
  assert.equal(pending(root).length, 1);
  assert.equal(readIndex(root).cards.length, 0);
  assert.equal(publish(root).added, 1);
  const b = batch('B', a.id);
  const late = batch('C', a.id);
  enqueue(root, b);
  enqueue(root, b);
  enqueue(root, late);
  const result = publish(root);
  assert.equal(result.added, 1);
  assert.equal(pending(root)[0].id, late.id);
  const noise = batch('A', b.id);
  noise.source.build = b.source.build;
  enqueue(root, noise);
  enqueue(root, batch('B', b.id));
  assert.equal(publish(root).added, 0);
  assert.deepEqual(readIndex(root).cards[0].versions.map(v => v.id), [b.id, a.id]);
  assert.equal(readdirSync(join(root, 'public/media')).length, 6);
  assert.equal(readFileSync(join(root, 'public/index.json'), 'utf8').includes('base64'), false);
});

test('interrupted publication leaves the current index and a retryable proposal', t => {
  const root = sandbox(t);
  const a = batch('A');
  enqueue(root, a);
  publish(root);
  const previous = readIndex(root);
  enqueue(root, batch('B', a.id));
  const obstruction = join(root, 'public/index.next');
  mkdirSync(obstruction);
  assert.throws(() => publish(root));
  assert.deepEqual(readIndex(root), previous);
  rmdirSync(obstruction);
  assert.equal(publish(root).added, 1);
  assert.equal(pending(root).length, 0);
});

test('a checkout outside the accepted lineage cannot replace the current revision', t => {
  const root = sandbox(t);
  const a = batch('A');
  enqueue(root, a);
  publish(root);
  const stale = batch('B', a.id);
  enqueue(root, stale);
  assert.equal(publish(root, () => false).conflicts, 1);
  assert.equal(readIndex(root).cards[0].versions[0].id, a.id);
  assert.equal(pending(root)[0].id, stale.id);
});

test('a publisher draining another run returns each caller its own durable outcome', t => {
  const root = sandbox(t);
  const a = batch('A');
  enqueue(root, a);
  publish(root);
  const late = batch('B', a.id);
  const c = batch('C', a.id);
  enqueue(root, c);
  publish(root);
  const d = batch('D', c.id);
  d.cards.push({ ...d.cards[0], key: 'demo-empty', base: null });
  enqueue(root, late);
  enqueue(root, d);
  assert.deepEqual(publish(root, undefined, d.id), {state: 'done', added: 2});
  assert.deepEqual(publish(root, undefined, late.id), {state: 'conflict', added: 0});
  assert.deepEqual(publish(root, undefined, d.id), {state: 'done', added: 2});
  const [first, second] = readIndex(root).cards;
  assert.equal(first.versions[0].published, second.versions[0].published);
});

test('one run publishes independent cards and keeps all conflicting comparisons pending', t => {
  const root = sandbox(t);
  const first = batch('A');
  first.cards.push({ ...first.cards[0], key: 'demo-week' });
  const otherBranch = batch('B');
  otherBranch.cards[0].key = 'demo-month';
  otherBranch.source.head = 'b'.repeat(40);
  enqueue(root, first);
  enqueue(root, otherBranch);
  publish(root);
  const before = readIndex(root);

  const mixed = batch('C', first.id);
  mixed.cards.push(
    { ...mixed.cards[0], key: 'demo-month', base: otherBranch.id },
    { ...mixed.cards[0], key: 'demo-week', base: null },
    { ...mixed.cards[0], key: 'demo-empty', base: null },
  );
  const sameLineage = (previous, current) => previous.head === current.head;
  enqueue(root, mixed);
  assert.deepEqual(publish(root, sameLineage), { added: 2, conflicts: 1 });

  const after = readIndex(root);
  const [deposit, empty] = after.cards;
  assert.equal(deposit.key, 'demo-deposit');
  assert.equal(empty.key, 'demo-empty');
  assert.deepEqual(deposit.versions.map(v => v.id), [mixed.id, first.id]);
  assert.deepEqual(empty.versions.map(v => v.id), [mixed.id]);
  assert.equal(deposit.versions[0].published, empty.versions[0].published);
  assert.deepEqual(Object.keys(deposit.versions[0].images), Object.keys(sizes));
  assert.deepEqual(empty.versions[0].images, deposit.versions[0].images);
  assert.deepEqual(after.cards.slice(2), before.cards.filter(c => c.key !== deposit.key));
  assert.deepEqual(pending(root).map(row => ({ ...row })), [
    { id: mixed.id, state: 'conflict', note: 'demo-month, demo-week' },
  ]);

  enqueue(root, mixed);
  assert.deepEqual(publish(root, sameLineage), { added: 0, conflicts: 0 });
  assert.deepEqual(publish(root, sameLineage, mixed.id), { state: 'conflict', added: 2 });
  assert.deepEqual(readIndex(root), after);
  assert.equal(readdirSync(join(root, 'public/media')).length, 9);
});

test('one invalid image prevents every card in the run from being published', t => {
  const root = sandbox(t);
  const a = batch('A');
  enqueue(root, a);
  publish(root);
  const previous = readIndex(root);
  const invalid = batch('B', a.id);
  const { images } = invalid.cards[0];
  invalid.cards.push({
    ...invalid.cards[0], key: 'demo-empty', base: null,
    images: { ...images, phone: images.desktop },
  });
  assert.throws(() => enqueue(root, invalid), /Invalid PNG or viewport/);
  assert.equal(pending(root)[0].state, 'failed');
  assert.deepEqual(publish(root, undefined, invalid.id), { state: 'failed', added: 0 });
  assert.deepEqual(readIndex(root), previous);
});
