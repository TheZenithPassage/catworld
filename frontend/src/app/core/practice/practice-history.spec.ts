import { PracticeCheckpoint, PracticeHistory } from './practice-history';

describe('PracticeHistory', () => {
  const account = 'b7b0b500-6df3-4f41-89d9-4cec26c4f877';
  const key = 'catworld.practice.account.' + account;
  const calendar: PracticeCheckpoint = {
    scope: 'calendar',
    episode: 'returning-family',
    pending: 'choose-family',
    referenceDate: '2026-12-18',
  };
  const quote: PracticeCheckpoint = {
    scope: 'quote',
    episode: 'compare-quotes',
    pending: 'choose-dates',
    referenceDate: '2026-12-20',
    continuing: true,
  };
  let history: PracticeHistory;

  beforeEach(() => {
    history = new PracticeHistory();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.removeItem(key);
    localStorage.removeItem(key + '.preparing');
    sessionStorage.removeItem(key + '.preparing');
  });

  it('pauses without a recovery invitation and keeps saves for separate scopes after reload', () => {
    history.save(account, calendar);
    history.pause(account);
    expect(history.read(account)).toBe('ordinary');
    history.save(account, quote);
    history = new PracticeHistory();
    expect(history.read(account)).toEqual(quote);
    expect(history.saved(account, 'calendar')).toEqual(calendar);
    expect(history.saved(account, 'quote')).toEqual(quote);
    expect(history.saved('other account', 'calendar')).toBeNull();
    expect(history.read('other account')).toBe('invite');
  });

  it('keeps progress for other scopes when switching or completing an exercise', () => {
    const task = { ...quote, scope: 'task:create-quote' as const };
    history.save(account, calendar);
    history.save(account, quote);
    history.save(account, task);
    history.complete(account, 'quote');
    history.complete(account, 'quote');
    expect(history.read(account)).toEqual(task);
    expect(history.saved(account, 'calendar')).toEqual(calendar);
    expect(history.saved(account, 'quote')).toBeNull();
    expect(history.completed(account, 'quote')).toBe(true);
    history.complete(account, task.scope);
    expect(history.read(account)).toBe('ordinary');
    expect(history.saved(account, task.scope)).toBeNull();
    expect(history.completed(account, task.scope)).toBe(true);
    expect(history.saved(account, 'calendar')).toEqual(calendar);
  });

  it('restores legacy active checkpoints and credits only calendar practice for a legacy completion', () => {
    localStorage.setItem(key, JSON.stringify({ version: 1, status: 'active', ...calendar }));
    expect(history.read(account)).toEqual(calendar);
    localStorage.setItem(key, JSON.stringify({ version: 1, status: 'completed' }));
    expect(history.read(account)).toBe('ordinary');
    expect(history.legacyCalendarFinished(account)).toBe(true);
    expect(history.completed(account, 'calendar')).toBe(true);
    expect(history.completed(account, 'full')).toBe(false);
    history.save(account, quote);
    history.complete(account, 'quote');
    expect(new PracticeHistory().legacyCalendarFinished(account)).toBe(true);
    localStorage.removeItem(key);
    history.complete(account, 'full');
    expect(new PracticeHistory().legacyCalendarFinished(account)).toBe(false);
  });

  it('persists only allowlisted checkpoint fields', () => {
    const step = { ...quote, draft: { owner: 'Example family' }, rowId: 'temporary-row-id' };
    history.save(account, step);
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual({
      version: 1,
      status: 'active',
      ...quote,
    });
    history.pause(account);
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual({
      version: 1,
      status: 'paused',
      paused: [quote],
    });
  });

  it('keeps an accepted start separate from the previous checkpoint and clears it after saving progress', () => {
    history.save(account, calendar);
    const preparation = { scope: 'quote' as const, resume: false, afterCalendar: false };
    history.rememberPreparation(account, preparation);
    const reloaded = new PracticeHistory();
    expect(reloaded.preparation(account)).toEqual(preparation);
    expect(reloaded.preparation('other account')).toBeNull();
    expect(reloaded.read(account)).toEqual(calendar);
    expect(reloaded.completed(account, 'quote')).toBe(false);
    reloaded.save(account, quote);
    expect(reloaded.preparation(account)).toBeNull();
    expect(reloaded.saved(account, 'calendar')).toEqual(calendar);
  });

  it('retains the selected scope for this tab if its educational progress cannot be saved', () => {
    const preparation = { scope: 'quote' as const, resume: true, afterCalendar: false };
    history.rememberPreparation(account, preparation);
    const setItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      if (this === localStorage) throw new DOMException('Storage blocked', 'SecurityError');
      setItem.call(this, key, value);
    });
    history.save(account, quote);
    expect(history.persistent()).toBe(false);
    expect(history.read(account)).toEqual(quote);
    expect(new PracticeHistory().preparation(account)).toEqual(preparation);
  });

  it('can recover the educational choice when tab storage rejects writes', () => {
    const preparation = { scope: 'quote' as const, resume: false, afterCalendar: false };
    const setItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      if (this === sessionStorage) throw new DOMException('Tab storage full', 'QuotaExceededError');
      setItem.call(this, key, value);
    });
    history.rememberPreparation(account, preparation);
    expect(new PracticeHistory().preparation(account)).toEqual(preparation);
    history.save(account, quote);
    expect(new PracticeHistory().preparation(account)).toBeNull();
  });

  it('keeps progress in memory if a write fails and saves it when storage becomes available', () => {
    expect(history.persistent()).toBe(true);
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Storage full', 'QuotaExceededError');
    });
    history.save(account, quote);
    expect(history.persistent()).toBe(false);
    expect(history.read(account)).toEqual(quote);
    write.mockRestore();
    history.pause(account);
    expect(history.persistent()).toBe(true);
    expect(new PracticeHistory().saved(account, 'quote')).toEqual(quote);
  });

  it('reports blocked reads and can keep progress with storage disabled', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Storage disabled', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Storage disabled', 'SecurityError');
    });
    expect(history.read(account)).toBe('invite');
    expect(history.persistent()).toBe(false);
    history.save(account, calendar);
    expect(history.read(account)).toEqual(calendar);
    history.rememberPreparation(account, { scope: 'calendar', resume: true, afterCalendar: false });
    expect(history.preparation(account)).toBeNull();
    history.pause(account);
    expect(history.read(account)).toBe('ordinary');
    expect(history.saved(account, 'calendar')).toEqual(calendar);
  });
});
