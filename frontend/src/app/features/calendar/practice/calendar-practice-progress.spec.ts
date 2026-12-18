import { TestBed } from '@angular/core/testing';
import { BusinessTimeService } from '../../../core/time/business-time.service';
import { CalendarPracticeProgress, recordsForPractice } from './calendar-practice-progress';

describe('CalendarPracticeProgress', () => {
  const account = 'practice tester';
  const key = 'catworld.practice.practice%20tester';
  let progress: CalendarPracticeProgress;
  let now: string;

  beforeEach(() => {
    now = '2026-12-18T23:59:00';
    TestBed.configureTestingModule({
      providers: [{ provide: BusinessTimeService, useValue: { currentLocalDateTime: () => now } }],
    });
    progress = TestBed.inject(CalendarPracticeProgress);
  });

  afterEach(() => localStorage.removeItem(key));

  it('keeps an invitation pending and respects each explicit choice for this account and version only', () => {
    expect(progress.entry(account)).toBe('invite');
    expect(localStorage.getItem(key)).toBeNull();
    progress.end(account, 'declined');
    expect(progress.entry(account)).toBe('ordinary');
    expect(progress.entry('another account')).toBe('invite');
    const replay = progress.checkpoint(progress.begin(account, 'calendar'));
    expect(progress.entry(account)).toEqual(replay);
    progress.end(account, 'exited');
    expect(progress.entry(account)).toBe('ordinary');
    const saved = JSON.parse(localStorage.getItem(key)!);
    localStorage.setItem(key, JSON.stringify({ ...saved, version: saved.version - 1 }));
    expect(progress.entry(account)).toBe('invite');
  });

  it('restores only what the operator already created before the calendar fills up', () => {
    const run = progress.checkpoint(progress.begin(account, 'calendar'));
    expect(recordsForPractice(run).families).toEqual({});
    expect(recordsForPractice({ ...run, pending: 'create-cat' }).families.ana?.cats).toEqual([]);
    const beforeSave = recordsForPractice({ ...run, pending: 'choose-dates' });
    expect(beforeSave.families).toEqual({ ana: run.scenario.families.ana });
    expect(beforeSave.visits).toEqual([]);
    const first = recordsForPractice({ ...run, pending: 'introduce-families' });
    expect(first.visits).toEqual([run.scenario.firstVisit]);
    expect(first.visitToCancel).toBeNull();
  });

  it('stores only the pending work and rebuilds the same scenario on the next entry', () => {
    const initial = progress.checkpoint(progress.begin(account, 'full'));
    const pending = progress.checkpoint({ ...initial, pending: 'correct-dates' });
    expect(Object.keys(JSON.parse(localStorage.getItem(key)!)).sort()).toEqual([
      'episode',
      'pending',
      'referenceDate',
      'scope',
      'status',
      'version',
    ]);
    const reloaded = TestBed.runInInjectionContext(() => new CalendarPracticeProgress());
    const offer = reloaded.entry(account);
    expect(offer).toEqual(pending);
    expect(offer).not.toBe(pending);
    if (typeof offer === 'string') throw new Error('Expected a recovery offer');
    const before = recordsForPractice(offer);
    expect(before.visits.filter((visit) => visit.family === 'ana')).toEqual([
      initial.scenario.firstVisit,
    ]);
    const after = recordsForPractice({ ...offer, pending: 'check-return-visit' });
    expect(after.visits).toEqual([...before.visits, initial.scenario.returnVisit]);
    expect(after.visitToCancel).toEqual(initial.scenario.visitToCancel);
    reloaded.end(account, 'completed');
    expect(reloaded.entry(account)).toBe('ordinary');
  });

  it('keeps a running session fixed through midnight, restarting only its episode on a later visit', () => {
    const run = progress.checkpoint(progress.begin(account, 'full'));
    now = '2026-12-19T00:01:00';
    const current = progress.checkpoint({ ...run, pending: 'correct-dates' });
    expect(current.scenario.referenceDate).toBe('2026-12-18');
    expect(progress.entry(account)).toMatchObject({
      scope: 'full',
      pending: 'try-overlapping-dates',
      scenario: {
        referenceDate: '2026-12-19',
        firstVisit: { booking: { startAt: '2026-12-22T11:00' } },
      },
    });
  });

  it('ignores a damaged or retired checkpoint without changing the saved record on read', () => {
    localStorage.setItem(key, '{');
    expect(progress.entry(account)).toBe('invite');
    progress.checkpoint(progress.begin(account, 'full'));
    const old = JSON.stringify({
      ...JSON.parse(localStorage.getItem(key)!),
      pending: 'retired-task',
    });
    localStorage.setItem(key, old);
    expect(progress.entry(account)).toBe('invite');
    expect(localStorage.getItem(key)).toBe(old);
  });
});
