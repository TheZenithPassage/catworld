import type { PracticeCard } from '../../../shared/practice/practice-stage';
import type { I18nService } from '../../../core/i18n/i18n.service';
import type { CalendarDisplayMode } from '../pages/calendar-page/calendar-display-mode';
import type { CalendarPage, CalendarPracticeOptions } from '../pages/calendar-page/calendar-page';
import {
  getCalendarDailyStays,
  type CalendarDailyMovementKind,
} from '../pages/calendar-page/calendar-daily-aggregate';
import {
  explorationTasks,
  type CalendarPracticeRun,
  type ExplorationTask,
} from './calendar-practice-progress';
import { practiceMotion } from '../../../shared/practice/practice-motion';
import { explorationCopy } from './calendar-exploration.translations';
import {
  framePracticeVisits,
  playPracticeVisits,
  practiceVisits,
} from './calendar-practice-motion';
import type { PracticeIds } from './practice-records';

type Anchor = () => HTMLElement | null;
type Copy = string | Pick<PracticeCard, 'title' | 'body' | 'context' | 'keepVisible' | 'gesture'>;

export function explorationStart(run: CalendarPracticeRun, ids: PracticeIds) {
  const { pending, scenario } = run;
  const filtered = ['find-first-visit', 'revisit-month', 'clear-search'].includes(pending);
  const marker = ['find-transfer', 'read-transfer', 'restore-standard-view'].includes(pending);
  const count = ['open-total', 'compare-movements'].includes(pending);
  const focus = scenario.returnVisit.booking.startAt.slice(0, 10);
  const month =
    pending === 'finish'
      ? scenario.referenceDate.slice(0, 7)
      : pending === 'revisit-month'
        ? scenario.conflictingAttempt.booking.startAt.slice(0, 7)
        : focus.slice(0, 7);
  const exploration: NonNullable<CalendarPracticeOptions['exploration']> = {
    referenceDate: scenario.referenceDate,
    catId: filtered ? ids.catId : null,
    mode: marker ? 'entry-exit-markers' : count ? 'daily-counts' : 'daily-labels',
    cancelled: pending === 'inspect-cancellation' || pending === 'hide-cancellation',
  };
  return { month, exploration };
}

interface WalkHost {
  show(card: PracticeCard): void;
  checkpoint(task: ExplorationTask): void;
  finish(): void;
  failed(): void;
}

// Tasks use the same rendered controls for a fresh walkthrough and a reconstructed one.
// Checkpoints describe the next outcome. Individual instructions are local to the task.
export class CalendarExploration {
  private readonly copy: ReturnType<typeof explorationCopy>;
  private readonly date: string;
  private readonly root: HTMLElement;
  private readonly document: Document;
  private readonly changes: MutationObserver;
  private step?: {
    anchor: Anchor;
    copy: Copy;
    done?: () => boolean;
    resolve: () => void;
    optional?: boolean;
  };
  private presented?: HTMLElement;
  private frame?: number;
  private stopped = false;
  private readonly animations = new Set<Animation>();

  constructor(
    private readonly page: CalendarPage,
    private readonly grid: HTMLElement,
    private readonly overview: HTMLElement,
    private readonly run: CalendarPracticeRun,
    private readonly ids: PracticeIds,
    i18n: I18nService,
    private readonly host: WalkHost,
  ) {
    this.root = grid.closest('app-calendar-page')!;
    this.document = grid.ownerDocument;
    const shared = page.stays().find((stay) => stay.stayId === ids.supporting.sharedDeparture);
    this.copy = explorationCopy(i18n, run.scenario, page.businessTime, shared?.cats);
    this.date = run.scenario.returnVisit.booking.startAt.slice(0, 10);
    // FullCalendar can replace its nodes without an Angular render.
    this.changes = new MutationObserver(() => this.refresh());
    this.changes.observe(grid, { subtree: true, childList: true });
  }

  async start(from: ExplorationTask) {
    try {
      this.restore(from);
      for (const task of explorationTasks.slice(explorationTasks.indexOf(from))) {
        if (this.stopped) return;
        this.host.checkpoint(task);
        await this.teach(task);
      }
    } catch {
      if (!this.stopped) this.fail();
    }
  }

  private restore(task: ExplorationTask) {
    if (['explore-day', 'check-shared-visit', 'read-shared-visit'].includes(task))
      this.page.openDay(this.date);
    const details: Partial<Record<ExplorationTask, string | null | undefined>> = {
      'read-return-visit': this.ids.returnVisitId,
      'read-shared-visit': this.ids.supporting.sharedDeparture,
      'read-transfer': this.ids.supporting.withTransfer,
      'inspect-cancellation': this.ids.supporting.cancellation,
    };
    const stay = details[task];
    if (stay) this.page.openStay(stay, this.date);
  }

  private async teach(task: ExplorationTask) {
    const { copy: t, page, ids, date } = this;
    const day = this.day(date);
    const shared = ids.supporting.sharedDeparture;
    const month = () => this.monthHeading();
    const criteria = this.onPage('#calendar-applied-filters');
    const selectedView = () => this.viewControl(page.displayMode())();
    const cancellationDay = this.day(this.run.scenario.visitToCancel.booking.startAt.slice(0, 10));
    switch (task) {
      case 'check-return-visit':
        return this.openVisit(
          this.visit(ids.returnVisitId, date),
          { ...t.check, context: () => [month(), ...this.visitDays(ids.returnVisitId)] },
          ids.returnVisitId,
        );
      case 'read-return-visit':
        return this.closeVisit(`${t.nights} ${t.closeVisit}`, this.detail('duration'));
      case 'open-day': {
        let detours = 0;
        do {
          await this.act(
            day,
            {
              ...t.openDay,
              context: () => [month()],
              gesture:
                detours === 1
                  ? {
                      kind: 'point',
                      reference: (cell) => cell.querySelector('.fc-daygrid-day-number'),
                    }
                  : undefined,
            },
            () => page.selectedDay() === date || !!page.practiceStay(),
          );
          if (page.practiceStay()) {
            await this.closeVisit(t.detour);
            detours++;
          }
        } while (!page.selectedDay() && !this.stopped);
        return;
      }
      case 'explore-day': {
        // Derive the order from the daily summary, which already omits empty groups.
        // On recovery, Material attaches the dialog after its opening request.
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        if (this.stopped) return;
        const sections = this.summary()?.querySelectorAll<HTMLElement>('[data-movement]') ?? [];
        for (const section of sections) {
          const kind = section.dataset['movement'] as CalendarDailyMovementKind;
          if (t.groups[kind] && section.isConnected)
            await this.instruct(
              this.group(kind),
              { body: t.groups[kind], context: () => this.summaryHeading() },
              undefined,
              true,
            );
        }
        return;
      }
      case 'check-shared-visit':
        return this.openVisit(
          () => this.summary()?.querySelector(`[data-practice-open-stay="${shared}"]`) ?? null,
          { body: t.shared, context: () => [...this.summaryHeading(), this.group('departure')()] },
          shared,
        );
      case 'read-shared-visit': {
        const stay = page.stays().find((item) => item.stayId === shared)!;
        await this.closeVisit(
          `${t.sharedLength(stay.numberOfNights)} ${t.backDay}`,
          this.detail('duration'),
        );
        return this.closeDay(t.closeDay, () => [this.group('departure')()]);
      }
      case 'compare-totals':
        await this.explain(day, { body: t.standard, context: () => [month(), selectedView()] });
        return this.view('daily-counts', t.chooseTotals, day);
      case 'open-total': {
        const aggregate = page.dailyAggregates().find((item) => item.date === date)!;
        const groups = getCalendarDailyStays(page.filteredStays(), date);
        const bookings = new Set(
          Object.values(groups)
            .flat()
            .map((m) => m.stay.stayId),
        ).size;
        const arrivals = aggregate.participants.filter((p) => p.hasEntry).length;
        const departures = aggregate.participants.filter((p) => p.hasExit).length;
        const total = this.onPage(`[data-practice-total="${date}"]`);
        const totals = t.totals(bookings, aggregate.count, arrivals, departures);
        await this.act(
          total,
          {
            ...totals,
            body: `${totals.body}\n\n${t.total}`,
            context: () => [month(), selectedView(), day()],
          },
          () => page.selectedDay() === date,
        );
        const kinds = (Object.keys(groups) as CalendarDailyMovementKind[]).filter(
          (kind) => groups[kind].length,
        );
        return this.closeDay(t.readTotal, () => kinds.map((kind) => this.group(kind)()));
      }
      case 'compare-movements':
        return this.view('entry-exit-markers', t.chooseMoves, day);
      case 'find-transfer':
        const label = this.visit(ids.supporting.sharedDeparture, date)();
        await this.explain(day, {
          body: t.moves(!!label?.querySelector('.stay-event__name-list--abbreviated')),
          context: () => [month(), selectedView()],
        });
        return this.openVisit(
          this.visit(
            ids.supporting.withTransfer,
            this.run.scenario.supportingVisits.withTransfer.booking.endAt.slice(0, 10),
          ),
          { body: t.transfer, context: () => [month(), selectedView(), day()] },
          ids.supporting.withTransfer,
        );
      case 'read-transfer':
        return this.closeVisit(`${t.leg} ${t.closeVisit}`, this.detail('departure-transfer'));
      case 'restore-standard-view':
        return this.view('daily-labels', t.standardAgain, day);
      case 'filter-cat': {
        await this.openFilters({ ...t.search, context: () => [month(), selectedView(), day()] });
        const selector = this.onPage('[data-stay-search="cat"]');
        do {
          await this.act(
            selector,
            page.draftSearchFilters().catId ? t.wrong : t.cat,
            () => !!page.draftSearchFilters().catId,
          );
          if (page.draftSearchFilters().catId !== ids.catId) {
            const wrong = page.draftSearchFilters().catId;
            await this.act(selector, t.wrong, () => page.draftSearchFilters().catId !== wrong);
          }
        } while (page.draftSearchFilters().catId !== ids.catId && !this.stopped);
        return this.filter('filter', { body: t.apply, context: () => [selector()] });
      }
      case 'find-first-visit':
        await this.explain(this.visit(ids.returnVisitId, date), {
          body: t.filtered,
          context: () => [month(), criteria(), ...this.visitDays(ids.returnVisitId)],
        });
        return this.navigate('prev', {
          body: t.previous,
          context: () => [criteria(), ...this.visitDays(ids.returnVisitId)],
        });
      case 'revisit-month':
        await this.explain(this.visit(ids.firstVisitId), {
          body: t.earlier,
          context: () => [month(), criteria(), ...this.visitDays(ids.firstVisitId)],
        });
        return this.navigate('next', {
          body: t.following,
          context: () => [criteria(), ...this.visitDays(ids.firstVisitId)],
        });
      case 'clear-search':
        await this.openFilters({
          body: `${t.criteria} ${t.open}`,
          context: () => [month(), criteria(), ...this.visitDays(ids.returnVisitId)],
        });
        await this.filter('restore', { body: t.clear, context: () => [criteria()] });
        return this.explain(() => this.overview, {
          body: t.all,
          context: () => [month()],
          keepVisible: () => practiceVisits(this.grid),
        });
      case 'find-cancellation':
        await this.toggleCancelled(true, t.showCancelled, t.enable);
        return this.openVisit(
          this.visit(ids.supporting.cancellation),
          { body: t.cancelled, context: () => [month(), cancellationDay()] },
          ids.supporting.cancellation,
        );
      case 'inspect-cancellation':
        return this.closeVisit(
          `${t.cancelledStatus} ${t.closeVisit}`,
          this.detail('cancelled'),
          this.detail('duration'),
        );
      case 'hide-cancellation':
        return this.toggleCancelled(
          false,
          { body: t.open, context: () => [month(), cancellationDay()] },
          { body: t.hide, context: () => [cancellationDay()] },
        );
      case 'return-today':
        await this.navigate('today', {
          body: `${t.hidden}\n\n${t.today}`,
          context: () => [cancellationDay()],
        });
        return this.explain(this.day(this.run.scenario.referenceDate), {
          body: t.here,
          context: () => [month()],
        });
      case 'finish':
        return this.ending();
    }
  }

  private onPage(selector: string): Anchor {
    return () => this.root.querySelector<HTMLElement>(selector);
  }
  private day(date: string) {
    return this.onPage(`[data-practice-day="${date}"]`);
  }
  private monthHeading() {
    return this.onPage('.calendar-sticky-month--visible')() ?? this.onPage('.month-title')();
  }
  private visitDays(id: string | null | undefined) {
    return practiceVisits(this.grid).filter((item) => item.dataset['practiceStay'] === id);
  }
  private visit(id: string | null | undefined, date?: string): Anchor {
    if (!id) throw new Error('Missing practice stay');
    return () =>
      (date ? this.day(date)() : this.grid)?.querySelector<HTMLElement>(
        `[data-practice-stay="${id}"]`,
      ) ?? null;
  }
  private summary() {
    return this.document.querySelector<HTMLElement>(`[data-practice-day-dialog="${this.date}"]`);
  }
  private summaryHeading() {
    const summary = this.summary();
    return [
      summary?.querySelector<HTMLElement>('.daily-summary-date'),
      summary?.querySelector<HTMLElement>('.daily-summary-total'),
    ];
  }
  private group(kind: CalendarDailyMovementKind): Anchor {
    return () => this.summary()?.querySelector<HTMLElement>(`[data-movement="${kind}"]`) ?? null;
  }
  private detail(part: string): Anchor {
    return () =>
      this.document.querySelector<HTMLElement>(
        `[data-practice-stay-dialog="${this.page.practiceStay()}"] [data-practice-${part}]`,
      );
  }
  private openVisit(anchor: Anchor, copy: Copy, id: string | null | undefined) {
    return this.act(anchor, copy, () => this.page.practiceStay() === id);
  }
  private closeVisit(body: string, result?: Anchor, related?: Anchor) {
    const close = this.detail('close');
    return this.act(
      () => ((!result || result()) && (!related || related()) ? close() : null),
      {
        body,
        context: result
          ? () => [close()?.closest('.dialog-header')?.querySelector('h2'), result(), related?.()]
          : undefined,
      },
      () => !this.page.practiceStay(),
    );
  }
  private closeDay(body: string, results: () => (HTMLElement | null)[]) {
    return this.act(
      () => {
        const evidence = results();
        return evidence.length && evidence.every(Boolean)
          ? (this.summary()?.querySelector<HTMLElement>('[data-practice-close]') ?? null)
          : null;
      },
      { body, context: () => [...this.summaryHeading(), ...results()] },
      () => !this.page.selectedDay(),
    );
  }
  private viewControl(mode: CalendarDisplayMode) {
    return this.onPage(`[data-calendar-view="${mode}"]`);
  }
  private async view(mode: CalendarDisplayMode, body: string, day: Anchor) {
    await this.act(
      this.viewControl(mode),
      {
        body,
        context: () => [this.monthHeading(), this.viewControl(this.page.displayMode())(), day()],
      },
      () => this.page.displayMode() === mode,
    );
    if (this.stopped || !this.overview.isConnected) return;
    // Let the new arrangement of the month register before following the
    // same date. There is no reading or task completion on this handoff.
    await new Promise<void>((resolve) =>
      this.host.show({
        body: '',
        presentation: 'panorama',
        target: this.overview,
        context: () => [this.monthHeading(), this.viewControl(mode)()],
        onHighlighted: resolve,
      }),
    );
    await new Promise<void>((resolve) => setTimeout(resolve, practiceMotion.resultPreview));
  }
  private navigate(
    destination: 'prev' | 'next' | 'today',
    copy: Pick<PracticeCard, 'body' | 'context'>,
  ) {
    const from = this.page.visibleMonth();
    return this.act(
      this.onPage(`[data-calendar-navigation="${destination}"]`),
      { ...copy, context: () => [this.monthHeading(), ...(copy.context?.() ?? [])] },
      () => this.page.visibleMonth() !== from && !this.page.loading(),
    );
  }
  private openFilters(copy: Copy) {
    return this.act(this.onPage('[aria-controls="calendar-filters"]'), copy, () =>
      this.page.filtersOpen(),
    );
  }
  private async toggleCancelled(visible: boolean, instruction: Copy, copy: Copy) {
    await this.openFilters(instruction);
    await this.act(
      this.onPage('[data-stay-status="cancelled"]'),
      copy,
      () => this.page.isStatusVisible('cancelled') === visible,
    );
    this.page.filtersOpen.set(false);
  }

  private explain(anchor: Anchor, copy: Copy) {
    return this.instruct(anchor, copy);
  }
  private act(anchor: Anchor, copy: Copy, done: () => boolean) {
    return this.instruct(anchor, copy, done);
  }
  private instruct(anchor: Anchor, copy: Copy, done?: () => boolean, optional = false) {
    if (this.stopped) throw new Error('Practice closed');
    return new Promise<void>((resolve) => {
      this.step = { anchor, copy, done, resolve, optional };
      this.presented = undefined;
      this.refresh();
    });
  }

  // Read after render, including CDK overlays and FullCalendar's own render cycle.
  // Advancing depends on an observable outcome, never the pointer event itself.
  refresh() {
    if (!this.step || this.frame !== undefined || this.stopped) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = undefined;
      const step = this.step;
      if (!step || this.stopped) return;
      if (step.done?.()) {
        this.step = undefined;
        step.resolve();
        return;
      }
      const target = step.anchor();
      if (!target?.isConnected) {
        if (step.optional) {
          this.step = undefined;
          step.resolve();
          return;
        }
        if (this.page.loading() || this.detail('detail-loading')()) return;
        this.fail();
        return;
      }
      if (this.presented === target) return;
      this.presented = target;
      this.host.show({
        ...(typeof step.copy === 'string' ? { body: step.copy } : step.copy),
        target,
        interactive: !!step.done,
        action: step.done ? undefined : this.copy.next,
      });
    });
  }

  advance() {
    if (!this.step || this.step.done || !this.presented) return;
    const step = this.step;
    this.step = undefined;
    step.resolve();
  }

  private async filter(phase: 'filter' | 'restore', copy: Copy) {
    const applying = phase === 'filter';
    const before = this.page.filteredStays();
    if (applying) this.page.practicePreview.set(before);
    try {
      await this.act(
        this.onPage(applying ? '.apply-filters' : '.clear-filters'),
        copy,
        () => this.page.searchFilters().catId === (applying ? this.ids.catId : null),
      );
      this.page.filtersOpen.set(false);
      // Use the real search result to keep matches stationary, even when the
      // description of the applied criteria wraps onto another line.
      const matches = applying ? this.page.filteredStays() : before;
      await this.animateVisits(phase, new Set(matches.map((stay) => stay.stayId)));
    } finally {
      this.page.practicePreview.set(null);
    }
  }

  private async animateVisits(
    phase: 'filter' | 'restore' | 'finish',
    matches?: ReadonlySet<string>,
  ) {
    if (this.stopped) return;
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    if (this.stopped) return;
    const visits = framePracticeVisits(this.grid, this.ids.returnVisitId);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const targets = visits.filter((el) => !matches?.has(el.dataset['practiceStay']!));
    const effects = targets.map((node, index) => {
      const effect =
        phase === 'filter'
          ? node.animate(
              [
                { opacity: 1, scale: 1 },
                { opacity: 0, scale: 0.9 },
              ],
              { duration: practiceMotion.filter, fill: 'forwards', easing: 'ease-in' },
            )
          : node.animate(
              phase === 'restore'
                ? [
                    { opacity: 0, scale: 0.9 },
                    { opacity: 1, scale: 1 },
                  ]
                : [
                    { scale: 1 },
                    { scale: 1.07, backgroundColor: 'var(--color-primary)' },
                    { scale: 1 },
                  ],
              {
                duration:
                  phase === 'restore' ? practiceMotion.filter : practiceMotion.acknowledgement,
                delay:
                  ((phase === 'restore' ? practiceMotion.dayStagger : practiceMotion.filter) *
                    index) /
                  Math.max(1, targets.length - 1),
                easing: 'ease-in-out',
                fill: 'backwards',
              },
            );
      effect.pause();
      return effect;
    });
    for (const animation of effects) this.animations.add(animation);
    await playPracticeVisits(this.overview, effects, this.host.show);
    this.animations.clear();
  }

  private async ending() {
    await this.animateVisits('finish');
    if (this.stopped) return;
    this.host.finish();
  }
  private fail() {
    this.destroy();
    this.host.failed();
  }
  destroy() {
    this.stopped = true;
    this.step = undefined;
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    this.changes.disconnect();
    this.page.practicePreview.set(null);
    for (const animation of this.animations) animation.cancel();
    this.page.closePracticeDialogs();
  }
}
