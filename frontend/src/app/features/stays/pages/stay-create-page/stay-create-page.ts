import { TemporalPicker } from '../../../../shared/temporal-picker/temporal-picker';
import type { IncompleteTemporalDraft } from '../../../../shared/temporal-picker/temporal-segments';
import { FormFeedback } from '../../../../shared/forms/form-field-error';
import { StayGuide } from '../../../../core/creation-flow/stay-guide';
import { StayTip } from '../../../../shared/guidance/stay-tip';
import { Guidance, HelpTarget } from '../../../../shared/guidance/guidance';
import { SectionHelp } from '../../../../shared/guidance/section-help';
import { StaySavedDialog } from './stay-saved-dialog';
import {
  stayBookingConflictCatName,
  stayFormError,
  stayWriteOutcomeUnknown,
} from '../../utils/stay-form-error';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  afterRenderEffect,
  AfterViewInit,
  DestroyRef,
  Component,
  ElementRef,
  Injector,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { ErrorStateMatcher } from '@angular/material/core';
import { MatCheckbox } from '@angular/material/checkbox';
import { Choice } from '../../../../shared/forms/choice.directive';
import { MatDialog } from '@angular/material/dialog';
import { MatError, MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthSessionService } from '../../../../core/auth/auth-session.service';
import { RuntimeConfigService } from '../../../../core/config/runtime-config.service';
import {
  CREATION_FLOW_QUERY_PARAM,
  CreationFlowId,
  STAY_SECTIONS,
  StaySection,
  StayCreationDraft,
} from '../../../../core/creation-flow/creation-flow.models';
import { CreationFlowService } from '../../../../core/creation-flow/creation-flow.service';
import { BusinessTimeService } from '../../../../core/time/business-time.service';
import { DeceasedMarker } from '../../../../shared/deceased-marker/deceased-marker';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { createLanguageResetError } from '../../../../core/i18n/language-reset-error';
import { PracticeReturn } from '../../../../core/practice/practice-return';
import { OwnerLookupAdapter } from '../../../../shared/entity-lookup/domain-lookup.adapters';
import type { EntityLookupAdapter } from '../../../../shared/entity-lookup/entity-lookup.models';
import { RemoteEntitySelector } from '../../../../shared/entity-lookup/remote-entity-selector';
import type { PracticeCard } from '../../../../shared/practice/practice-stage';
import { UiStateComponent } from '../../../../shared/ui-state/ui-state';
import type { CalendarTask } from '../../../calendar/practice/calendar-practice-progress';
import { matchesPracticeName } from '../../../calendar/practice/calendar-practice-scenario';
import { OwnerLookup } from '../../../owners/models/owner.model';
import {
  FirstPriceFields,
  FirstPriceEditor,
} from '../../components/first-price-fields/first-price-fields';
import { QuoteAction } from '../../components/stay-quote-pricing/quote-action';
import { StayQuotePricing } from '../../components/stay-quote-pricing/stay-quote-pricing';
import { STAY_BOOKING_TRANSLATIONS } from '../../models/stay-booking.translations';
import type { StayQuoteBasis, StayQuoteDraft } from '../../models/stay-quote.model';
import {
  VaccineConflictDialog,
  VaccineConflictDialogData,
} from '../../components/vaccine-conflict-dialog/vaccine-conflict-dialog';
import {
  CreateStayRequest,
  isStalePricingConfirmationError,
  isVaccineConflictError,
  type Stay,
  VaccineConflictResponse,
} from '../../models/stay.model';
import { StayApiService } from '../../services/stay-api.service';
import { foregroundReturns } from '../../../../shared/foreground-returns';
import { stayCreationReturnUrl } from '../../utils/stay-return-url';
import { BACKEND_STAY_STATUS } from '../../utils/stay-status.util';
import { formatPesos, isValidWholeMoney } from '../../utils/stay-money.util';
import {
  matchesPracticeDateTime,
  STAY_RETURN_PRACTICE_TEXT,
  type StayReturnPractice,
} from './stay-return-practice';

type ReturnTask = Extract<
  CalendarTask,
  'find-returning-family' | 'try-overlapping-dates' | 'correct-dates'
>;

import { ContextHelp } from '../../../../shared/guidance/context-help';

@Component({
  selector: 'app-stay-create-page',
  host: {
    '(document:pointerdown)': 'priceSubmitReveal.set(null)',
    '(document:keydown)': 'priceSubmitReveal.set(null)',
    '(input)': 'priceSubmitReveal.set(null)',
  },
  imports: [
    TemporalPicker,
    ContextHelp,
    HelpTarget,
    SectionHelp,
    StayTip,
    DeceasedMarker,
    FormsModule,
    MatButton,
    RouterLink,
    MatCheckbox,
    Choice,
    MatFormField,
    MatError,
    MatInput,
    MatLabel,
    FirstPriceFields,
    RemoteEntitySelector,
    StayQuotePricing,
    UiStateComponent,
  ],
  templateUrl: './stay-create-page.html',
  styleUrl: './stay-create-page.scss',
})
export class StayCreatePage implements OnInit, AfterViewInit {
  private readonly injector = inject(Injector);
  private readonly pricingStart = viewChild('pricingStart', { read: ElementRef<HTMLElement> });
  private readonly destroyRef = inject(DestroyRef);
  private readonly stayApiService = inject(StayApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly i18nService = inject(I18nService);
  private readonly businessTime = inject(BusinessTimeService);
  private readonly authSessionService = inject(AuthSessionService);
  private readonly creationFlow = inject(CreationFlowService);
  private readonly dialog = inject(MatDialog);
  private readonly quotePricing = viewChild(StayQuotePricing);
  protected readonly quoteAction = new QuoteAction(() => this.quoteDraft());
  protected readonly priceSubmitReveal = signal<{
    button: HTMLButtonElement;
    focused: Element | null;
    scrollTop: number;
    bottom: number;
  } | null>(null);
  private readonly feedback = new FormFeedback();
  private readonly priceFields = viewChild(FirstPriceFields);
  private readonly depositDatePicker = viewChild<TemporalPicker>('depositDatePicker');
  private readonly ownerSelector = viewChild.required(RemoteEntitySelector<OwnerLookup>);
  private readonly practiceOwner = viewChild<unknown, ElementRef<HTMLElement>>('practiceOwner', {
    read: ElementRef,
  });
  private readonly practiceCats = viewChild<ElementRef<HTMLElement>>('practiceCats');
  private readonly practiceDates = viewChild<ElementRef<HTMLElement>>('practiceDates');
  private readonly practiceSaveTop = viewChild('practiceSaveTop', { read: ElementRef });
  private readonly practiceSaveBottom = viewChild('practiceSaveBottom', { read: ElementRef });

  readonly practice = input<StayReturnPractice | null>(null);
  readonly instruction = output<PracticeCard>();
  readonly pending = output<CalendarTask>();
  readonly practiceSaved = output<Stay>();

  readonly guide = inject(StayGuide);
  readonly help = inject(Guidance);
  readonly text = this.i18nService.text;
  readonly ownerLookupAdapter = inject(OwnerLookupAdapter);
  readonly selectedOwner = signal<OwnerLookup | null>(null);

  readonly selectedOwnerId = computed(() => this.selectedOwner()?.id ?? '');
  readonly selectedCatIds = signal<string[]>([]);
  readonly startAt = signal(this.prefillDate('startAt') ?? this.getDefaultDateTimeLocalValue(0));
  readonly endAt = signal(
    this.prefillDate('endAt') ?? this.getDefaultDateTimeLocalValue(7, this.startAt()),
  );
  readonly notes = signal('');
  readonly price = new FirstPriceEditor();
  readonly pricingRequested = signal(false);
  readonly sourceQuote = signal<StayQuoteDraft | null>(null);
  readonly quotedCatCount = signal<number | null>(null);
  readonly seedQuote = signal<StayQuoteDraft | undefined>(undefined);
  readonly seedInputs = signal<StayCreationDraft['pricingInputs']>(undefined);
  readonly stalePricing = signal(false);
  protected readonly quoteReferencePending = computed(
    () => this.quotePricing()?.referencePending() ?? false,
  );
  protected readonly quoteDraft = computed(() => this.quotePricing()?.draft() ?? null);
  protected readonly displayedPriceSuggestion = computed(() =>
    this.quoteReferencePending()
      ? (this.price.previous?.preview.subtotal ?? null)
      : (this.quoteDraft()?.preview.subtotal ?? null),
  );
  readonly depositAmount = signal('');
  readonly depositDate = signal(this.defaultDepositDate());
  protected readonly depositDateDraft = signal<IncompleteTemporalDraft | undefined>(undefined);
  private useCurrentDateForNextDeposit = true;
  readonly arrivalTransferRequired = signal(false);
  readonly departureTransferRequired = signal(false);
  readonly transferWaived = signal(false);
  readonly transferAssistanceActive = signal(false);
  readonly hasTransferLeg = computed(
    () => this.arrivalTransferRequired() || this.departureTransferRequired(),
  );
  private readonly transferLegsMissing = computed(
    () => this.transferAssistanceActive() && !this.hasTransferLeg(),
  );
  readonly bookingText = computed(
    () => STAY_BOOKING_TRANSLATIONS[this.i18nService.language() === 'en' ? 'en' : 'es'],
  );
  protected readonly priceSubmitStatus = computed(() => {
    const state = this.quotePricing()?.priceActionState();
    const copy = this.bookingText();
    if (state === 'update') return copy.updatePriceOnSubmit;
    if (state === 'calculating') return copy.updatingPrice;
    const amount = this.price.request()?.agreedAmount;
    return state === 'review' && amount !== undefined
      ? copy.updatedPrice(formatPesos(amount, this.i18nService.formattingLocale()))
      : null;
  });
  // Whole peso amounts can have up to 19 digits.
  protected readonly priceSubmitStatusSpace = computed(() =>
    this.bookingText().updatedPrice(
      formatPesos('9'.repeat(19), this.i18nService.formattingLocale()),
    ),
  );
  readonly expectedCatCount = computed(
    () => this.quotedCatCount() ?? this.sourceQuote()?.request.catCount ?? null,
  );
  readonly quoteCatMismatch = computed(() => {
    const expected = this.expectedCatCount();
    const selected = this.selectedCatIds().length;
    return expected !== null && selected > 0 && selected !== expected ? selected : null;
  });
  readonly quoteBasis = computed<StayQuoteBasis>(() => ({
    startAt: this.startAt(),
    endAt: this.endAt(),
    catCount: this.expectedCatCount() ?? this.selectedCatIds().length,
    ...this.transferInputs(),
  }));
  readonly dateIssue = computed(() => {
    const { datesRequired, endAfterStart } = this.text().stays.create.errors;
    if (!this.startAt() || !this.endAt())
      return { field: this.startAt() ? 'endAt' : 'startAt', message: datesRequired };
    return Date.parse(this.endAt() + 'Z') > Date.parse(this.startAt() + 'Z')
      ? null
      : { field: 'endAt', message: endAfterStart };
  });

  readonly pricingBasis = computed(() =>
    !this.dateIssue() && this.quoteBasis().catCount > 0 ? this.quoteBasis() : null,
  );

  readonly submitting = signal(false);
  readonly error = createLanguageResetError(this.i18nService.language);
  readonly unconfirmedStay = signal<{
    catId: string;
    dateFrom: string;
    dateTo: string;
    hasDeposit: boolean;
  } | null>(null);
  protected readonly allStayStatuses = Object.keys(BACKEND_STAY_STATUS).join(',');
  readonly demoMode = inject(RuntimeConfigService).demoMode;
  readonly attempted = signal<StaySection | null>(null);
  protected readonly transferErrorVisible = computed(
    () => this.attempted() === 'transfer' && this.transferLegsMissing(),
  );
  readonly catsIssue = computed(() => {
    const selected = this.selectedCatIds().length;
    if (!selected) return this.text().stays.create.errors.selectAtLeastOneCat;
    return this.quoteCatMismatch() ? this.bookingText().quoteCatMismatch(selected) : null;
  });

  updateQuoteCatCount(): void {
    const selected = this.quoteCatMismatch();
    if (!selected || this.submitting()) return;
    this.quotedCatCount.set(selected);
    this.clearVaccineOverrideRecovery();
    this.feedback.report('.cat-group');
  }
  readonly depositIssue = computed(() => {
    const amount = this.depositAmount().trim();
    if (!amount) return null;
    const copy = this.bookingText();
    if (!isValidWholeMoney(amount) || BigInt(amount) <= 0n)
      return { field: 'depositAmount', message: copy.invalidDeposit };
    if (!this.depositDate()) return { field: 'depositDate', message: copy.invalidDeposit };
    const decision = this.pricingRequested() && this.price.request();
    return decision && BigInt(amount) > BigInt(decision.agreedAmount)
      ? { field: 'depositAmount', message: copy.depositAbovePrice }
      : null;
  });
  readonly notesError = computed(() =>
    this.notes().length > 10000 ? this.text().stays.create.errors.notesTooLong : null,
  );
  readonly notesErrorStateMatcher: ErrorStateMatcher = {
    isErrorState: () => this.notesError() !== null,
  };

  readonly availableCats = computed(() => this.selectedOwner()?.currentCats ?? []);
  private readonly practiceTask = signal<ReturnTask | null>(null);
  private readonly practiceSaveFinished = signal(false);
  private readonly practiceBooking = computed(() => {
    const scenario = this.practice()?.run.scenario;
    const task = this.practiceTask();
    if (task === 'try-overlapping-dates') return scenario?.conflictingAttempt.booking;
    if (task === 'correct-dates') return scenario?.returnVisit.booking;
    return undefined;
  });
  protected readonly correction = computed(() =>
    this.practiceTask() === 'correct-dates' ? this.practiceBooking() : undefined,
  );
  private readonly practiceFamilyReady = computed(() => {
    const practice = this.practice();
    return (
      !!practice &&
      this.selectedOwnerId() === practice.ownerId &&
      this.availableCats().some(({ id }) => id === practice.catId)
    );
  });
  readonly practiceOwnerLocked = computed(() => !!this.practice() && this.practiceFamilyReady());
  readonly practiceCatsLocked = computed(
    () =>
      !!this.practice() &&
      (this.practiceTask() !== 'find-returning-family' || !this.practiceFamilyReady()),
  );
  readonly practiceDatesLocked = computed(
    () =>
      !!this.practice() &&
      (!this.practiceBooking() || !this.practiceFamilyReady() || this.practiceSaveFinished()),
  );
  readonly practiceReadyToSave = computed(() => {
    const practice = this.practice();
    const booking = this.practiceBooking();
    const catIds = this.selectedCatIds();
    return (
      !!practice &&
      !!booking &&
      !this.practiceDatesLocked() &&
      catIds.length === 1 &&
      catIds[0] === practice.catId &&
      matchesPracticeDateTime(this.startAt(), booking.startAt) &&
      matchesPracticeDateTime(this.endAt(), booking.endAt)
    );
  });
  readonly practiceOwnerLookupAdapter: EntityLookupAdapter<OwnerLookup> = {
    id: (owner) => this.ownerLookupAdapter.id(owner),
    present: (owner) => this.ownerLookupAdapter.present(owner),
    resolve: (id) => this.ownerLookupAdapter.resolve(id),
    search: (query, page) => {
      const family = this.practice()!.run.scenario.families.ana;
      const example = [family.cats[0].name, family.owner.fullName].find((name) =>
        matchesPracticeName(query, name),
      );
      return this.ownerLookupAdapter.search(example ?? query, page);
    },
  };
  private ownerResetGeneration = 0;
  private parked = false;
  private confirmingVaccines = false;
  private vaccineOverrideRecoveryBasis: string | null = null;
  private returnQuerySelectionApplicable = true;
  private pendingRestoredRelationships: Pick<StayCreationDraft, 'ownerId' | 'catIds'> | null = null;
  private returnUrl = stayCreationReturnUrl(
    this.router,
    this.route.snapshot.queryParamMap.get('returnUrl'),
  );

  constructor() {
    inject(PracticeReturn)
      .parkingChanges(this.route)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((parked) => {
        this.parked = parked;
        this.priceSubmitReveal.set(null);
        this.quotePricing()?.setPreviewSuspended(parked);
      });
    foregroundReturns(inject(DOCUMENT))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        if (!this.parked && !this.practice() && !this.submitting() && !this.confirmingVaccines) {
          this.priceSubmitReveal.set(null);
          this.quotePricing()?.refreshReference();
        }
      });
    afterRenderEffect({
      read: () => {
        const card = this.practiceInstruction();
        if (card) untracked(() => this.instruction.emit(card));
      },
    });
    afterRenderEffect(() => this.keepPriceSubmitStatusVisible());
  }

  ngOnInit(): void {
    const practice = this.practice();
    if (!practice) return;
    const { pending, scenario } = practice.run;
    this.startAt.set('');
    this.endAt.set('');
    if (
      pending === 'find-returning-family' ||
      pending === 'try-overlapping-dates' ||
      pending === 'correct-dates'
    ) {
      this.practiceTask.set(pending);
    }
    if (pending === 'correct-dates') {
      // Reconstruct the rejected interval, still requiring both edits before the next write.
      this.startAt.set(scenario.conflictingAttempt.booking.startAt);
      this.endAt.set(scenario.conflictingAttempt.booking.endAt);
    }
  }

  ngAfterViewInit(): void {
    const practice = this.practice();
    if (practice) {
      if (this.practiceBooking()) this.ownerSelector().resolveKnownId(practice.ownerId);
      return;
    }
    const queryParamMap = this.route.snapshot.queryParamMap;
    if (queryParamMap.has(CREATION_FLOW_QUERY_PARAM)) {
      const flowId = queryParamMap.get(CREATION_FLOW_QUERY_PARAM) ?? '';
      const draft = this.creationFlow.consumeStay(flowId);
      if (draft) this.restoreDraft(draft);
      return;
    }

    const queryOwnerId = this.route.snapshot.queryParamMap.get('ownerId');
    if (queryOwnerId) this.ownerSelector().resolveKnownId(queryOwnerId);
  }

  onOwnerLookupInput(): void {
    if (this.practice()) return;
    this.returnQuerySelectionApplicable = false;
    this.pendingRestoredRelationships = null;
  }

  onOwnerChange(owner: OwnerLookup | null): void {
    if (this.practice()) {
      this.selectPracticeOwner(owner);
      return;
    }
    if (owner === this.selectedOwner()) return;
    this.resetOwnerDependentState();
    this.selectedOwner.set(owner);
    if (!owner && this.guide.step() === 'cats') this.guide.step.set('owner');

    const pendingRelationships = this.pendingRestoredRelationships;
    if (owner && pendingRelationships?.ownerId === owner.id) {
      const validCatIds = new Set(owner.currentCats.map((cat) => cat.id));
      this.selectedCatIds.set(
        [...new Set(pendingRelationships.catIds)].filter((catId) => validCatIds.has(catId)),
      );
      this.pendingRestoredRelationships = null;
      return;
    }
    this.pendingRestoredRelationships = null;

    if (owner && this.returnQuerySelectionApplicable) {
      this.returnQuerySelectionApplicable = false;
      const queryOwnerId = this.route.snapshot.queryParamMap.get('ownerId');
      const queryCatId = this.route.snapshot.queryParamMap.get('catId');
      if (
        owner.id === queryOwnerId &&
        queryCatId &&
        owner.currentCats.some((cat) => cat.id === queryCatId)
      ) {
        this.selectedCatIds.set([queryCatId]);
      }
    }
  }

  private resetOwnerDependentState(): void {
    this.ownerResetGeneration++;
    this.clearVaccineOverrideRecovery();
    this.selectedCatIds.set([]);
  }

  onCatToggle(catId: string, checked: boolean): void {
    const practice = this.practice();
    if (practice && (this.practiceCatsLocked() || catId !== practice.catId)) return;
    this.clearVaccineOverrideRecovery();
    this.selectedCatIds.update((catIds) =>
      checked ? [...new Set([...catIds, catId])] : catIds.filter((current) => current !== catId),
    );
    if (practice && checked) this.advancePractice('try-overlapping-dates');
  }

  onStartAtChange(value: string): void {
    if (this.practiceDatesLocked() || (this.practice() && this.submitting())) return;
    if (this.practice()) this.error.set(null);
    this.clearVaccineOverrideRecovery();
    this.startAt.set(value);
  }

  onEndAtChange(value: string): void {
    if (this.practiceDatesLocked() || (this.practice() && this.submitting())) return;
    if (this.practice()) this.error.set(null);
    this.clearVaccineOverrideRecovery();
    this.endAt.set(value);
  }

  onTransferAssistanceChange(active: boolean): void {
    this.transferAssistanceActive.set(active);
    if (!active) {
      this.arrivalTransferRequired.set(false);
      this.departureTransferRequired.set(false);
      this.transferWaived.set(false);
      if (this.attempted() === 'transfer') this.attempted.set(null);
    }
    this.clearVaccineOverrideRecovery();
  }

  onTransferChange(kind: 'arrival' | 'departure' | 'waived', value: boolean): void {
    if (!this.transferAssistanceActive()) return;
    if (kind === 'arrival') this.arrivalTransferRequired.set(value);
    else if (kind === 'departure') this.departureTransferRequired.set(value);
    else if (this.hasTransferLeg()) this.transferWaived.set(value);
    if (!this.hasTransferLeg()) this.transferWaived.set(false);
    this.clearVaccineOverrideRecovery();
  }

  setPricingRequested(requested: boolean): void {
    if (!requested && this.sourceQuote()) return;
    this.pricingRequested.set(requested);
    afterNextRender(
      () => {
        const start = this.pricingStart()?.nativeElement;
        if (start && start.ownerDocument.activeElement === start.ownerDocument.body) {
          start.focus();
        }
      },
      { injector: this.injector },
    );
    this.clearVaccineOverrideRecovery();
    if (!requested) {
      this.seedInputs.set(undefined);
      this.seedQuote.set(undefined);
      this.price.restore({ agreedAmount: '' }, false);
      this.price.quote.set(null);
      this.stalePricing.set(false);
      if (this.attempted() === 'price') this.attempted.set(null);
    }
  }

  protected onDepositAmountChange(value: string): void {
    const hadAmount = Boolean(this.depositAmount().trim());
    const hasAmount = Boolean(value.trim());
    if (hasAmount && !hadAmount && this.useCurrentDateForNextDeposit) {
      this.depositDate.set(this.defaultDepositDate());
    } else if (!hasAmount && hadAmount) {
      const picker = this.depositDatePicker();
      if (picker) this.depositDateDraft.set(picker.captureIncompleteDraft());
    }
    if (hasAmount || hadAmount) this.useCurrentDateForNextDeposit = false;
    this.depositAmount.set(value);
  }

  protected onDepositAmountBlur(): void {
    if (this.depositAmount().trim()) return;
    this.depositAmount.set('');
    this.depositDate.set(this.defaultDepositDate());
    this.depositDateDraft.set(undefined);
    this.useCurrentDateForNextDeposit = true;
    if (this.attempted() === 'deposit') this.attempted.set(null);
  }

  private defaultDepositDate(): string {
    return this.businessTime.currentLocalDateTime().slice(0, 10);
  }

  isCatSelected(catId: string): boolean {
    return this.selectedCatIds().includes(catId);
  }

  moveGuide(direction: -1 | 1): void {
    const step = this.guide.step();
    if (!step) return;
    if (direction > 0 && (this.submitting() || !this.validateStep(step))) return;
    this.guide.move(direction);
    if (this.guide.step() === 'cats' && !this.selectedOwnerId()) this.guide.step.set('owner');
  }

  private validateStep(step: StaySection, focusPendingPrice = true): boolean {
    switch (step) {
      case 'owner':
        if (this.ownerSelector().markSubmitted(true) && this.selectedOwner()) return true;
        break;
      case 'cats':
        if (!this.catsIssue()) return true;
        this.feedback.report('.cat-group');
        break;
      case 'dates':
      case 'deposit': {
        const issue = step === 'dates' ? this.dateIssue() : this.depositIssue();
        if (!issue) return true;
        this.feedback.report(`[name="${issue.field}"]`);
        break;
      }
      case 'price': {
        if (!this.pricingRequested()) return true;
        // An earlier edit can remove the basis while the price step is active.
        if (!this.pricingBasis()) {
          for (const required of ['owner', 'cats', 'dates'] as const) {
            if (!this.validateStep(required)) return false;
          }
        }
        const quote = this.quotePricing();
        const fields = this.priceFields();
        if (quote && fields && this.price.validate(quote, fields, focusPendingPrice)) return true;
        break;
      }
      case 'save':
        if (!this.notesError()) return true;
        this.feedback.report('[name="notes"]');
        break;
      case 'transfer':
        if (!this.transferLegsMissing()) return true;
        this.feedback.report('.transfer-options input', () => this.transferErrorVisible());
        break;
    }
    this.attempted.set(step);
    if (this.guide.step()) this.guide.step.set(step);
    return false;
  }

  protected priceSubmitClick(event: MouseEvent): void {
    const pricing = this.quotePricing();
    if (this.quoteAction.changed(event) || pricing?.priceEditing() || pricing?.calculating()) {
      event.preventDefault();
      this.submit(event.currentTarget as HTMLButtonElement);
    }
  }

  submit(updateFrom?: HTMLButtonElement): void {
    this.priceSubmitReveal.set(null);
    if (this.submitting()) return;
    if (this.practice()) {
      if (!updateFrom) this.submitPractice();
      return;
    }
    this.error.set(null);
    const pricing = this.quotePricing();
    const updatingPrice = pricing?.priceEditing() || pricing?.calculating();
    const focusPendingPrice = !pricing?.priceActionState();
    const invalidStep = STAY_SECTIONS.find((step) => !this.validateStep(step, focusPendingPrice));
    if (updateFrom && (!invalidStep || invalidStep === 'price')) {
      this.revealPriceSubmitStatus(updateFrom);
    }
    if (invalidStep || updateFrom || updatingPrice) return;

    const quote = this.price.quote();
    const pricingDecision = this.price.request();
    const depositAmount = this.depositAmount().trim();
    const basis = this.currentSaveBasis();
    const overrideVaccineConflicts = this.vaccineOverrideRecoveryBasis === basis;
    const request: CreateStayRequest = {
      ownerId: this.selectedOwnerId(),
      catIds: this.selectedCatIds(),
      startAt: this.startAt(),
      endAt: this.endAt(),
      notes: this.notes().trim() || null,
      overrideVaccineConflicts,
      ...this.transferInputs(),
      ...(this.pricingRequested() && quote && pricingDecision
        ? { quote: quote.request, quoteVersion: quote.preview.version, pricingDecision }
        : {}),
      ...(depositAmount
        ? { deposit: { amount: depositAmount, paymentDate: this.depositDate(), note: null } }
        : {}),
    };

    this.saveStay(request, !overrideVaccineConflicts, basis, this.ownerResetGeneration);
  }

  private revealPriceSubmitStatus(button: HTMLButtonElement): void {
    const document = button.ownerDocument;
    const focused = document.activeElement;
    const rememberScroll = this.quotePricing()?.revealFailureAfterRecalculation(button);
    afterNextRender(
      () => {
        if (this.parked || !button.isConnected || document.activeElement !== focused) return;
        const status = this.priceSubmitStatusFor(button);
        if (!status) return;
        status.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
        rememberScroll?.();
        if (
          status.id === 'footer-price-submit-status' &&
          this.quotePricing()?.priceActionState() === 'calculating'
        ) {
          this.priceSubmitReveal.set({
            button,
            focused,
            scrollTop: document.scrollingElement?.scrollTop ?? 0,
            bottom: status.getBoundingClientRect().bottom,
          });
        }
      },
      { injector: this.injector },
    );
  }

  private keepPriceSubmitStatusVisible(): void {
    const reveal = this.priceSubmitReveal();
    if (!reveal) return;
    const state = this.quotePricing()?.priceActionState();
    if (state === 'calculating' || (state === 'review' && !this.priceSubmitStatus())) return;
    this.priceSubmitReveal.set(null);

    // At very narrow widths, restoring the breakdown can move the footer below the viewport.
    const { button, focused, scrollTop, bottom } = reveal;
    const document = button.ownerDocument;
    const status = this.priceSubmitStatusFor(button);
    if (
      state === 'review' &&
      status &&
      document.activeElement === focused &&
      (document.scrollingElement?.scrollTop ?? 0) === scrollTop &&
      status.getBoundingClientRect().bottom > bottom + 1
    ) {
      status.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    }
  }

  private priceSubmitStatusFor(button: HTMLButtonElement): HTMLElement | null {
    return button.parentElement?.querySelector('.price-submit-status') ?? null;
  }

  cancel(): void {
    if (this.practice() || this.submitting()) return;
    const flowId = this.route.snapshot.queryParamMap.get(CREATION_FLOW_QUERY_PARAM);
    this.guide.finish();
    if (this.creationFlow.returnToStayQuote(flowId)) return;
    this.clearRootFlow();
    this.returnToOrigin();
  }

  createRelated(kind: 'owner' | 'cat', event: Event): void {
    event.preventDefault();
    if (this.practice() || this.submitting()) return;

    const existingId = this.route.snapshot.queryParamMap.get(CREATION_FLOW_QUERY_PARAM);
    const flowId =
      this.creationFlow.has(existingId) && this.creationFlow.root(existingId) === 'stay'
        ? existingId
        : this.creationFlow.start('stay');
    this.creationFlow.captureStay(flowId, this.captureDraft());
    const destination = kind === 'owner' ? '/owners/new' : '/cats/new';
    this.creationFlow.expectHop(flowId, '/stays/new', destination);
    const queryParams: Record<string, string> = {
      returnTo: '/stays/new',
      [CREATION_FLOW_QUERY_PARAM]: flowId,
    };
    if (kind === 'cat') queryParams['ownerId'] = this.selectedOwnerId();
    this.router.navigate([destination], { queryParams });
  }

  private selectPracticeOwner(owner: OwnerLookup | null): void {
    const practice = this.practice();
    if (!practice || this.submitting()) return;
    // An ordinary lookup selection stays visible even when the exercise expects another family.
    this.resetOwnerDependentState();
    this.selectedOwner.set(owner);
    if (this.practiceBooking() && this.practiceFamilyReady())
      this.selectedCatIds.set([practice.catId]);
  }

  private advancePractice(task: ReturnTask): void {
    this.practiceTask.set(task);
    this.pending.emit(task);
  }

  private submitPractice(): void {
    if (!this.practiceReadyToSave()) return;
    const task = this.practiceTask();
    const request: CreateStayRequest = {
      ownerId: this.selectedOwnerId(),
      catIds: this.selectedCatIds(),
      startAt: this.startAt().slice(0, 16),
      endAt: this.endAt().slice(0, 16),
      notes: null,
      overrideVaccineConflicts: false,
      pricingDecision: { pricePending: true },
    };

    this.error.set(null);
    this.submitting.set(true);
    this.stayApiService
      .createStay(request)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (created) => {
          this.practiceSaveFinished.set(true);
          this.submitting.set(false);
          if (
            task === 'correct-dates' &&
            created.pricePending === true &&
            created.ownerId === request.ownerId &&
            created.catIds.length === 1 &&
            created.catIds[0] === request.catIds[0] &&
            matchesPracticeDateTime(created.startAt, request.startAt) &&
            matchesPracticeDateTime(created.endAt, request.endAt)
          ) {
            this.practiceSaved.emit(created);
          } else {
            this.error.set(STAY_RETURN_PRACTICE_TEXT[this.i18nService.language()].unexpectedSave);
          }
        },
        error: (error: unknown) => {
          this.error.set(this.getCreateStayErrorMessage(error));
          this.submitting.set(false);
          if (
            task === 'try-overlapping-dates' &&
            error instanceof HttpErrorResponse &&
            error.status === 409 &&
            stayBookingConflictCatName(error) !== null
          ) {
            this.advancePractice('correct-dates');
          }
        },
      });
  }

  private practiceInstruction(): PracticeCard | null {
    const practice = this.practice();
    const task = this.practiceTask();
    if (!practice || !task) return null;
    if (this.practiceSaveFinished()) {
      const error = this.error();
      return error ? { body: error } : null;
    }

    const copy = STAY_RETURN_PRACTICE_TEXT[this.i18nService.language()];
    const fields = this.text().stays.create;
    const family = practice.run.scenario.families.ana;
    const cat = family.cats[0].name;
    const owner = family.owner.fullName;
    const ownerTarget = this.practiceOwner()?.nativeElement;

    if (!this.practiceFamilyReady()) {
      const selected = this.selectedOwner();
      const search =
        task === 'find-returning-family'
          ? copy.find(cat, fields.owner, owner)
          : copy.restore(owner);
      return {
        title: copy.returning(cat),
        body: selected ? copy.wrongFamily(selected.fullName, cat, owner) : search,
        target: ownerTarget,
        interactive: true,
      };
    }
    if (task === 'find-returning-family') {
      return {
        title: copy.returning(cat),
        body: copy.selectCat(owner, cat),
        target: this.practiceCats()?.nativeElement,
        interactive: true,
      };
    }

    const corrected = task === 'correct-dates';
    const title = corrected ? copy.correct : copy.conflict(cat);
    const dates = this.practiceBooking();
    if (!dates) return null;
    const locale = this.i18nService.formattingLocale();
    const requested = practice.run.scenario.returnVisit.booking;
    const ahead =
      this.startAt().slice(0, 10) === requested.startAt.slice(0, 10) ||
      this.endAt().slice(0, 10) === requested.endAt.slice(0, 10);
    const setup = corrected
      ? copy.correctSetup(
          cat,
          owner.split(' ')[0],
          new Intl.DateTimeFormat(locale, {
            month: 'long',
            year: 'numeric',
            timeZone: 'UTC',
          }).format(new Date(requested.startAt + 'Z')),
        )
      : ahead
        ? copy.early
        : copy.conflictSetup(cat);
    const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' });
    const format = (value: string) =>
      dateFormat.format(new Date(value + 'Z')) +
      ' · ' +
      this.businessTime.formatLocalTime(value, locale);
    const fieldHints = { startAt: format(dates.startAt), endAt: format(dates.endAt) };
    const labels = this.text().calendar.compactMarkerLabels;
    const instructions = `${labels.start} · ${fieldHints.startAt}\n${labels.end} · ${fieldHints.endAt}`;
    const datesTarget = this.practiceDates()?.nativeElement;

    if (!this.practiceReadyToSave()) {
      return {
        title,
        body: `${setup}\n\n${instructions}`,
        target: datesTarget,
        interactive: true,
        fieldHints,
      };
    }
    const top = this.practiceSaveTop()?.nativeElement;
    const bottom = this.practiceSaveBottom()?.nativeElement;
    const target = top ?? bottom;
    return {
      title,
      body: corrected ? copy.saveCorrected(fields.submit) : copy.save(fields.submit),
      target,
      fieldHints,
      extraTargets: [top, bottom, datesTarget].filter(
        (element): element is HTMLElement => !!element && element !== target,
      ),
      interactive: true,
    };
  }

  private saveStay(
    request: CreateStayRequest,
    showVaccineConflict: boolean,
    basis: string,
    ownerGeneration: number,
  ): void {
    this.submitting.set(true);
    this.unconfirmedStay.set(null);

    this.stayApiService.createStay(request).subscribe({
      next: (created) => {
        this.submitting.set(false);
        this.clearRootFlow();
        if (!this.guide.step()) {
          this.returnToOrigin(created.stayId);
          return;
        }
        this.guide.finish();
        this.dialog
          .open(StaySavedDialog, { width: '26rem', maxWidth: 'calc(100vw - 1rem)' })
          .afterClosed()
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe((show) => {
            if (!show) {
              this.returnToOrigin(created.stayId);
              return;
            }
            this.guide.saved.set(created.stayId);
            const day = (created.startAt ?? request.startAt).slice(0, 10);
            void this.router.navigate(['/calendar'], {
              queryParams: { month: day.slice(0, 7), day, view: 'daily-labels', statuses: '1111' },
              replaceUrl: true,
            });
          });
      },
      error: (error: unknown) => {
        this.submitting.set(false);
        if (ownerGeneration !== this.ownerResetGeneration) return;

        if (isStalePricingConfirmationError(error)) {
          this.vaccineOverrideRecoveryBasis = request.overrideVaccineConflicts ? basis : null;
          this.stalePricing.set(true);
          if (this.guide.step()) this.guide.step.set('price');
          this.feedback.report('.pricing-warning');
          this.price.refresh();
          this.quotePricing()?.refresh();
          return;
        }
        if (showVaccineConflict && isVaccineConflictError(error)) {
          this.openVaccineConflictDialog(error.error, request, basis, ownerGeneration);
          return;
        }

        if (request.overrideVaccineConflicts) {
          this.clearVaccineOverrideRecovery();
        }
        if (stayWriteOutcomeUnknown(error)) {
          this.unconfirmedStay.set({
            catId: request.catIds[0],
            dateFrom: request.startAt.slice(0, 10),
            dateTo: request.endAt.slice(0, 10),
            hasDeposit: !!request.deposit,
          });
        } else {
          this.error.set(this.getCreateStayErrorMessage(error));
        }
        this.feedback.report('.stay-form > app-ui-state [role="alert"]');
      },
    });
  }

  private openVaccineConflictDialog(
    conflict: VaccineConflictResponse,
    request: CreateStayRequest,
    basis: string,
    ownerGeneration: number,
  ): void {
    const canOverride = this.authSessionService.hasRole('ADMIN');
    const data: VaccineConflictDialogData = {
      violations: conflict.violations,
      canOverride,
    };

    this.confirmingVaccines = true;
    this.dialog
      .open<VaccineConflictDialog, VaccineConflictDialogData, boolean>(VaccineConflictDialog, {
        data,
        width: '36rem',
        maxWidth: 'calc(100vw - 2rem)',
      })
      .afterClosed()
      .subscribe((confirmed) => {
        this.confirmingVaccines = false;
        if (
          confirmed !== true ||
          !canOverride ||
          !this.authSessionService.hasRole('ADMIN') ||
          ownerGeneration !== this.ownerResetGeneration ||
          basis !== this.currentSaveBasis()
        ) {
          return;
        }

        this.saveStay(
          { ...request, overrideVaccineConflicts: true },
          false,
          basis,
          ownerGeneration,
        );
      });
  }

  private currentSaveBasis(): string {
    return JSON.stringify([
      this.quoteBasis(),
      this.transferAssistanceActive(),
      [...this.selectedCatIds()].sort(),
      this.price.quote()?.request,
      this.pricingRequested(),
      this.price.decision(),
      this.price.carried(),
      this.depositAmount(),
      this.depositDate(),
    ]);
  }

  private transferInputs(): Record<string, boolean> {
    return {
      ...(this.arrivalTransferRequired() ? { arrivalTransferRequired: true } : {}),
      ...(this.departureTransferRequired() ? { departureTransferRequired: true } : {}),
      ...(this.transferWaived() ? { transferWaived: true } : {}),
    };
  }

  private clearVaccineOverrideRecovery(): void {
    this.vaccineOverrideRecoveryBasis = null;
  }

  private captureDraft(): StayCreationDraft {
    const pendingRelationships = this.pendingRestoredRelationships;
    const pricingRequested = this.pricingRequested();
    const depositAmount = this.depositAmount();
    const depositDatePicker = this.depositDatePicker();
    return {
      ownerId: pendingRelationships?.ownerId ?? this.selectedOwnerId(),
      catIds: pendingRelationships?.catIds ?? this.selectedCatIds(),
      startAt: this.startAt(),
      endAt: this.endAt(),
      notes: this.notes(),
      agreedAmount: this.price.decision().agreedAmount,
      pricingReason: this.price.decision().reason ?? '',
      pricingReasonCode: this.price.decision().reasonCode,
      pricingRequested,
      chosenPrice: this.price.chosen,
      transferAssistanceActive: this.transferAssistanceActive(),
      arrivalTransferRequired: this.arrivalTransferRequired(),
      departureTransferRequired: this.departureTransferRequired(),
      transferWaived: this.transferWaived(),
      quote: this.sourceQuote() ?? undefined,
      quotedCatCount: this.quotedCatCount() ?? undefined,
      pricingQuote: this.price.previous,
      pricingInputs: pricingRequested
        ? (this.quotePricing()?.captureInputs() ?? this.seedInputs())
        : undefined,
      priceFromQuote: this.price.fromQuote,
      chosenPriceAdjustment: this.price.adjustment,
      invalidPriceEntry: this.price.invalidEntry,
      ...(depositAmount.trim()
        ? {
            depositAmount,
            depositDate: this.depositDate(),
            depositDateDraft: depositDatePicker
              ? depositDatePicker.captureIncompleteDraft()
              : this.depositDateDraft(),
          }
        : {}),
      returnUrl: this.returnUrl ?? undefined,
    };
  }

  private restoreDraft(draft: StayCreationDraft): void {
    this.startAt.set(draft.startAt);
    this.endAt.set(draft.endAt);
    this.notes.set(draft.notes);
    this.sourceQuote.set(draft.quote ?? null);
    this.quotedCatCount.set(draft.quotedCatCount ?? null);
    if (draft.pricingRequested !== false || draft.quote) {
      this.seedQuote.set(draft.pricingQuote ?? draft.quote);
      this.price.restore(
        {
          agreedAmount: draft.agreedAmount,
          reasonCode: draft.pricingReasonCode,
          reason: draft.pricingReason,
        },
        draft.chosenPrice ?? Boolean(draft.quote),
        this.seedQuote(),
        (draft.priceFromQuote ?? Boolean(draft.quote))
          ? (draft.quote?.preview.adjustmentAmount ?? null)
          : null,
        draft.invalidPriceEntry,
        draft.chosenPriceAdjustment,
      );
      this.seedInputs.set(draft.pricingInputs);
    }
    this.pricingRequested.set(draft.pricingRequested ?? Boolean(draft.quote));
    if (draft.depositAmount?.trim()) {
      this.depositAmount.set(draft.depositAmount);
      if (draft.depositDate !== undefined) this.depositDate.set(draft.depositDate);
      this.depositDateDraft.set(draft.depositDateDraft);
    }
    this.returnUrl = stayCreationReturnUrl(this.router, draft.returnUrl) ?? this.returnUrl;
    this.arrivalTransferRequired.set(Boolean(draft.arrivalTransferRequired));
    this.departureTransferRequired.set(Boolean(draft.departureTransferRequired));
    this.transferAssistanceActive.set(
      this.hasTransferLeg() || Boolean(draft.transferAssistanceActive),
    );
    this.transferWaived.set(this.hasTransferLeg() && Boolean(draft.transferWaived));
    this.clearVaccineOverrideRecovery();

    const returnedOwnerId = this.route.snapshot.queryParamMap.get('ownerId');
    const returnedCatId = this.route.snapshot.queryParamMap.get('catId');
    let ownerId = draft.ownerId;
    let catIds = draft.catIds;

    if (returnedCatId) {
      ownerId = returnedOwnerId || draft.ownerId;
      catIds = ownerId === draft.ownerId ? [...draft.catIds, returnedCatId] : [returnedCatId];
    } else if (returnedOwnerId && returnedOwnerId !== draft.ownerId) {
      ownerId = returnedOwnerId;
      catIds = [];
    }

    if (!ownerId) return;
    this.returnQuerySelectionApplicable = false;
    this.pendingRestoredRelationships = { ownerId, catIds };
    this.ownerSelector().resolveKnownId(ownerId);
  }

  private clearRootFlow(): void {
    const flowId = this.route.snapshot.queryParamMap.get(CREATION_FLOW_QUERY_PARAM);
    if (flowId && this.creationFlow.root(flowId) === 'stay') this.creationFlow.clear(flowId);
  }

  private getCreateStayErrorMessage(error: unknown): string {
    return stayFormError(error, this.text().stays.create.errors.createFailed, this.text());
  }

  private returnToOrigin(createdStayId?: string): void {
    if (this.returnUrl?.startsWith('/stays')) {
      void this.router.navigateByUrl(this.returnUrl, {
        info: { fromStayCreation: true, createdStayId },
      });
      return;
    }
    void (this.returnUrl
      ? this.router.navigateByUrl(this.returnUrl)
      : this.router.navigate(['/stays']));
  }

  private prefillDate(key: 'startAt' | 'endAt'): string | null {
    const value = this.route.snapshot.queryParamMap.get(key);
    if (!value || !/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(value)) return null;
    const localDateTime = value.length === 10 ? value + 'T10:00' : value;
    const parsed = new Date(localDateTime + 'Z');
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 16) === localDateTime
      ? localDateTime
      : null;
  }

  private getDefaultDateTimeLocalValue(daysToAdd: number, startAt?: string): string {
    const today = this.businessTime.currentLocalDateTime().slice(0, 10);
    const date = new Date((startAt ?? today + 'T10:00') + 'Z');
    date.setUTCDate(date.getUTCDate() + daysToAdd);
    return date.toISOString().slice(0, 16);
  }
}
