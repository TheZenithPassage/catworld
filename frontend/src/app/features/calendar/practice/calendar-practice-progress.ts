import { Injectable, inject } from '@angular/core';
import {
  PracticeHistory,
  PracticeScope,
  PracticeEnd,
} from '../../../core/practice/practice-history';
import { BusinessTimeService } from '../../../core/time/business-time.service';
import {
  CalendarPracticeScenario,
  PracticeVisit,
  calendarPracticeScenario,
} from './calendar-practice-scenario';

// Each group is one episode. Data requirements move with a task when lessons are reordered.
export const CALENDAR_EPISODES = {
  calendar: [
    { id: 'introduce-calendar', records: 'empty' },
    { id: 'highlight-today', records: 'empty' },
    { id: 'open-booking', records: 'empty' },
  ],
  'first-reservation': [
    { id: 'create-owner', records: 'empty' },
    { id: 'create-cat', records: 'owner' },
    { id: 'choose-dates', records: 'family' },
    { id: 'save-first-visit', records: 'family' },
    { id: 'show-first-visit', records: 'first-visit' },
  ],
  'returning-family': [
    { id: 'introduce-families', records: 'first-visit' },
    { id: 'review-month', records: 'busy-month' },
    { id: 'find-returning-family', records: 'busy-month' },
  ],
  'date-conflict': [
    { id: 'try-overlapping-dates', records: 'busy-month' },
    { id: 'correct-dates', records: 'busy-month' },
    { id: 'show-return-visit', records: 'both-visits' },
  ],
  'stay-detail': [
    { id: 'check-return-visit', records: 'both-visits' },
    { id: 'read-return-visit', records: 'both-visits' },
  ],
  'daily-summary': [
    { id: 'open-day', records: 'both-visits' },
    { id: 'explore-day', records: 'both-visits' },
    { id: 'check-shared-visit', records: 'both-visits' },
    { id: 'read-shared-visit', records: 'both-visits' },
  ],
  'calendar-views': [
    { id: 'compare-totals', records: 'both-visits' },
    { id: 'open-total', records: 'both-visits' },
    { id: 'compare-movements', records: 'both-visits' },
    { id: 'find-transfer', records: 'both-visits' },
    { id: 'read-transfer', records: 'both-visits' },
    { id: 'restore-standard-view', records: 'both-visits' },
  ],
  'search-and-return': [
    { id: 'filter-cat', records: 'both-visits' },
    { id: 'find-first-visit', records: 'both-visits' },
    { id: 'revisit-month', records: 'both-visits' },
    { id: 'clear-search', records: 'both-visits' },
    { id: 'find-cancellation', records: 'both-visits' },
    { id: 'inspect-cancellation', records: 'both-visits' },
    { id: 'hide-cancellation', records: 'both-visits' },
    { id: 'return-today', records: 'both-visits' },
    { id: 'finish', records: 'both-visits' },
  ],
} as const;

export const explorationTasks = [
  ...CALENDAR_EPISODES['stay-detail'],
  ...CALENDAR_EPISODES['daily-summary'],
  ...CALENDAR_EPISODES['calendar-views'],
  ...CALENDAR_EPISODES['search-and-return'],
].map((task) => task.id);

export type ExplorationTask = (typeof explorationTasks)[number];

export function isExplorationTask(id: CalendarTask): id is ExplorationTask {
  return explorationTasks.some((task) => task === id);
}

const episodes = Object.entries(CALENDAR_EPISODES);
const tasks = Object.values(CALENDAR_EPISODES).flat();
export type CalendarTask = (typeof tasks)[number]['id'];

function episodeFor(pending: CalendarTask) {
  const episode = episodes.find(([, group]) => group.some((task) => task.id === pending));
  if (!episode) throw new RangeError('Unknown practice task');
  return episode[0];
}

export function calendarObjective(task: CalendarTask): string {
  // The checkpoint prepares the rejected request. The operator is still
  // making a booking until the server actually reports the conflict.
  return episodeFor(task === 'try-overlapping-dates' ? 'find-returning-family' : task);
}

export interface CalendarPracticeRun {
  readonly accountId: string;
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

@Injectable({ providedIn: 'root' })
export class CalendarPracticeProgress {
  private readonly time = inject(BusinessTimeService);
  private readonly history = inject(PracticeHistory);

  entry(accountId: string, scope?: PracticeScope): 'invite' | 'ordinary' | CalendarPracticeRun {
    const saved = scope
      ? (this.history.saved(accountId, scope) ?? 'ordinary')
      : this.history.read(accountId);
    if (typeof saved === 'string') return saved;
    const episode = episodes.find(([id]) => id === saved.episode)?.[1];
    // The former second introduction is now part of the opening card.
    const pending = saved.pending === 'explain-stay' ? 'introduce-calendar' : saved.pending;
    const task = episode?.find((task) => task.id === pending);
    if (!episode || !task) return 'invite';
    const today = this.today();
    return {
      accountId,
      scope: saved.scope,
      pending: saved.referenceDate === today ? task.id : episode[0].id,
      scenario: calendarPracticeScenario(today),
    };
  }

  // Constructing the offer does not consume it when provisioning or recovery fails.
  begin(accountId: string, scope: PracticeScope): CalendarPracticeRun {
    return {
      accountId,
      scope,
      pending: episodes[0][1][0].id,
      scenario: calendarPracticeScenario(this.today()),
    };
  }

  checkpoint(run: CalendarPracticeRun): CalendarPracticeRun {
    const { accountId, scope, pending, scenario } = run;
    this.history.save(accountId, {
      scope,
      episode: episodeFor(pending),
      pending,
      referenceDate: scenario.referenceDate,
    });
    return run;
  }

  end(accountId: string, status: PracticeEnd) {
    if (status === 'exited') this.history.pause(accountId);
    else this.history.save(accountId, status);
  }

  private today() {
    return this.time.currentLocalDateTime().slice(0, 10);
  }
}
