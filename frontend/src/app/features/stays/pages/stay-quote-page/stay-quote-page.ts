import { TemporalPicker } from '../../../../shared/temporal-picker/temporal-picker';
import { SectionHelp } from '../../../../shared/guidance/section-help';
import { HelpTarget } from '../../../../shared/guidance/guidance';
import { Component, computed, inject, signal, viewChild } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatSuffix, MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { ActivatedRoute, Router } from '@angular/router';

import { CREATION_FLOW_QUERY_PARAM } from '../../../../core/creation-flow/creation-flow.models';
import { CreationFlowService } from '../../../../core/creation-flow/creation-flow.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { BusinessTimeService } from '../../../../core/time/business-time.service';
import { FormFeedback } from '../../../../shared/forms/form-field-error';
import { StayQuotePricing } from '../../components/stay-quote-pricing/stay-quote-pricing';
import { STAY_QUOTE_TRANSLATIONS } from '../../components/stay-quote-pricing/stay-quote.translations';
import { StayQuoteBasis } from '../../models/stay-quote.model';

import { ContextHelp } from '../../../../shared/guidance/context-help';

@Component({
  selector: 'app-stay-quote-page',
  imports: [
    TemporalPicker,
    MatSuffix,
    ContextHelp,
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
  private readonly pricing = viewChild(StayQuotePricing);
  private readonly feedback = new FormFeedback();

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
  readonly arrivalTransfer = signal(Boolean(this.returningRequest?.arrivalTransferRequired));
  readonly departureTransfer = signal(Boolean(this.returningRequest?.departureTransferRequired));
  readonly transferWaived = signal(Boolean(this.returningRequest?.transferWaived));
  readonly hasTransfer = computed(() => this.arrivalTransfer() || this.departureTransfer());
  readonly navigating = signal(false);

  readonly startAt = computed(() => this.startDate() + 'T' + this.startTime());
  readonly endAt = computed(() => this.endDate() + 'T' + this.endTime());
  readonly datesValid = computed(
    () => Date.parse(this.startAt() + 'Z') < Date.parse(this.endAt() + 'Z'),
  );
  readonly catCountValid = computed(() => {
    const count = Number(this.catCount());
    return Number.isInteger(count) && count >= 1 && count <= 2_147_483_647;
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
    if (!this.catCountValid()) return { field: 'quote-cat-count', message: labels.catsInvalid };
    return null;
  });

  readonly basis = computed<StayQuoteBasis | null>(() =>
    this.datesValid() && this.catCountValid()
      ? {
          startAt: this.startAt(),
          endAt: this.endAt(),
          catCount: Number(this.catCount()),
          arrivalTransferRequired: this.arrivalTransfer(),
          departureTransferRequired: this.departureTransfer(),
          transferWaived: this.hasTransfer() && this.transferWaived(),
        }
      : null,
  );

  goBack(): void {
    void this.router.navigateByUrl(this.returnUrl);
  }

  scheduleValidation(field: string): string | null {
    const issue = this.scheduleIssue();
    return this.feedback.attempted() && issue?.field === field ? issue.message : null;
  }

  toBooking(): void {
    if (this.navigating()) return;
    const issue = this.scheduleIssue();
    this.feedback.report(issue ? `#${issue.field}` : null);
    if (issue) return;
    const draft = this.pricing()?.validate();
    if (!draft || draft.preview.total === null) return;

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
      transferAssistanceActive: this.hasTransfer(),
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
