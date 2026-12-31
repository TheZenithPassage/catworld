// Node 22.13+ on the publishing host. No product runtime or network dependency.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const sizes = { phone: [390, 844], laptop: [1366, 768], desktop: [1920, 1080] };
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const isId = value => typeof value === 'string' && /^[a-z0-9-]{1,80}$/.test(value);

export function readIndex(root) {
  try {
    const index = JSON.parse(readFileSync(join(root, 'public/index.json'), 'utf8'));
    if (index.format !== 1 || !Array.isArray(index.cards)) throw Error('Unsupported gallery index');
    return index;
  } catch (error) {
    if (error.code === 'ENOENT') return { format: 1, cards: [] };
    throw error;
  }
}

// The journal doubles as the cross-process lock. A crashed writer releases it automatically.
function journal(root, fn) {
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(join(root, 'intake.sqlite'));
  try {
    db.exec(`PRAGMA busy_timeout=10000;
      CREATE TABLE IF NOT EXISTS jobs (
        id TEXT PRIMARY KEY, payload TEXT, state TEXT DEFAULT 'ready', note TEXT DEFAULT ''
      )`);
    return fn(db);
  } finally {
    db.close();
  }
}

function png(data, width, height) {
  const b = Buffer.from(data, 'base64');
  if (b.length < 45 || b.length > 12_000_000 ||
      b.subarray(0, 16).toString('hex') !== '89504e470d0a1a0a0000000d49484452' ||
      b.subarray(-12).toString('hex') !== '0000000049454e44ae426082' ||
      b.readUInt32BE(16) !== width || b.readUInt32BE(20) !== height) {
    throw Error('Invalid PNG or viewport');
  }
  return b;
}

function validate(batch) {
  const { id, source, captured, cards } = batch;
  if (!isId(id) || !/^[0-9a-f]{40}$/.test(source.head) || !/^[0-9a-f]{64}$/.test(source.build) ||
      !Number.isFinite(Date.parse(captured)) || !cards.length ||
      new Set(cards.map(c => c.key)).size !== cards.length) throw Error('Invalid gallery run');
  for (const card of cards) {
    if (!isId(card.key) || !isId(card.scenario) || !(card.base === null || isId(card.base)) ||
        ![card.product, card.title, card.caption, card.context].every(
          s => typeof s === 'string' && s.length > 0 && s.length <= 240
        )) throw Error('Invalid gallery question');
    for (const [view, dimensions] of Object.entries(sizes)) png(card.images[view], ...dimensions);
  }
}

// Input is always in-memory browser output from an enrolled synthetic journey.
// No API for importing arbitrary screenshots, paths or reports.
export function enqueue(root, batch) {
  try {
    validate(batch);
  } catch (error) {
    if (isId(batch?.id)) recordFailure(root, batch.id, 'Invalid batch. Capture again.');
    throw error;
  }
  journal(root, db => db.prepare('INSERT OR IGNORE INTO jobs(id,payload) VALUES(?,?)')
    .run(batch.id, JSON.stringify(batch)));
}

export function recordFailure(root, id, note) {
  journal(root, db => db.prepare(
    "INSERT OR IGNORE INTO jobs(id,state,note) VALUES(?,'failed',?)"
  ).run(id, note));
}

export function pending(root) {
  return journal(root, db => db.prepare(
    "SELECT id,state,note FROM jobs WHERE state IN ('ready','conflict','failed') ORDER BY rowid"
  ).all());
}

export function discardConflict(root, id) {
  return journal(root, db => db.prepare(
    "UPDATE jobs SET state='discarded',payload=NULL WHERE id=? AND state IN ('conflict','failed')"
  ).run(id).changes);
}

function stage(index, batch, root, eligible) {
  const updates = [];
  const conflicts = [];
  const { id, captured, source } = batch;
  for (const card of batch.cards) {
    const { key, product, title, caption, context, scenario } = card;
    const versions = index.cards.find(c => c.key === key)?.versions ?? [];
    if (versions.some(v => v.id === id)) continue; // Index replacement survived a crash.
    const last = versions[0];
    const images = {};
    const files = [];
    for (const [view, dims] of Object.entries(sizes)) {
      const bytes = png(card.images[view], ...dims);
      images[view] = sha(bytes);
      files.push([images[view], bytes]);
    }
    const match = last && last.context === context && last.scenario === scenario;
    // Apply browser comparisons only under the journal lock and for the base
    // they actually compared. A competing publication still needs reconciliation.
    const equivalent = {};
    let unchanged = match;
    if (match) {
      if (last.source.build === source.build) continue;
      for (const view of Object.keys(sizes)) {
        const prior = last.equivalent?.[view] ?? last.images[view];
        if (last.id === card.base && card.equivalent?.[view] === prior) equivalent[view] = prior;
        if (images[view] === last.images[view]) continue;
        if (last.id !== card.base || (equivalent[view] ?? images[view]) !== prior) unchanged = false;
      }
    }
    if (unchanged) continue;
    if ((last?.id ?? null) !== card.base || (last && !eligible(last.source, source))) {
      conflicts.push(key);
      continue;
    }
    const version = {
      id, captured, context, scenario, images, equivalent, title, caption,
      source: { head: source.head, dirty: Boolean(source.dirty), build: source.build, built: source.built },
    };
    updates.push({ card: { key, product, versions: [version, ...versions] }, files });
  }
  if (updates.length) {
    const dir = join(root, 'public');
    mkdirSync(join(dir, 'media'), { recursive: true });
    for (const { files } of updates) {
      for (const [hash, bytes] of files) {
        const path = join(dir, 'media', hash + '.png');
        try {
          if (sha(readFileSync(path)) === hash) continue;
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
        }
        writeFileSync(path + '.next', bytes, { flush: true });
        renameSync(path + '.next', path);
      }
    }
    const published = new Date().toISOString();
    for (const { card } of updates) card.versions[0].published = published;
    const keep = index.cards.filter(c => !updates.some(u => u.card.key === c.key));
    index.cards = [...updates.map(u => u.card), ...keep];
    const next = join(dir, 'index.next');
    writeFileSync(next, JSON.stringify(index), { flush: true });
    renameSync(next, join(dir, 'index.json'));
  }
  return { added: updates.length, conflicts };
}

export function publish(root, eligible = () => true, requestedId) {
  return journal(root, db => {
    db.exec('BEGIN IMMEDIATE');
    const index = readIndex(root);
    const result = { added: 0, conflicts: 0 };
    const conflicts = db.prepare("UPDATE jobs SET state='conflict',note=? WHERE id=?");
    const delivered = db.prepare("UPDATE jobs SET state='done',payload=NULL WHERE id=?");
    for (const { id } of db.prepare("SELECT id FROM jobs WHERE state='ready' ORDER BY rowid").all()) {
      const batch = JSON.parse(db.prepare('SELECT payload FROM jobs WHERE id=?').get(id).payload);
      validate(batch);
      const change = stage(index, batch, root, eligible);
      result.added += change.added;
      if (change.conflicts.length) {
        conflicts.run(change.conflicts.join(', '), id);
        result.conflicts++;
      } else {
        delivered.run(id);
      }
    }
    // A different writer may have drained our batch between enqueue and this
    // transaction. The dedicated command needs its receipt, not the queue totals.
    const receipt = requestedId && db.prepare('SELECT state FROM jobs WHERE id=?').get(requestedId);
    db.exec('COMMIT');
    if (requestedId) {
      return {
        state: receipt?.state ?? 'missing',
        added: index.cards.filter(c => c.versions.some(v => v.id === requestedId)).length,
      };
    }
    return result;
  });
}
