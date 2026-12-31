import { AsyncPipe, DOCUMENT } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChildren,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatTabLink, MatTabNav, MatTabNavPanel } from '@angular/material/tabs';
import { catchError, fromEvent, map, Observable, of, shareReplay, Subscription } from 'rxjs';

import { AuthSessionService } from '../../../../core/auth/auth-session.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { BusinessTimeService } from '../../../../core/time/business-time.service';
import { formatLocalDate } from '../../../../shared/date/local-date-format';
import { EntityDetailDialogService } from '../../../../shared/entity-detail/entity-detail-dialog.service';
import { foregroundReturns } from '../../../../shared/foreground-returns';
import { FormFeedback } from '../../../../shared/forms/form-field-error';
import type { EntityReference } from '../../../../shared/entity-detail/entity-reference';
import { UiStateComponent } from '../../../../shared/ui-state/ui-state';
import { CreateOperationsTaskDialog } from '../../components/create-operations-task-dialog/create-operations-task-dialog';
import {
  OperationsTask,
  OperationsTaskApiService,
  OperationsTaskBucket,
  OperationsTaskStaySummary,
} from '../../data-access/operations-task-api.service';

type TaskTab = 'ALL' | OperationsTaskBucket;
type ResolutionConflict = {
  task: OperationsTask;
  neighborId?: string;
  updated?: OperationsTask | null;
};
type TaskLink = EntityReference & { entityType: 'owner' | 'cat' | 'stay' };
type StaySummaryResult = { stay: OperationsTaskStaySummary | null };

const OPEN_BUCKETS = ['OVERDUE', 'TODAY', 'UPCOMING', 'UNDATED'] as const;
const REFRESH_INTERVAL_MS = 60_000;

import { SectionHelp } from '../../../../shared/guidance/section-help';
import { ContextHelp } from '../../../../shared/guidance/context-help';

@Component({
  selector: 'app-operations-tasks-page',
  imports: [
    AsyncPipe,
    SectionHelp,
    ContextHelp,
    MatButton,
    MatTabLink,
    MatTabNav,
    MatTabNavPanel,
    UiStateComponent,
  ],
  templateUrl: './operations-tasks-page.html',
  styleUrl: './operations-tasks-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OperationsTasksPage {
  private readonly api = inject(OperationsTaskApiService);
  private readonly details = inject(EntityDetailDialogService);
  private readonly dialog = inject(MatDialog);
  private readonly document = inject(DOCUMENT);
  private readonly businessTime = inject(BusinessTimeService);
  private readonly i18n = inject(I18nService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly feedback = new FormFeedback();
  private readonly resolutionActions = viewChildren<unknown, ElementRef<HTMLButtonElement>>(
    'resolutionAction',
    { read: ElementRef },
  );
  private readonly taskTabs = viewChildren<unknown, ElementRef<HTMLButtonElement>>('taskTab', {
    read: ElementRef,
  });
  private readonly staySummaries = new Map<string, Observable<StaySummaryResult>>();
  private listRequest?: Subscription;
  private refreshTimer?: ReturnType<typeof setTimeout>;

  readonly copy = computed(() => this.i18n.text().operationsTasks);
  readonly tabs: readonly TaskTab[] = [
    'ALL',
    'TODAY',
    'OVERDUE',
    'UPCOMING',
    'UNDATED',
    'RESOLVED',
  ];
  readonly tab = signal<TaskTab>('ALL');
  readonly tasks = signal<OperationsTask[]>([]);
  readonly groups = computed(() => {
    const tab = this.tab();
    const buckets: readonly OperationsTaskBucket[] = tab === 'ALL' ? OPEN_BUCKETS : [tab];
    return buckets
      .map((bucket) => ({
        bucket,
        tasks: this.tasks().filter((task) => task.bucket === bucket),
      }))
      .filter((group) => group.tasks.length > 0);
  });
  readonly loading = signal(false);
  readonly loaded = signal(false);
  readonly loadError = signal(false);
  readonly changingId = signal<string | null>(null);
  readonly resolutionConflict = signal<ResolutionConflict | null>(null);
  readonly resolutionFailedId = signal<string | null>(null);
  readonly unconfirmedTasks = signal<ReadonlySet<string>>(new Set());

  constructor() {
    this.destroyRef.onDestroy(() => clearTimeout(this.refreshTimer));
    fromEvent(this.document, 'visibilitychange')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        if (this.document.visibilityState !== 'visible') {
          clearTimeout(this.refreshTimer);
        }
      });
    foregroundReturns(this.document)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.loadTasks('return'));
    inject(AuthSessionService)
      .sessionResumed.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.loadTasks('return'));
    this.loadTasks();
  }

  loadTasks(reason: 'action' | 'return' | 'scheduled' = 'action'): void {
    clearTimeout(this.refreshTimer);
    this.listRequest?.unsubscribe();
    this.loading.set(true);
    this.listRequest = this.api
      .list(reason !== 'action')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (tasks) => {
          const conflict = this.resolutionConflict();
          const updated = conflict && tasks.find((task) => task.id === conflict.task.id);
          const focusedId = this.document.activeElement?.getAttribute('data-task-id');
          const focusedRetry =
            this.document.activeElement?.matches('button') &&
            this.document.activeElement.closest('app-ui-state[data-task-load-error]');
          const revealConflict =
            !!conflict &&
            (focusedId === conflict.task.id ||
              (focusedRetry && this.unconfirmedTasks().has(conflict.task.id))) &&
            updated?.bucket !== conflict.task.bucket;
          this.resolutionConflict.update((conflict) =>
            conflict ? { ...conflict, updated: updated ?? null } : conflict,
          );
          if (focusedId && this.unconfirmedTasks().has(focusedId) && !revealConflict) {
            this.restoreNeighborFocus(focusedId);
          }
          if (reason !== 'scheduled') this.staySummaries.clear();
          this.tasks.set(tasks);
          this.unconfirmedTasks.set(new Set());
          if (revealConflict) {
            this.feedback.report(
              '.task-conflict-notice',
              () =>
                this.resolutionConflict()?.task.id === conflict.task.id &&
                this.document.activeElement === this.document.body,
            );
          }
          this.loaded.set(true);
          this.loadError.set(false);
          this.scheduleRefresh();
        },
        error: () => {
          this.loadError.set(true);
          this.scheduleRefresh();
        },
      });
  }

  private scheduleRefresh(): void {
    this.loading.set(false);
    if (this.document.visibilityState === 'visible') {
      this.refreshTimer = setTimeout(() => this.loadTasks('scheduled'), REFRESH_INTERVAL_MS);
    }
  }

  openCreate(): void {
    this.dialog
      .open<CreateOperationsTaskDialog, void, OperationsTask>(CreateOperationsTaskDialog, {
        panelClass: 'cw-full-dialog',
        width: '32rem',
        maxWidth: 'calc(100vw - 2rem)',
        autoFocus: 'textarea[name="description"]',
      })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((task) => {
        if (!task) return;
        if (this.tab() !== 'ALL' && this.tab() !== task.bucket) {
          this.selectTab(task.bucket);
        }
        this.loadTasks();
      });
  }

  toggleResolution(task: OperationsTask, trigger?: EventTarget | null): void {
    if (this.changingId() || this.unconfirmedTasks().has(task.id)) return;
    if (trigger instanceof HTMLElement && this.document.activeElement !== trigger) {
      trigger.focus({ preventScroll: true });
    }
    const originTab = this.tab();
    const visible = this.groups().flatMap((group) => group.tasks);
    const index = visible.findIndex((item) => item.id === task.id);
    const neighborId = (visible[index + 1] ?? visible[index - 1])?.id;
    this.changingId.set(task.id);
    this.resolutionConflict.set(null);
    this.resolutionFailedId.set(null);
    this.api
      .changeResolution(task, task.bucket !== 'RESOLVED')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          if (trigger === this.document.activeElement) {
            this.restoreNeighborFocus(task.id);
          }
          this.tasks.update((tasks) =>
            tasks.map((item) => (item.id === updated.id ? updated : item)),
          );
          this.changingId.set(null);
          this.loadTasks();
        },
        error: (error: HttpErrorResponse) => {
          this.changingId.set(null);
          const stale = error.status === 409;
          if (stale) {
            if (this.tab() === originTab) this.resolutionConflict.set({ task, neighborId });
            this.unconfirmedTasks.update((ids) => new Set([...ids, task.id]));
            this.loadTasks();
          } else {
            this.resolutionFailedId.set(task.id);
          }
        },
      });
  }

  selectTab(tab: TaskTab): void {
    if (tab !== this.tab()) this.resolutionConflict.set(null);
    this.tab.set(tab);
  }

  dismissConflict(trigger: EventTarget | null): void {
    const conflict = this.resolutionConflict();
    if (trigger === this.document.activeElement) {
      const neighbor = this.resolutionActions().find(
        (action) => action.nativeElement.dataset['taskId'] === conflict?.neighborId,
      );
      const activeTab = this.taskTabs().find(
        (tab) => tab.nativeElement.dataset['practice'] === 'task-tab-' + this.tab(),
      );
      const target = (neighbor ?? activeTab)?.nativeElement;
      target?.focus({ preventScroll: true });
      target?.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    }
    this.resolutionConflict.set(null);
  }

  private restoreNeighborFocus(taskId: string): void {
    const visible = this.groups().flatMap((group) => group.tasks);
    const index = visible.findIndex((item) => item.id === taskId);
    const neighborId = (visible[index + 1] ?? visible[index - 1])?.id;
    afterNextRender(
      () => {
        if (this.document.activeElement !== this.document.body) return;
        const nextAction = this.resolutionActions().find(
          (action) => action.nativeElement.dataset['taskId'] === neighborId,
        );
        const activeTab = this.taskTabs().find(
          (tab) => tab.nativeElement.dataset['practice'] === 'task-tab-' + this.tab(),
        );
        (nextAction ?? activeTab)?.nativeElement.focus();
      },
      { injector: this.injector },
    );
  }

  staySummary(id: string): Observable<StaySummaryResult> {
    const cached = this.staySummaries.get(id);
    if (cached) return cached;
    const summary = this.api.staySummary(id).pipe(
      map((stay) => ({ stay })),
      catchError(() => of({ stay: null })),
      shareReplay({ bufferSize: 1, refCount: true }),
    );
    this.staySummaries.set(id, summary);
    return summary;
  }

  retryStaySummary(id: string, trigger: EventTarget | null, row: HTMLElement): void {
    this.staySummaries.delete(id);
    if (trigger === this.document.activeElement) {
      row.querySelector<HTMLButtonElement>('.task-open-link')?.focus();
    }
  }

  staySummaryName(stay: OperationsTaskStaySummary): string {
    return [
      this.copy().linkTypes.STAY,
      ...stay.cats.map(({ name }) => name),
      stay.owner.fullName,
    ].join(' · ');
  }

  staySummaryDates(stay: OperationsTaskStaySummary): string {
    const locale = this.i18n.dateLocale();
    const dates = [stay.startAt, stay.endAt].map((date) =>
      this.businessTime.formatLocalDateTime(date, locale, 'short'),
    );
    return dates.join(' – ');
  }

  linkFor(task: OperationsTask): TaskLink | null {
    if (task.catId) return { entityType: 'cat', entityId: task.catId };
    if (task.ownerId) return { entityType: 'owner', entityId: task.ownerId };
    if (task.stayId) return { entityType: 'stay', entityId: task.stayId };
    return null;
  }

  openLink(link: TaskLink): void {
    this.details
      .open(link)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.loadTasks());
  }

  displayDueDate(value: string): string {
    return formatLocalDate(value, this.i18n.dateLocale());
  }

  attribution(task: OperationsTask): string {
    const copy = this.copy();
    const event = task.lastTransition ?? task.created;
    const at = this.businessTime.formatInstant(event.at, this.i18n.dateLocale());
    if (!task.lastTransition) return copy.createdBy(event.username, at);
    const label = task.bucket === 'RESOLVED' ? copy.resolvedBy : copy.reopenedBy;
    return label(event.username, at);
  }
}
