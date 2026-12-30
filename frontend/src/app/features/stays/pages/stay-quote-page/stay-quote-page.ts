import { TemporalPicker } from '../../../../shared/temporal-picker/temporal-picker';
import { SectionHelp } from '../../../../shared/guidance/section-help';
import { HelpTarget } from '../../../../shared/guidance/guidance';
import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { ActivatedRoute, Router } from '@angular/router';

import { CREATION_FLOW_QUERY_PARAM } from '../../../../core/creation-flow/creation-flow.models';
import { CreationFlowService } from '../../../../core/creation-flow/creation-flow.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { PracticeAccess } from '../../../../core/practice/practice-access';
import { BusinessTimeService } from '../../../../core/time/business-time.service';
import { formatLocalDate } from '../../../../shared/date/local-date-format';
import { foregroundReturns } from '../../../../shared/foreground-returns';
import { FormFeedback } from '../../../../shared/forms/form-field-error';
import { QuoteAction } from '../../components/stay-quote-pricing/quote-action';
import { StayQuotePricing } from '../../components/stay-quote-pricing/stay-quote-pricing';
import { STAY_QUOTE_TRANSLATIONS } from '../../components/stay-quote-pricing/stay-quote.translations';
import { StayQuoteBasis, StayQuoteDraft } from '../../models/stay-quote.model';
import { formatPesos } from '../../utils/stay-money.util';

type QuoteDestination = 'copy' | 'book';
type QuoteClipboardResult = { quote: StayQuoteDraft } & (
  | { message: 'quoteCopied' }
  | { message: 'quoteCopyFailed'; text: string; expanded: boolean }
);

@Component({
  selector: 'app-stay-quote-page',
  imports: [
    TemporalPicker,
    SectionHelp,
    HelpTarget,
    MatButton,
    MatCheckbox,
    MatFormField,
    MatHint,
    MatInput,
    MatLabel,
    StayQuotePricing,
  ],
  templateUrl: './stay-quote-page.html',
  styleUrl: './stay-quote-page.scss',
})
export class StayQuotePage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly creationFlow = inject(CreationFlowService);
  private readonly businessTime = inject(BusinessTimeService);
  private readonly i18n = inject(I18nService);
  private readonly injector = inject(Injector);
  private readonly pricing = viewChild(StayQuotePricing);
  private readonly copyNote = viewChild<ElementRef<HTMLElement>>('copyNote');
  private readonly bookingNote = viewChild<ElementRef<HTMLElement>>('bookingNote');
  private readonly manualCopyField = viewChild<ElementRef<HTMLTextAreaElement>>('manualCopyField');
  private readonly feedback = new FormFeedback();
  private readonly clipboardResult = signal<QuoteClipboardResult | null>(null);
  protected readonly quoteAction = new QuoteAction(() => this.copyableQuote());
  protected readonly awaitingQuote = signal<QuoteDestination | null>(null);
  protected readonly copyingQuote = signal(false);

  private readonly params = this.route.snapshot.queryParamMap;
  readonly returningQuote = this.creationFlow.consumeStayQuote();
  private readonly returningRequest = this.returningQuote?.draft.request;
  private readonly initialStart =
    this.returningRequest?.startAt ?? this.dateTimeParam('startAt') ?? this.defaultStart();
  private readonly initialEnd =
    this.returningRequest?.endAt ??
    this.dateTimeParam('endAt') ??
    this.defaultEnd(this.initialStart);
  private readonly returnUrl = this.calendarReturnUrl();

  readonly copy = computed(() => STAY_QUOTE_TRANSLATIONS[this.i18n.language()]);
  readonly pricingCopy = computed(() => this.i18n.text().stays.pricing);
  readonly startDate = signal(this.initialStart.slice(0, 10));
  readonly startTime = signal(this.initialStart.slice(11));
  readonly endDate = signal(this.initialEnd.slice(0, 10));
  readonly endTime = signal(this.initialEnd.slice(11));
  readonly catCount = signal(String(this.returningRequest?.catCount ?? 1));
  private readonly confirmedCatCount = signal<number | null>(this.returningRequest?.catCount ?? 1);
  private readonly catCountRejected = signal(false);
  readonly arrivalTransfer = signal(Boolean(this.returningRequest?.arrivalTransferRequired));
  readonly departureTransfer = signal(Boolean(this.returningRequest?.departureTransferRequired));
  readonly hasTransfer = computed(() => this.arrivalTransfer() || this.departureTransfer());
  readonly transferWaived = signal(
    this.hasTransfer() && Boolean(this.returningRequest?.transferWaived),
  );
  readonly navigating = signal(false);

  readonly startAt = computed(() => this.startDate() + 'T' + this.startTime());
  readonly endAt = computed(() => this.endDate() + 'T' + this.endTime());
  readonly datesValid = computed(
    () => Date.parse(this.startAt() + 'Z') < Date.parse(this.endAt() + 'Z'),
  );
  private readonly parsedCatCount = computed(() => {
    const text = this.catCount();
    if (this.catCountRejected() || !this.canEditCatCount(text)) return null;
    const count = Number(text);
    return count > 0 ? count : null;
  });
  private readonly catCountEditIssue = computed(() => {
    const text = this.catCount();
    const labels = this.copy();
    if (this.catCountRejected()) return text ? labels.catsRejected : labels.catsRejectedEmpty;
    return this.canEditCatCount(text) ? null : labels.catsInvalid;
  });
  private readonly scheduleIssue = computed(() => {
    const labels = this.copy();
    if (!this.startDate() || !this.startTime()) {
      return {
        field: this.startDate() ? 'quote-start-time' : 'quote-start-date',
        message: labels.startInvalid,
      };
    }
    if (!this.endDate() || !this.endTime()) {
      return {
        field: this.endDate() ? 'quote-end-time' : 'quote-end-date',
        message: labels.endInvalid,
      };
    }
    if (!this.datesValid()) return { field: 'quote-end-date', message: labels.datesInvalid };
    if (this.parsedCatCount() === null) {
      return {
        field: 'quote-cat-count',
        message: this.catCountEditIssue() ?? labels.catsInvalid,
      };
    }
    return null;
  });

  readonly catCountError = computed(
    () => this.catCountEditIssue() ?? this.scheduleValidation('quote-cat-count'),
  );

  readonly basis = computed<StayQuoteBasis | null>(() => {
    const catCount = this.parsedCatCount();
    if (!this.datesValid() || catCount === null || catCount !== this.confirmedCatCount())
      return null;
    return {
      startAt: this.startAt(),
      endAt: this.endAt(),
      catCount,
      arrivalTransferRequired: this.arrivalTransfer(),
      departureTransferRequired: this.departureTransfer(),
      transferWaived: this.hasTransfer() && this.transferWaived(),
    };
  });

  protected readonly copyableQuote = computed(() => {
    const basis = this.basis();
    const pricing = this.pricing();
    // The form can change before Angular passes the new basis to the pricing component.
    const quote = basis && pricing?.basis() === basis ? pricing.draft() : null;
    return quote?.preview.total != null ? quote : null;
  });
  protected readonly quoteEditPending = computed(
    () =>
      (this.parsedCatCount() !== null && this.confirmedCatCount() === null) ||
      this.pricing()?.priceEditing(),
  );
  private readonly currentClipboardResult = computed(() => {
    const result = this.clipboardResult();
    return result?.quote === this.copyableQuote() ? result : null;
  });
  protected readonly copyFeedback = computed(() => {
    if (this.copyingQuote()) return 'quoteCopyPending';
    if (this.pricing()?.calculating()) return 'loading';
    if (this.awaitingQuote() === 'copy' && this.copyableQuote()) return 'quoteReadyToCopy';
    return this.currentClipboardResult()?.message ?? null;
  });
  protected readonly manualCopyText = computed(() => {
    const result = this.currentClipboardResult();
    return result?.message === 'quoteCopyFailed' && result.expanded ? result.text : null;
  });
  protected readonly bookingFeedback = computed(() => {
    if (this.awaitingQuote() !== 'book') return null;
    if (this.pricing()?.calculating()) return 'loading';
    return this.copyableQuote() ? 'quoteReadyToBook' : null;
  });

  constructor() {
    const practice = inject(PracticeAccess, { optional: true });
    foregroundReturns(inject(DOCUMENT))
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        const pricing = this.pricing();
        // A settled quote can already have been shared. Replace only a pending calculation.
        if (
          pricing?.loading() &&
          !this.navigating() &&
          (!practice || (practice.current === 'ordinary' && !practice.returning()))
        ) {
          pricing.refresh();
        }
      });
  }

  protected startQuoteAction(
    event: PointerEvent | KeyboardEvent,
    destination: QuoteDestination,
  ): void {
    if (this.quoteAction.start(event)) this.markQuoteUpdate(destination);
  }

  protected async copyQuote(event: MouseEvent): Promise<void> {
    if (this.navigating() || this.copyingQuote()) return;
    const quote = this.prepareQuote('copy', event);
    const total = quote?.preview.total;
    const button = event.currentTarget as HTMLButtonElement;
    const focused = button.ownerDocument.activeElement;
    if (!quote || total == null) {
      if (this.awaitingQuote() === 'copy') this.revealQuoteFeedback('copy', button, focused);
      return;
    }

    const { request } = quote;
    const labels = this.copy();
    const dateLocale = this.i18n.dateLocale();
    const locale = this.i18n.formattingLocale();
    const text = [
      `${labels.startDate}: ${formatLocalDate(request.startAt.slice(0, 10), dateLocale)}`,
      `${labels.endDate}: ${formatLocalDate(request.endAt.slice(0, 10), dateLocale)}`,
      `${labels.catCount}: ${new Intl.NumberFormat(locale).format(request.catCount)}`,
      `${labels.total}: ${formatPesos(total, locale)}`,
    ].join('\n');

    this.awaitingQuote.set(null);
    this.copyingQuote.set(true);
    this.clipboardResult.set(null);
    let result: QuoteClipboardResult;
    try {
      await navigator.clipboard.writeText(text);
      result = { quote, message: 'quoteCopied' };
    } catch {
      result = { quote, message: 'quoteCopyFailed', text, expanded: false };
    }

    this.copyingQuote.set(false);
    if (quote === this.copyableQuote()) {
      this.clipboardResult.set(result);
      this.revealQuoteFeedback('copy', button, focused);
    }
  }

  private revealQuoteFeedback(
    destination: QuoteDestination,
    button: HTMLButtonElement,
    focused: Element | null,
  ): void {
    const rememberScroll =
      this.awaitingQuote() === destination && !this.scheduleIssue()
        ? this.pricing()?.revealFailureAfterRecalculation(button)
        : undefined;
    afterNextRender(
      () => {
        const copying = destination === 'copy';
        const message = copying ? this.copyFeedback() : this.bookingFeedback();
        if (!message || this.scheduleIssue()) return;

        const document = button.ownerDocument;
        const window = document.defaultView;
        if (!window || document.activeElement !== focused) return;

        const viewport = window.visualViewport;
        const top = viewport?.offsetTop ?? 0;
        const bottom = top + (viewport?.height ?? window.innerHeight);
        const bounds = button.getBoundingClientRect();
        if (bounds.bottom <= top || bounds.top >= bottom) return;

        const note = copying ? this.copyNote() : this.bookingNote();
        note?.nativeElement.scrollIntoView?.({
          block: 'nearest',
          inline: 'nearest',
          behavior: 'instant',
        });
        if (message === 'loading') {
          if (rememberScroll) rememberScroll();
          else this.pricing()?.revealFailureAfterRecalculation(button);
        }
      },
      { injector: this.injector },
    );
  }

  protected revealManualCopy(): void {
    const result = this.currentClipboardResult();
    if (result?.message !== 'quoteCopyFailed') return;

    this.clipboardResult.set({ ...result, expanded: true });
    afterNextRender(
      () => {
        const field = this.manualCopyField()?.nativeElement;
        if (!field) return;
        field.focus({ preventScroll: true });
        field
          .closest('mat-form-field')
          ?.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
      },
      { injector: this.injector },
    );
  }

  changeTransfer(leg: 'arrival' | 'departure', required: boolean): void {
    const option = leg === 'arrival' ? this.arrivalTransfer : this.departureTransfer;
    option.set(required);
    if (!this.hasTransfer()) this.transferWaived.set(false);
  }

  beforeCatCountInput(field: HTMLInputElement, event: InputEvent): void {
    if (
      event.cancelable &&
      !event.isComposing &&
      event.inputType.startsWith('insert') &&
      event.data !== null
    ) {
      this.checkCatCountInsertion(field, event.data, event);
    }
  }

  pasteCatCount(field: HTMLInputElement, event: ClipboardEvent): void {
    if (event.clipboardData) {
      this.checkCatCountInsertion(field, event.clipboardData.getData('text/plain'), event);
    }
  }

  focusCatCount(): void {
    if (!this.catCount()) this.catCountRejected.set(false);
  }

  updateCatCount(value: string, event: Event): void {
    // A partial edit can equal the last confirmed count, e.g. the first digit of 12.
    this.confirmedCatCount.set(null);
    if (!value || (event instanceof InputEvent && event.inputType.startsWith('delete'))) {
      this.catCountRejected.set(false);
    }
    this.catCount.set(value);
  }

  confirmCatCount(): void {
    const count = this.parsedCatCount();
    if (count !== null) this.confirmedCatCount.set(count);
  }

  private canEditCatCount(value: string): boolean {
    return !/[^0-9]/.test(value) && Number(value) <= 2_147_483_647;
  }

  private checkCatCountInsertion(field: HTMLInputElement, text: string, event: Event): void {
    const start = field.selectionStart ?? field.value.length;
    const end = field.selectionEnd ?? start;
    const proposed = field.value.slice(0, start) + text + field.value.slice(end);
    if (!this.canEditCatCount(proposed) || (this.catCountRejected() && start === end)) {
      // Keep later digits from completing a value after part of the edit was rejected.
      event.preventDefault();
      // A rejected sign must not leave the old selection ready to accept the rest of "-2".
      if (event.type === 'beforeinput' && start !== end) field.setSelectionRange(end, end);
      this.catCountRejected.set(true);
    } else if (start !== end) {
      this.catCountRejected.set(false);
    }
  }

  goBack(): void {
    void this.router.navigateByUrl(this.returnUrl);
  }

  scheduleValidation(field: string): string | null {
    const issue = this.scheduleIssue();
    return this.feedback.attempted() && issue?.field === field ? issue.message : null;
  }

  toBooking(event?: MouseEvent): void {
    if (this.navigating()) return;
    const draft = this.prepareQuote('book', event);
    if (!draft) {
      const button = event?.currentTarget as HTMLButtonElement | undefined;
      if (button && this.awaitingQuote() === 'book') {
        this.revealQuoteFeedback('book', button, button.ownerDocument.activeElement);
      }
      return;
    }
    this.awaitingQuote.set(null);

    const { request, preview } = draft;
    const reason = this.pricing()?.reasonChoice();
    const reasons = {
      discount: 'DISCOUNT',
      special: 'SPECIAL_PRICE',
      rounding: 'ROUNDING',
      other: 'OTHER',
    } as const;
    const flowId = this.creationFlow.startStayFromQuote(
      draft,
      this.pricing()?.showBreakdown() ?? false,
    );
    const stayDraft = {
      ownerId: '',
      catIds: [],
      startAt: request.startAt,
      endAt: request.endAt,
      notes: '',
      agreedAmount: preview.total ?? '',
      pricingReason: preview.adjustmentReason ?? '',
      pricingReasonCode: reason && preview.adjustmentReason ? reasons[reason] : undefined,
      arrivalTransferRequired: request.arrivalTransferRequired,
      departureTransferRequired: request.departureTransferRequired,
      transferWaived: request.transferWaived,
      quote: draft,
      returnUrl: this.returnUrl,
    };
    this.creationFlow.captureStay(flowId, stayDraft);
    this.creationFlow.expectHop(flowId, '/stays/quote', '/stays/new');
    this.navigating.set(true);
    void this.router
      .navigate(['/stays/new'], { queryParams: { [CREATION_FLOW_QUERY_PARAM]: flowId } })
      .finally(() => this.navigating.set(false));
  }

  private markQuoteUpdate(destination: QuoteDestination): boolean {
    const pending = this.quoteEditPending() || this.pricing()?.calculating();
    if (pending) this.awaitingQuote.set(destination);
    return !!pending;
  }

  private prepareQuote(destination: QuoteDestination, event?: MouseEvent): StayQuoteDraft | null {
    const updating = this.markQuoteUpdate(destination);
    const issue = this.scheduleIssue();
    this.feedback.report(issue ? `#${issue.field}` : null);
    if (issue) return null;

    this.confirmCatCount();
    const pricing = this.pricing();
    if (!pricing || pricing.basis() !== this.basis()) return null;

    pricing.validate({ focusPending: destination === 'book' && !pricing.latestPreview() });
    return this.quoteAction.changed(event) || updating ? null : this.copyableQuote();
  }

  private dateTimeParam(name: string): string | null {
    const value = this.params.get(name);
    if (!value) return null;
    const match = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2})(?::\d{2})?)?$/.exec(value);
    if (!match) return null;

    const dateTime = match[1] + 'T' + (match[2] ?? '10:00');
    const date = new Date(dateTime + 'Z');
    return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 16) !== dateTime
      ? null
      : dateTime;
  }

  private defaultStart(): string {
    return this.businessTime.currentLocalDateTime().slice(0, 10) + 'T10:00';
  }

  private defaultEnd(startAt: string): string {
    const end = new Date(startAt + 'Z');
    end.setUTCDate(end.getUTCDate() + 7);
    return end.toISOString().slice(0, 16);
  }

  private calendarReturnUrl(): string {
    const returnUrl = this.params.get('returnUrl');
    return returnUrl && (returnUrl === '/calendar' || returnUrl.startsWith('/calendar?'))
      ? returnUrl
      : '/calendar';
  }
}
