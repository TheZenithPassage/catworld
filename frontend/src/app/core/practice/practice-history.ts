import { Injectable, signal } from '@angular/core';

// Separate from application releases. Change only when the lesson warrants another invitation.
const EDUCATIONAL_VERSION = 1;
const SECTION_SCOPES = [
  'full',
  'calendar',
  'quote',
  'stays',
  'owners',
  'cats',
  'vets',
  'tasks',
  'arrivals',
  'intake',
  'pricing',
  'payments',
  'history',
  'rates',
  'catalogs',
  'accounts',
] as const;

export type PracticeEnd = 'declined' | 'exited' | 'completed';
export type PracticeScope = (typeof SECTION_SCOPES)[number] | `task:${string}`;
export interface PracticeCheckpoint {
  scope: PracticeScope;
  episode: string;
  pending: string;
  referenceDate: string;
  continuing?: boolean;
}

export interface PracticePreparation {
  scope: PracticeScope;
  resume: boolean;
  afterCalendar: boolean;
  replay?: boolean;
}

interface HistoryRecord {
  status: PracticeEnd | 'active' | 'paused';
  active: PracticeCheckpoint | null;
  paused: PracticeCheckpoint[];
  completed: PracticeScope[];
  legacyCalendarFinished: boolean;
}

function isScope(value: unknown): value is PracticeScope {
  return (
    typeof value === 'string' &&
    (SECTION_SCOPES.some((scope) => scope === value) || value.startsWith('task:'))
  );
}

function checkpoint(value: unknown): PracticeCheckpoint | null {
  if (!value || typeof value !== 'object') return null;
  const { scope, episode, pending, referenceDate, continuing } =
    value as Partial<PracticeCheckpoint>;
  if (
    !isScope(scope) ||
    typeof episode !== 'string' ||
    typeof pending !== 'string' ||
    typeof referenceDate !== 'string'
  )
    return null;
  return {
    scope,
    episode,
    pending,
    referenceDate,
    ...(typeof continuing === 'boolean' ? { continuing } : {}),
  };
}

@Injectable({ providedIn: 'root' })
export class PracticeHistory {
  private readonly memory = new Map<string, string>();
  private readonly storageAvailable = signal(true);
  readonly persistent = this.storageAvailable.asReadonly();

  read(accountId: string): 'invite' | 'ordinary' | PracticeCheckpoint {
    const record = this.load(this.key(accountId));
    return record ? (record.active ?? 'ordinary') : 'invite';
  }

  preparation(accountId: string): PracticePreparation | null {
    try {
      const key = this.key(accountId) + '.preparing';
      let raw: string | null = null;
      try {
        raw = sessionStorage.getItem(key);
      } catch {
        // Learning progress can still use the account's browser record.
      }
      raw ??= localStorage.getItem(key);
      if (!raw) return null;
      const { version, scope, resume, afterCalendar, replay } = JSON.parse(raw);
      if (version === EDUCATIONAL_VERSION && isScope(scope))
        return {
          scope,
          resume: resume === true,
          afterCalendar: afterCalendar === true,
          ...(replay === true ? { replay: true } : {}),
        };
    } catch {
      // The selected entry is still kept by the running page.
    }
    return null;
  }

  rememberPreparation(accountId: string, preparation: PracticePreparation | null) {
    const key = this.key(accountId) + '.preparing';
    const value = preparation && JSON.stringify({ version: EDUCATIONAL_VERSION, ...preparation });
    const store = (storage: Storage) =>
      value ? storage.setItem(key, value) : storage.removeItem(key);
    try {
      store(sessionStorage);
      if (!value) store(localStorage);
    } catch {
      try {
        store(localStorage);
      } catch {
        this.storageAvailable.set(false);
      }
    }
  }

  saved(accountId: string, scope: PracticeScope): PracticeCheckpoint | null {
    const record = this.load(this.key(accountId));
    if (record?.active?.scope === scope) return record.active;
    return record?.paused.find((saved) => saved.scope === scope) ?? null;
  }

  hasPaused(accountId: string) {
    return !!this.load(this.key(accountId))?.paused.length;
  }

  paused(accountId: string): PracticeCheckpoint[] {
    return (this.load(this.key(accountId))?.paused ?? []).reverse();
  }

  forget(accountId: string, scope: PracticeScope) {
    const key = this.key(accountId);
    const record = this.load(key);
    if (!record) return;
    record.paused = record.paused.filter((task) => task.scope !== scope);
    if (record.active?.scope === scope) {
      record.active = null;
      record.status = 'exited';
    }
    this.store(key, record);
  }

  completed(accountId: string, scope: PracticeScope): boolean {
    const record = this.load(this.key(accountId));
    return (
      (!!record?.legacyCalendarFinished && scope === 'calendar') ||
      (record?.completed.includes(scope) ?? false)
    );
  }

  legacyCalendarFinished(accountId: string): boolean {
    return this.load(this.key(accountId))?.legacyCalendarFinished ?? false;
  }

  save(accountId: string, outcome: PracticeEnd | PracticeCheckpoint): void {
    const key = this.key(accountId);
    const record = this.load(key) ?? this.emptyRecord();
    if (typeof outcome === 'string') {
      if (outcome === 'completed' && record.active) {
        this.markCompleted(record, record.active.scope);
      }
      record.active = null;
      record.status = outcome;
    } else {
      const active = checkpoint(outcome);
      if (!active) return;
      record.paused = record.paused.filter((saved) => saved.scope !== active.scope);
      if (record.active && record.active.scope !== active.scope) record.paused.push(record.active);
      record.active = active;
      record.status = 'active';
    }
    if (this.store(key, record) && typeof outcome !== 'string')
      this.rememberPreparation(accountId, null);
  }

  pause(accountId: string): void {
    const key = this.key(accountId);
    const record = this.load(key);
    if (!record?.active) {
      if (!record) this.save(accountId, 'exited');
      return;
    }
    record.paused.push(record.active);
    record.active = null;
    record.status = 'paused';
    this.store(key, record);
  }

  complete(accountId: string, scope: PracticeScope): void {
    const key = this.key(accountId);
    const record = this.load(key) ?? this.emptyRecord();
    this.markCompleted(record, scope);
    if (record.active?.scope === scope) record.active = null;
    record.status = record.active ? 'active' : 'completed';
    this.store(key, record);
  }

  private markCompleted(record: HistoryRecord, scope: PracticeScope): void {
    record.paused = record.paused.filter((saved) => saved.scope !== scope);
    if (!record.completed.includes(scope)) record.completed.push(scope);
  }

  private emptyRecord(): HistoryRecord {
    return {
      status: 'exited',
      active: null,
      paused: [],
      completed: [],
      legacyCalendarFinished: false,
    };
  }

  private load(key: string): HistoryRecord | null {
    let value = this.memory.get(key);
    if (value === undefined) {
      try {
        value = localStorage.getItem(key) ?? undefined;
      } catch {
        this.storageAvailable.set(false);
      }
    }
    if (!value) return null;

    try {
      const saved = JSON.parse(value);
      if (saved?.version !== EDUCATIONAL_VERSION) return null;
      const status = saved.status;
      if (!['active', 'paused', 'declined', 'exited', 'completed'].includes(status)) return null;
      const active = status === 'active' ? checkpoint(saved) : null;
      if (status === 'active' && !active) return null;
      const paused = Array.isArray(saved.paused)
        ? saved.paused.map(checkpoint).filter((entry: PracticeCheckpoint | null) => entry !== null)
        : [];
      const completed = Array.isArray(saved.completed) ? saved.completed.filter(isScope) : [];
      // Older v1 records used the same bare completion for the whole tour and a calendar replay.
      // Both ended at the calendar, so only credit that section on migration.
      const legacyCalendarFinished =
        saved.legacyCalendarFinished === true ||
        (status === 'completed' && saved.completed === undefined);
      return { status, active, paused, completed, legacyCalendarFinished };
    } catch {
      return null;
    }
  }

  private store(key: string, record: HistoryRecord): boolean {
    const value = JSON.stringify({
      version: EDUCATIONAL_VERSION,
      status: record.status,
      ...record.active,
      ...(record.paused.length ? { paused: record.paused } : {}),
      ...(record.completed.length || record.status === 'completed'
        ? { completed: record.completed }
        : {}),
      ...(record.legacyCalendarFinished ? { legacyCalendarFinished: true } : {}),
    });
    try {
      localStorage.setItem(key, value);
      this.memory.delete(key);
      this.storageAvailable.set(this.memory.size === 0);
      return true;
    } catch {
      this.memory.set(key, value);
      this.storageAvailable.set(false);
      return false;
    }
  }

  private key(accountId: string): string {
    if (!accountId.trim()) throw new Error('Practice requires an authenticated account');
    // A previous record keyed by username cannot prove who owned it before a name was reused.
    return 'catworld.practice.account.' + encodeURIComponent(accountId);
  }
}
