import { Injectable, inject } from '@angular/core';
import { BusinessTimeService } from '../../../core/time/business-time.service';
import {
  CalendarPracticeScenario,
  PracticeVisit,
  calendarPracticeScenario,
} from './calendar-practice-scenario';

// Each group is one episode. Data requirements move with a task when lessons are reordered.
export const CALENDAR_EPISODES = [
  [
    { id: 'introduce-calendar', records: 'empty' },
    { id: 'open-booking', records: 'empty' },
  ],
  [
    { id: 'create-owner', records: 'empty' },
    { id: 'create-cat', records: 'owner' },
    { id: 'choose-dates', records: 'family' },
    { id: 'save-first-visit', records: 'family' },
    { id: 'show-first-visit', records: 'first-visit' },
  ],
  [
    { id: 'introduce-families', records: 'first-visit' },
    { id: 'find-returning-family', records: 'busy-month' },
  ],
  [
    { id: 'try-overlapping-dates', records: 'busy-month' },
    { id: 'correct-dates', records: 'busy-month' },
  ],
  [{ id: 'check-return-visit', records: 'both-visits' }],
  [
    { id: 'open-day', records: 'both-visits' },
    { id: 'explore-day', records: 'both-visits' },
    { id: 'check-shared-visit', records: 'both-visits' },
  ],
  [
    { id: 'compare-totals', records: 'both-visits' },
    { id: 'compare-movements', records: 'both-visits' },
    { id: 'find-transfer', records: 'both-visits' },
    { id: 'restore-standard-view', records: 'both-visits' },
  ],
  [
    { id: 'filter-cat', records: 'both-visits' },
    { id: 'find-first-visit', records: 'both-visits' },
    { id: 'clear-search', records: 'both-visits' },
    { id: 'find-cancellation', records: 'both-visits' },
    { id: 'return-today', records: 'both-visits' },
    { id: 'finish', records: 'both-visits' },
  ],
] as const;

const tasks = CALENDAR_EPISODES.flat();
export type CalendarTask = (typeof tasks)[number]['id'];
type PracticeScope = 'full' | 'calendar';
type PracticeEnd = 'declined' | 'exited' | 'completed';
type StoredProgress =
  | { status: PracticeEnd }
  | { status: 'active'; scope: PracticeScope; pending: CalendarTask; referenceDate: string };

export interface CalendarPracticeRun {
  readonly username: string;
  readonly scope: PracticeScope;
  readonly pending: CalendarTask;
  readonly scenario: CalendarPracticeScenario;
}

// Describes the contents of a fresh practice database. Never replay a rejected request.
export function recordsForPractice({ pending, scenario }: CalendarPracticeRun): {
  families: Partial<CalendarPracticeScenario['families']>;
  visits: PracticeVisit[];
  visitToCancel: PracticeVisit | null;
} {
  const task = tasks.find((candidate) => candidate.id === pending);
  if (!task) throw new RangeError('Unknown practice task');
  const { families, firstVisit, supportingVisits, returnVisit, visitToCancel } = scenario;
  const { ana } = families;
  switch (task.records) {
    case 'empty':
      return { families: {}, visits: [], visitToCancel: null };
    case 'owner':
      return { families: { ana: { owner: ana.owner, cats: [] } }, visits: [], visitToCancel: null };
    case 'family':
      return { families: { ana }, visits: [], visitToCancel: null };
    case 'first-visit':
      return { families: { ana }, visits: [firstVisit], visitToCancel: null };
    case 'busy-month':
    case 'both-visits': {
      const visits = [firstVisit, ...Object.values(supportingVisits)];
      if (task.records === 'both-visits') visits.push(returnVisit);
      return { families, visits, visitToCancel };
    }
  }
}

// Bump only when a new lesson warrants another invitation, independently of app releases.
const EDUCATIONAL_VERSION = 1;

@Injectable({ providedIn: 'root' })
export class CalendarPracticeProgress {
  private readonly time = inject(BusinessTimeService);
  private readonly memory = new Map<string, string>();

  // Resolve once after sign-in. Reading an invitation or recovery offer has no side effects.
  entry(username: string): 'invite' | 'ordinary' | CalendarPracticeRun {
    const key = this.key(username);
    let value = this.memory.get(key);
    if (!value) {
      try {
        value = localStorage.getItem(key) ?? undefined;
      } catch {
        return 'invite';
      }
    }
    if (!value) return 'invite';
    let saved: (StoredProgress & { version: number }) | null;
    try {
      saved = JSON.parse(value);
    } catch {
      return 'invite';
    }
    if (saved?.version !== EDUCATIONAL_VERSION) return 'invite';
    if (saved.status === 'declined' || saved.status === 'exited' || saved.status === 'completed')
      return 'ordinary';
    if (saved.status !== 'active' || (saved.scope !== 'full' && saved.scope !== 'calendar'))
      return 'invite';

    const episode = CALENDAR_EPISODES.find((group) =>
      group.some((task) => task.id === saved.pending),
    );
    if (!episode) return 'invite';
    const today = this.today();
    return {
      username,
      scope: saved.scope,
      pending: saved.referenceDate === today ? saved.pending : episode[0].id,
      scenario: calendarPracticeScenario(today),
    };
  }

  start(username: string, scope: PracticeScope): CalendarPracticeRun {
    return this.checkpoint({
      username,
      scope,
      pending: CALENDAR_EPISODES[0][0].id,
      scenario: calendarPracticeScenario(this.today()),
    });
  }

  // The caller records a new pending task only after the preceding operation succeeds.
  checkpoint(run: CalendarPracticeRun): CalendarPracticeRun {
    const { username, scope, pending, scenario } = run;
    this.write(username, {
      status: 'active',
      scope,
      pending,
      referenceDate: scenario.referenceDate,
    });
    return run;
  }

  end(username: string, status: PracticeEnd) {
    this.write(username, { status });
  }

  private today() {
    return this.time.currentLocalDateTime().slice(0, 10);
  }

  private key(username: string) {
    if (!username.trim()) throw new Error('Practice requires an authenticated account');
    return 'catworld.practice.' + encodeURIComponent(username);
  }

  private write(username: string, progress: StoredProgress) {
    const key = this.key(username);
    const value = JSON.stringify({ version: EDUCATIONAL_VERSION, ...progress });
    try {
      localStorage.setItem(key, value);
      this.memory.delete(key);
    } catch {
      // Preserve progress in this tab when browser storage is unavailable.
      this.memory.set(key, value);
    }
  }
}
