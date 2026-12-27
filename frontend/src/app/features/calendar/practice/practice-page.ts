import { HttpErrorResponse } from '@angular/common/http';
import { MatButton } from '@angular/material/button';
import {
  afterEveryRender,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { firstValueFrom, Observable } from 'rxjs';
import { AuthSessionService } from '../../../core/auth/auth-session.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { PracticeAccess } from '../../../core/practice/practice-access';
import { PracticeEnd, PracticeHistory } from '../../../core/practice/practice-history';
import { BusinessTimeService } from '../../../core/time/business-time.service';
import {
  PracticeStage,
  PracticeCard,
  practiceChrome,
} from '../../../shared/practice/practice-stage';
import { PracticeWelcome, WelcomeMode } from '../../../shared/practice/practice-welcome';
import { PRACTICE_WELCOME_COPY } from '../../../shared/practice/practice-welcome.translations';
import { CreateCatRequest } from '../../cats/models/cat.model';
import { CatApiService } from '../../cats/services/cat-api.service';
import { CreateOwnerRequest } from '../../owners/models/owner.model';
import { OwnerApiService } from '../../owners/services/owner-api.service';
import { CreateStayRequest, Stay } from '../../stays/models/stay.model';
import { StayCreatePage } from '../../stays/pages/stay-create-page/stay-create-page';
import { StayApiService } from '../../stays/services/stay-api.service';
import {
  CALENDAR_PRACTICE,
  CalendarPage,
  CalendarPracticeOptions,
  CalendarPracticeTargets,
} from '../pages/calendar-page/calendar-page';
import {
  CalendarPracticeProgress,
  CalendarPracticeRun,
  CalendarTask,
  calendarObjective,
  isExplorationTask,
  ExplorationTask,
} from './calendar-practice-progress';
import { CalendarExploration, explorationStart } from './calendar-exploration';
import {
  framePracticeVisits,
  playPracticeVisits,
  practiceVisits,
  reservePracticeRows,
} from './calendar-practice-motion';
import { FirstPracticeBooking } from './first-practice-booking';
import { practiceCopy } from './practice-page.translations';
import { PracticeIds, PracticeRecords } from './practice-records';

@Component({
  selector: 'app-practice-page',
  templateUrl: './practice-page.html',
  imports: [
    MatButton,
    CalendarPage,
    FirstPracticeBooking,
    StayCreatePage,
    PracticeWelcome,
    PracticeStage,
  ],
  providers: [
    PracticeRecords,
    {
      provide: CALENDAR_PRACTICE,
      useFactory: (): CalendarPracticeOptions => ({
        month: inject(BusinessTimeService).currentLocalDateTime().slice(0, 7),
        firstVisitId: null,
        returnVisitId: null,
        reveal: null,
      }),
    },
  ],
  styles: `
    :host {
      display: block;
    }
    .practice-workspace {
      min-width: 0;
    }
    .practice-transition {
      grid-area: actions;
      justify-content: center;
      color: var(--color-text);
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      align-items: center;
      font-size: 0.875rem;
    }
  `,
})
export class PracticePage {
  private readonly access = inject(PracticeAccess);
  private readonly accountId = inject(AuthSessionService).getAccountId()!;
  private readonly history = inject(CalendarPracticeProgress);
  private readonly records = inject(PracticeRecords);
  private readonly owners = inject(OwnerApiService);
  private readonly cats = inject(CatApiService);
  private readonly stays = inject(StayApiService);
  private readonly i18n = inject(I18nService);
  protected readonly chrome = computed(() => practiceChrome[this.i18n.language()]);
  private readonly lifecycle = inject(DestroyRef);
  private readonly calendar = inject(CALENDAR_PRACTICE);
  protected readonly storage = inject(PracticeHistory);
  private recovery = this.access.recovery;
  private readonly saved = this.access.replay
    ? this.storage.saved(this.accountId, this.access.replay)
    : this.storage.read(this.accountId);
  protected readonly quoteTitle = computed(() => this.i18n.text().calendar.actions.quote);
  private readonly interrupted = typeof this.saved === 'object' ? this.saved : null;
  protected readonly scope =
    this.recovery?.scope ?? this.access.replay ?? this.interrupted?.scope ?? 'full';
  protected handingOff = false;
  private waitingForDecision = false;
  private restoreLater = false;
  private restoreCalendar = false;
  private previous: WelcomeMode | null = null;
  private retryRun: CalendarPracticeRun | null = null;
  private allocation?: Promise<boolean>;
  private readonly confirming = signal(false);
  private targets: CalendarPracticeTargets | null = null;
  private exiting = false;
  private exploration?: CalendarExploration;
  readonly mode = signal<WelcomeMode | null>(
    !this.access.canStudy(this.scope)
      ? 'restricted'
      : this.access.restarting
        ? 'restart'
        : this.recovery || this.interrupted
          ? 'resume'
          : 'welcome',
  );
  readonly cover = computed(() => (this.confirming() ? 'exit' : this.mode()));
  readonly card = signal<PracticeCard | null>(null);
  readonly busy = signal(false);
  private readonly awaitingPracticeData = signal(false);
  protected readonly preparationMessage = computed(() =>
    this.awaitingPracticeData()
      ? PRACTICE_WELCOME_COPY[this.i18n.language()].preparing.message
      : null,
  );
  readonly problem = signal<string | null>(null);
  readonly run = signal<CalendarPracticeRun | null>(null);
  readonly ids = signal<PracticeIds | null>(null);
  readonly screen = signal<'calendar' | 'first' | 'return' | null>(null);
  private readonly calendarPage = viewChild(CalendarPage);
  private readonly welcome = viewChild(PracticeWelcome);
  private readonly returnBooking = viewChild<unknown, ElementRef<HTMLElement>>('returnBooking', {
    read: ElementRef,
  });
  protected readonly opening = signal(false);
  readonly returning = computed(() => {
    const ids = this.ids(),
      run = this.run();
    return run && ids?.ownerId && ids.catId
      ? { run, ownerId: ids.ownerId, catId: ids.catId }
      : null;
  });

  constructor() {
    this.access.enter();
    afterEveryRender(() => this.exploration?.refresh());
    this.lifecycle.onDestroy(() => {
      this.stopExploration();
      if (this.access.active() && !this.handingOff) this.access.reset();
    });
    effect(() => {
      if (this.access.interrupted() && !this.exiting && !this.handingOff) {
        this.stopExploration();
        this.screen.set(null);
        this.mode.set('expired');
      }
    });
    if (this.access.replay && !this.access.restarting && !this.recovery) {
      if (this.interrupted) void this.resume();
      else if (this.scope !== 'full' || this.access.afterCalendar) void this.begin();
    }
  }

  begin() {
    this.recovery = null;
    if ((this.scope !== 'calendar' && this.scope !== 'full') || this.access.afterCalendar)
      return this.prepareJourney(false);
    return this.prepare(this.history.begin(this.accountId, this.scope), false);
  }

  resume() {
    if (this.recovery && !this.recovery.resume) return this.begin();
    this.recovery = null;
    const saved = this.history.entry(this.accountId, this.scope);
    return typeof saved === 'object' ? this.prepare(saved, true) : this.prepareJourney(true);
  }

  retry() {
    // Provisioning holds its own attempt. Once the calendar is running,
    // recover its current task before considering the later sections.
    if (this.retryRun) return this.prepare(this.retryRun, this.restoreCalendar);
    const calendar = this.run();
    return calendar ? this.prepare(calendar, true) : this.prepareJourney(this.restoreLater);
  }

  restart() {
    if (this.mode() === 'restart') return this.begin();
    this.previous = this.mode();
    this.mode.set('restart');
    return;
  }
  back() {
    if (this.mode() === 'restart' && !this.confirming()) {
      if (this.previous) this.mode.set(this.previous);
      else void this.finish(null);
    } else this.stay();
  }

  async prepareJourney(restore: boolean) {
    if (this.busy() || this.exiting || !this.access.canStudy(this.scope)) return;
    this.busy.set(true);
    this.restoreLater = restore;
    this.mode.set('preparing');
    try {
      await this.access.allocate(this.accountId, {
        scope: this.scope,
        resume: restore,
        afterCalendar: this.access.afterCalendar,
      });
      if (this.exiting || this.lifecycle.destroyed) return;
      if (this.confirming()) {
        this.waitingForDecision = true;
        return;
      }
      this.handOff(restore);
    } catch (error) {
      if (!this.exiting)
        this.mode.set(
          error instanceof HttpErrorResponse && error.error?.code === 'PRACTICE_CAPACITY'
            ? 'capacity'
            : 'error',
        );
    } finally {
      this.busy.set(false);
    }
  }

  private handOff(restore: boolean, continuing = false) {
    this.handingOff = true;
    this.stopExploration();
    this.card.set(null);
    this.mode.set(null);
    const saved = restore ? this.storage.saved(this.accountId, this.scope) : null;
    const date =
      this.run()?.scenario.referenceDate ??
      this.history.begin(this.accountId, this.scope).scenario.referenceDate;
    this.access.journey.set({
      scope: this.scope,
      saved,
      date,
      continuing: continuing || saved?.continuing,
    });
  }

  private calendarComplete() {
    if (this.scope === 'calendar') {
      this.card.set(null);
      this.mode.set('section');
    } else this.handOff(false);
  }

  private async prepare(run: CalendarPracticeRun, restore: boolean) {
    if (this.busy() || this.exiting || !this.access.canStudy(this.scope)) return;
    // Keep the first form mounted when retrying preparation before any save could run.
    const keepOwnerDraft =
      run.pending === 'create-owner' &&
      this.screen() === 'first' &&
      this.access.current === 'waiting';
    this.restoreCalendar = restore;
    this.stopExploration();
    this.retryRun = run;
    this.busy.set(true);
    this.opening.set(run.pending === 'introduce-calendar');
    this.targets = null;
    if (!keepOwnerDraft) {
      this.screen.set(null);
      this.card.set(null);
    }
    this.mode.set('preparing');
    try {
      // The first task presents an empty month. Let the operator read the story
      // and enter a name while Flyway runs. Every data operation awaits the handle.
      this.allocation = this.access
        .allocate(this.accountId, {
          scope: this.scope,
          resume: restore,
          afterCalendar: false,
        })
        .then(
          () => true,
          (error) => {
            if (!this.lifecycle.destroyed && !this.exiting) {
              // Allocation can fail while the empty month is already mounted.
              // Retire that month before a retry needs a fresh calendar-ready event.
              this.targets = null;
              if (this.screen() === 'calendar') this.screen.set(null);
              this.mode.set(
                error instanceof HttpErrorResponse && error.error?.code === 'PRACTICE_CAPACITY'
                  ? 'capacity'
                  : 'error',
              );
            }
            return false;
          },
        );
      if (run.pending !== 'introduce-calendar' && !(await this.allocation)) return;
      if (this.lifecycle.destroyed || this.exiting) return;
      const ids = await this.records.prepare(run);
      if (this.lifecycle.destroyed || this.exiting || this.mode() !== 'preparing') return;
      this.ids.set(ids);
      this.run.set(this.history.checkpoint(run));
      this.retryRun = null;
      this.show(run.pending);
    } catch {
      this.failed();
    } finally {
      this.busy.set(false);
    }
  }

  private show(task: CalendarTask) {
    switch (task) {
      case 'create-owner':
      case 'create-cat':
      case 'choose-dates':
      case 'save-first-visit':
        this.mode.set(null);
        this.screen.set('first');
        break;
      case 'find-returning-family':
      case 'try-overlapping-dates':
      case 'correct-dates':
        this.mode.set(null);
        this.screen.set('return');
        break;
      case 'introduce-calendar':
      case 'highlight-today':
      case 'review-month':
      case 'open-booking':
      case 'show-first-visit':
      case 'introduce-families':
      case 'show-return-visit':
        this.showCalendar(null);
        break;
      default:
        if (isExplorationTask(task)) this.showCalendar(null);
        else this.mode.set('error');
    }
  }

  private showCalendar(reveal: CalendarPracticeOptions['reveal']) {
    const run = this.run()!,
      ids = this.ids()!;
    const start =
      run.pending === 'show-return-visit' || isExplorationTask(run.pending)
        ? explorationStart(run, ids)
        : { month: run.scenario.firstVisit.booking.startAt.slice(0, 7), exploration: undefined };
    Object.assign(this.calendar, {
      ...start,
      reveal,
      firstVisitId: ids.firstVisitId,
      returnVisitId: ids.returnVisitId,
    } satisfies CalendarPracticeOptions);
    if (reveal !== 'support') this.card.set(null);
    this.targets = null;
    if (this.screen() === 'calendar') this.calendarPage()?.loadStays();
    else this.screen.set('calendar');
  }

  async ready(targets: CalendarPracticeTargets) {
    if (!this.canPresentCalendar(targets)) return;
    this.targets = targets;
    if (this.opening() && this.cover() === 'preparing') {
      await this.welcome()?.reveal(targets.overview);
      if (this.targets !== targets || !this.canPresentCalendar(targets)) return;
    }
    this.opening.set(false);
    this.mode.set(null);
    if (this.calendar.firstVisitId && !this.calendar.exploration) {
      reservePracticeRows(targets.grid, this.run()!.scenario);
    }
    // The entrance belongs to this batch. Switching views mounts new labels
    // for the same stay without a new batch to play their paused animations.
    const reveal = this.calendar.reveal;
    this.calendar.reveal = null;
    for (const [visitId, effects] of targets.reveals) {
      framePracticeVisits(targets.grid, visitId);
      await playPracticeVisits(targets.overview, effects, (card) => this.instruct(card));
      if (this.targets !== targets || !this.canPresentCalendar(targets)) return;
    }
    if (this.exploration) {
      this.exploration.refresh();
      return;
    }
    const task = this.run()!.pending;
    if (isExplorationTask(task)) this.explore(task);
    else this.describeCalendar(reveal);
  }

  private canPresentCalendar(targets: CalendarPracticeTargets) {
    const mode = this.mode();
    return (
      !this.lifecycle.destroyed &&
      !this.exiting &&
      !this.handingOff &&
      !this.access.interrupted() &&
      this.screen() === 'calendar' &&
      targets.grid.isConnected &&
      (!mode || mode === 'preparing')
    );
  }

  private explore(from: ExplorationTask) {
    this.exploration = new CalendarExploration(
      this.calendarPage()!,
      this.targets!.grid,
      this.targets!.overview,
      this.run()!,
      this.ids()!,
      this.i18n,
      {
        show: (card) => this.instruct(card),
        checkpoint: (task) => this.pending(task),
        finish: () => this.calendarComplete(),
        failed: () => this.failed(),
      },
    );
    void this.exploration.start(from);
  }

  private stopExploration() {
    this.exploration?.destroy();
    this.exploration = undefined;
  }

  protected instruct(card: PracticeCard) {
    // Sample the objective with the instruction, not when a checkpoint is
    // saved. A lookup or a dialog can still be resolving at that point.
    this.card.set({ ...card, objective: calendarObjective(this.run()!.pending) });
  }

  private describeCalendar(reveal: CalendarPracticeOptions['reveal'] = null) {
    const run = this.run()!;
    const text = practiceCopy(
      this.i18n.language(),
      run.scenario,
      this.i18n.text().calendar.actions.createStay,
      this.i18n.formattingLocale(),
    );
    const { overview, grid, create, visit } = this.targets!;
    const month = () => {
      const page = grid.closest('app-calendar-page');
      return (
        page?.querySelector<HTMLElement>('.calendar-sticky-month--visible') ??
        page?.querySelector<HTMLElement>('.month-title')
      );
    };
    const bookingContext = () => [
      month(),
      ...practiceVisits(grid).filter(
        (label) =>
          label !== visit && label.dataset['practiceStay'] === visit?.dataset['practiceStay'],
      ),
    ];
    switch (run.pending) {
      case 'introduce-calendar':
        this.instruct({
          ...text.intro,
          action: text.next,
          target: overview,
          centerOnArea: true,
          context: () => [month()],
          presentation: 'intro',
        });
        break;
      case 'highlight-today': {
        const today = this.calendarPage()?.practiceToday();
        if (today) {
          this.instruct({
            ...text.today,
            target: today,
            action: text.next,
            context: () => [month()],
          });
        } else this.advance();
        break;
      }
      case 'open-booking':
        this.instruct({
          ...text.start,
          target: create,
          interactive: true,
          context: () => [month()],
        });
        break;
      case 'show-first-visit':
        this.instruct({
          ...text.first,
          gesture: reveal === 'first' && visit ? { kind: 'rest' } : undefined,
          action: text.next,
          target: visit ?? overview,
          context: bookingContext,
          presentation: 'success',
        });
        break;
      case 'introduce-families':
      case 'review-month':
        this.instruct({
          ...(run.pending === 'review-month' ? text.month : text.more),
          action: text.next,
          target: overview,
          context: () => [month()],
          keepVisible: () => practiceVisits(grid),
        });
        break;
      case 'find-returning-family':
        this.instruct({
          ...text.again,
          target: create,
          interactive: true,
          context: bookingContext,
        });
        break;
      case 'show-return-visit':
        this.instruct({
          ...text.booked,
          gesture: reveal === 'return' && visit ? { kind: 'recognize' } : undefined,
          target: visit ?? overview,
          context: bookingContext,
          action: text.next,
          presentation: 'success',
        });
        break;
    }
  }

  pending(task: CalendarTask) {
    if (this.exiting || this.lifecycle.destroyed) return;
    this.run.update((run) => this.history.checkpoint({ ...run!, pending: task }));
    this.problem.set(null);
  }

  advance() {
    if (this.busy() || this.exiting || this.mode()) return;
    if (this.exploration) {
      this.exploration.advance();
      return;
    }
    switch (this.run()?.pending) {
      case 'introduce-calendar':
        this.pending('highlight-today');
        this.describeCalendar();
        break;
      case 'highlight-today':
        this.pending('open-booking');
        this.describeCalendar();
        break;
      case 'show-first-visit':
        this.pending('introduce-families');
        this.describeCalendar();
        break;
      case 'introduce-families':
        void this.addFamilies();
        break;
      case 'review-month':
        this.pending('find-returning-family');
        this.describeCalendar();
        break;
      case 'show-return-visit':
        this.explore('check-return-visit');
        break;
    }
  }

  private async addFamilies() {
    this.busy.set(true);
    if (this.targets) {
      this.instruct({ body: '', target: this.targets.overview, presentation: 'panorama' });
    }
    const run = { ...this.run()!, pending: 'review-month' } as const;
    try {
      const ids = await this.records.prepare(run, this.ids()!);
      if (this.lifecycle.destroyed || this.exiting) return;
      this.ids.set(ids);
      this.pending(run.pending);
      this.showCalendar('support');
    } catch {
      this.failed();
    } finally {
      this.busy.set(false);
    }
  }

  openBooking() {
    if (this.mode() || this.busy() || !this.card()?.interactive) return;
    const pending = this.run()!.pending;
    if (pending !== 'open-booking' && pending !== 'find-returning-family') return;
    this.card.set(null);
    if (pending === 'open-booking') this.pending('create-owner');
    this.show(this.run()!.pending);
  }

  protected returnInstruction(card: PracticeCard) {
    if (!card.target) {
      this.instruct(card);
      return;
    }
    this.instruct({
      ...card,
      context: () => {
        const form = this.returnBooking()?.nativeElement;
        const catId = this.ids()?.catId;
        return [
          form?.querySelector<HTMLElement>('[data-practice="stay-owner-lookup"]'),
          form?.querySelector<HTMLElement>(
            catId ? `[data-practice="stay-cat-selected-${CSS.escape(catId)}"]` : '.cat-group-title',
          ) ?? form?.querySelector<HTMLElement>('.cat-selection'),
          form?.querySelector<HTMLElement>('.practice-date-error'),
          card.fieldHints
            ? form?.querySelector<HTMLElement>('[data-practice="stay-create-dates"]')
            : null,
        ].filter((element) => element !== card.target && !card.target?.contains(element ?? null));
      },
    });
  }

  owner(request: CreateOwnerRequest) {
    if (this.run()?.pending !== 'create-owner') return;
    void this.save(this.owners.createOwner(request), (owner) => {
      this.ids.update((ids) => ({ ...ids!, ownerId: owner.id }));
      this.pending('create-cat');
    });
  }

  cat(request: CreateCatRequest) {
    if (this.run()?.pending !== 'create-cat') return;
    void this.save(this.cats.createCat(request), (cat) => {
      this.ids.update((ids) => ({ ...ids!, catId: cat.id }));
      this.pending('choose-dates');
    });
  }

  book(request: CreateStayRequest) {
    if (this.run()?.pending !== 'save-first-visit') return;
    void this.save(this.stays.createStay(request), (stay) => {
      this.ids.update((ids) => ({ ...ids!, firstVisitId: stay.stayId }));
      this.pending('show-first-visit');
      this.showCalendar('first');
    });
  }

  returned(stay: Stay) {
    if (this.run()?.pending !== 'correct-dates' || this.exiting || this.lifecycle.destroyed) return;
    this.ids.update((ids) => ({ ...ids!, returnVisitId: stay.stayId }));
    this.pending('show-return-visit');
    this.showCalendar('return');
  }

  private async save<T>(operation: Observable<T>, onSuccess: (result: T) => void) {
    if (this.busy() || this.exiting || this.cover()) return;
    this.busy.set(true);
    this.awaitingPracticeData.set(this.access.current === 'waiting');
    this.problem.set(null);
    try {
      const allocated = await this.allocation;
      this.awaitingPracticeData.set(false);
      if (!allocated || this.exiting || this.lifecycle.destroyed) return;
      if (typeof this.access.current !== 'object') return this.failed();
      const result = await firstValueFrom(operation);
      if (!this.lifecycle.destroyed && !this.exiting) onSuccess(result);
    } catch (error) {
      if (
        error instanceof HttpErrorResponse &&
        error.status >= 400 &&
        error.status < 500 &&
        error.status !== 410
      )
        this.problem.set(
          practiceCopy(
            this.i18n.language(),
            this.run()!.scenario,
            this.i18n.text().calendar.actions.createStay,
            this.i18n.formattingLocale(),
          ).problem,
        );
      else this.failed();
    } finally {
      this.busy.set(false);
    }
  }

  failed() {
    if (!this.exiting && !this.lifecycle.destroyed)
      this.mode.set(this.access.interrupted() ? 'expired' : 'error');
  }

  askLeave() {
    this.confirming.set(true);
  }

  stay() {
    this.confirming.set(false);
    if (this.waitingForDecision) {
      this.waitingForDecision = false;
      this.handOff(this.restoreLater);
    }
  }

  decline() {
    return this.finish(this.mode() === 'welcome' && !this.access.replay ? 'declined' : 'exited');
  }

  continueFromSection() {
    this.handOff(false, true);
  }

  async finish(outcome: PracticeEnd | null) {
    if (this.exiting) return;
    this.exiting = true;
    this.stopExploration();
    if (outcome) this.history.end(this.accountId, outcome);
    await this.access.release(this.accountId);
    if (!this.lifecycle.destroyed) this.access.finish(!!outcome && !this.access.replay);
  }
}

@Component({
  imports: [PracticePage],
  template: '@if (!access.returning()) { <app-practice-page /> }',
})
export class PracticeLanding {
  protected readonly access = inject(PracticeAccess);
}
