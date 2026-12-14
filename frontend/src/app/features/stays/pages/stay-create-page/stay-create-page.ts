import { StayGuide } from '../../../../core/creation-flow/stay-guide';
import { StayTip } from '../../../../shared/guidance/stay-tip';
import { Guidance, HelpTarget } from '../../../../shared/guidance/guidance';
import { SectionHelp } from '../../../../shared/guidance/section-help';
import { StaySavedDialog } from './stay-saved-dialog';
import { stayFormError } from '../../utils/stay-form-error';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AfterViewInit,
  DestroyRef,
  Component,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { ErrorStateMatcher } from '@angular/material/core';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatError, MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthSessionService } from '../../../../core/auth/auth-session.service';
import {
  CREATION_FLOW_QUERY_PARAM,
  CreationFlowId,
  StayCreationDraft,
} from '../../../../core/creation-flow/creation-flow.models';
import { CreationFlowService } from '../../../../core/creation-flow/creation-flow.service';
import { BusinessTimeService } from '../../../../core/time/business-time.service';
import { DeceasedMarker } from '../../../../shared/deceased-marker/deceased-marker';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { createLanguageResetError } from '../../../../core/i18n/language-reset-error';
import { OwnerLookupAdapter } from '../../../../shared/entity-lookup/domain-lookup.adapters';
import { RemoteEntitySelector } from '../../../../shared/entity-lookup/remote-entity-selector';
import { UiStateComponent } from '../../../../shared/ui-state/ui-state';
import { OwnerLookup } from '../../../owners/models/owner.model';
import {
  FirstPriceFields,
  FirstPriceEditor,
} from '../../components/first-price-fields/first-price-fields';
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
  VaccineConflictResponse,
} from '../../models/stay.model';
import { StayApiService } from '../../services/stay-api.service';
import { stayCreationReturnUrl } from '../../utils/stay-return-url';
import { isValidWholeMoney } from '../../utils/stay-money.util';

@Component({
  selector: 'app-stay-create-page',
  imports: [
    HelpTarget,
    SectionHelp,
    StayTip,
    DeceasedMarker,
    FormsModule,
    MatButton,
    MatCheckbox,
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
export class StayCreatePage implements AfterViewInit {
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
  private readonly ownerSelector = viewChild.required(RemoteEntitySelector<OwnerLookup>);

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
  readonly seedQuote = signal<StayQuoteDraft | undefined>(undefined);
  readonly seedInputs = signal<StayCreationDraft['pricingInputs']>(undefined);
  readonly stalePricing = signal(false);
  readonly depositAmount = signal('');
  readonly depositDate = signal(this.businessTime.currentLocalDateTime().slice(0, 10));
  readonly transferAssistanceActive = signal(false);
  readonly arrivalTransferRequired = signal(false);
  readonly departureTransferRequired = signal(false);
  readonly transferWaived = signal(false);
  readonly bookingText = computed(
    () => STAY_BOOKING_TRANSLATIONS[this.i18nService.language() === 'en' ? 'en' : 'es'],
  );
  readonly expectedCatCount = computed(() => this.sourceQuote()?.request.catCount ?? null);
  readonly quoteBasis = computed<StayQuoteBasis>(() => ({
    startAt: this.startAt(),
    endAt: this.endAt(),
    catCount: this.expectedCatCount() ?? this.selectedCatIds().length,
    ...this.transferInputs(),
  }));
  readonly canSubmitPricing = computed(
    () => !this.pricingRequested() || this.price.request() !== null,
  );
  readonly datesValid = computed(
    () => Date.parse(this.endAt() + 'Z') > Date.parse(this.startAt() + 'Z'),
  );

  readonly pricingBasis = computed(() =>
    this.datesValid() && this.quoteBasis().catCount > 0 ? this.quoteBasis() : null,
  );

  readonly submitting = signal(false);
  readonly error = createLanguageResetError(this.i18nService.language);
  readonly notesError = createLanguageResetError(this.i18nService.language);
  readonly notesErrorStateMatcher: ErrorStateMatcher = {
    isErrorState: () => this.notesError() !== null,
  };

  updateNotes(value: string): void {
    this.notes.set(value);
    this.notesError.set(value.length > 10000 ? this.text().stays.create.errors.notesTooLong : null);
  }

  readonly availableCats = computed(() => this.selectedOwner()?.currentCats ?? []);
  private ownerResetGeneration = 0;
  private vaccineOverrideRecoveryBasis: string | null = null;
  private returnQuerySelectionApplicable = true;
  private pendingRestoredRelationships: Pick<StayCreationDraft, 'ownerId' | 'catIds'> | null = null;
  private returnUrl = stayCreationReturnUrl(
    this.router,
    this.route.snapshot.queryParamMap.get('returnUrl'),
  );

  ngAfterViewInit(): void {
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
    this.returnQuerySelectionApplicable = false;
    this.pendingRestoredRelationships = null;
  }

  onOwnerChange(owner: OwnerLookup | null): void {
    if (owner === this.selectedOwner()) return;
    this.resetOwnerDependentState();
    this.selectedOwner.set(owner);
    if (this.guide.step()) this.guide.start(!!owner);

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
    this.clearVaccineOverrideRecovery();
    this.selectedCatIds.update((catIds) =>
      checked ? [...new Set([...catIds, catId])] : catIds.filter((current) => current !== catId),
    );
  }

  onStartAtChange(value: string): void {
    this.clearVaccineOverrideRecovery();
    this.startAt.set(value);
  }

  onEndAtChange(value: string): void {
    this.clearVaccineOverrideRecovery();
    this.endAt.set(value);
  }

  onTransferAssistanceChange(active: boolean): void {
    this.transferAssistanceActive.set(active);

    if (active) {
      const transferStateChanged =
        !this.arrivalTransferRequired() ||
        !this.departureTransferRequired() ||
        this.transferWaived();
      this.arrivalTransferRequired.set(true);
      this.departureTransferRequired.set(true);
      this.transferWaived.set(false);

      if (transferStateChanged) {
        this.clearVaccineOverrideRecovery();
      }
      return;
    }

    const transferStateChanged =
      this.arrivalTransferRequired() || this.departureTransferRequired() || this.transferWaived();
    this.arrivalTransferRequired.set(false);
    this.departureTransferRequired.set(false);
    this.transferWaived.set(false);

    if (transferStateChanged) {
      this.clearVaccineOverrideRecovery();
    }
  }

  toggleTransferAssistanceFromPill(event: MouseEvent): void {
    if (event.target !== event.currentTarget) return;

    this.onTransferAssistanceChange(!this.transferAssistanceActive());
  }

  onTransferChange(kind: 'arrival' | 'departure' | 'waived', value: boolean): void {
    if (kind === 'arrival') this.arrivalTransferRequired.set(value);
    else if (kind === 'departure') this.departureTransferRequired.set(value);
    else this.transferWaived.set(value);
    this.clearVaccineOverrideRecovery();
  }

  toggleTransferFromPill(event: MouseEvent, kind: 'arrival' | 'departure' | 'waived'): void {
    if (event.target !== event.currentTarget) return;

    const currentValue =
      kind === 'arrival'
        ? this.arrivalTransferRequired()
        : kind === 'departure'
          ? this.departureTransferRequired()
          : this.transferWaived();
    this.onTransferChange(kind, !currentValue);
  }

  setPricingRequested(requested: boolean): void {
    this.pricingRequested.set(requested);
    this.clearVaccineOverrideRecovery();
    if (!requested) {
      this.seedInputs.set(this.quotePricing()?.captureInputs() ?? this.seedInputs());
      this.seedQuote.set(this.price.previous);
      this.price.quote.set(null);
    }
  }

  toggleCatFromPill(event: MouseEvent, catId: string): void {
    if (event.target !== event.currentTarget) {
      return;
    }

    this.onCatToggle(catId, !this.isCatSelected(catId));
  }

  isCatSelected(catId: string): boolean {
    return this.selectedCatIds().includes(catId);
  }

  submit(): void {
    this.error.set(null);
    this.notesError.set(null);

    if (this.submitting()) return;

    if (this.notes().length > 10000) {
      this.notesError.set(this.text().stays.create.errors.notesTooLong);
      return;
    }

    if (!this.ownerSelector().markSubmitted() || !this.selectedOwner()) return;

    if (this.selectedCatIds().length === 0) {
      this.error.set(this.text().stays.create.errors.selectAtLeastOneCat);
      return;
    }

    if (!this.startAt() || !this.endAt()) {
      this.error.set(this.text().stays.create.errors.datesRequired);
      return;
    }

    if (Date.parse(this.endAt() + 'Z') <= Date.parse(this.startAt() + 'Z')) {
      this.error.set(this.text().stays.create.errors.endAfterStart);
      return;
    }

    const expectedCatCount = this.expectedCatCount();
    if (expectedCatCount !== null && this.selectedCatIds().length !== expectedCatCount) {
      this.error.set(this.bookingText().quoteCatCount(expectedCatCount));
      return;
    }

    const quote = this.price.quote();
    const pricingDecision = this.price.request();
    if (this.pricingRequested() && (!quote || !pricingDecision)) {
      this.error.set(this.text().stays.pricing.errors.confirmationRequired);
      return;
    }

    const depositAmount = this.depositAmount().trim();
    if (
      depositAmount &&
      (!isValidWholeMoney(depositAmount) || BigInt(depositAmount) <= 0n || !this.depositDate())
    ) {
      this.error.set(this.bookingText().invalidDeposit);
      return;
    }
    if (
      depositAmount &&
      this.pricingRequested() &&
      pricingDecision &&
      BigInt(depositAmount) > BigInt(pricingDecision.agreedAmount)
    ) {
      this.error.set(this.bookingText().depositAbovePrice);
      return;
    }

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

  cancel(): void {
    if (this.submitting()) return;
    const flowId = this.route.snapshot.queryParamMap.get(CREATION_FLOW_QUERY_PARAM);
    this.guide.finish();
    if (this.creationFlow.returnToStayQuote(flowId)) return;
    this.clearRootFlow();
    this.returnToOrigin();
  }

  createRelated(kind: 'owner' | 'cat', event: Event): void {
    event.preventDefault();
    if (this.submitting()) return;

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

  private saveStay(
    request: CreateStayRequest,
    showVaccineConflict: boolean,
    basis: string,
    ownerGeneration: number,
  ): void {
    this.submitting.set(true);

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
        this.error.set(this.getCreateStayErrorMessage(error));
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

    this.dialog
      .open<VaccineConflictDialog, VaccineConflictDialogData, boolean>(VaccineConflictDialog, {
        data,
        width: '36rem',
        maxWidth: 'calc(100vw - 2rem)',
      })
      .afterClosed()
      .subscribe((confirmed) => {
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
      [...this.selectedCatIds()].sort(),
      this.price.quote()?.request,
      this.pricingRequested(),
      this.price.decision(),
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
    return {
      ownerId: pendingRelationships?.ownerId ?? this.selectedOwnerId(),
      catIds: pendingRelationships?.catIds ?? this.selectedCatIds(),
      startAt: this.startAt(),
      endAt: this.endAt(),
      notes: this.notes(),
      agreedAmount: this.price.decision().agreedAmount,
      pricingReason: this.price.decision().reason ?? '',
      pricingReasonCode: this.price.decision().reasonCode,
      pricingRequested: this.pricingRequested(),
      chosenPrice: this.price.chosen,
      transferAssistanceActive: this.transferAssistanceActive(),
      arrivalTransferRequired: this.arrivalTransferRequired(),
      departureTransferRequired: this.departureTransferRequired(),
      transferWaived: this.transferWaived(),
      quote: this.sourceQuote() ?? undefined,
      pricingQuote: this.price.previous,
      pricingInputs: this.quotePricing()?.captureInputs() ?? this.seedInputs(),
      priceFromQuote: this.price.fromQuote,
      invalidPriceEntry: this.price.invalidEntry,
      depositAmount: this.depositAmount(),
      depositDate: this.depositDate(),
      returnUrl: this.returnUrl ?? undefined,
    };
  }

  private restoreDraft(draft: StayCreationDraft): void {
    this.startAt.set(draft.startAt);
    this.endAt.set(draft.endAt);
    this.notes.set(draft.notes);
    this.sourceQuote.set(draft.quote ?? null);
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
    );
    this.seedInputs.set(draft.pricingInputs);
    this.pricingRequested.set(draft.pricingRequested ?? Boolean(draft.quote));
    this.depositAmount.set(draft.depositAmount ?? '');
    if (draft.depositDate) this.depositDate.set(draft.depositDate);
    this.returnUrl = stayCreationReturnUrl(this.router, draft.returnUrl) ?? this.returnUrl;
    this.transferAssistanceActive.set(
      draft.transferAssistanceActive ??
        Boolean(draft.arrivalTransferRequired || draft.departureTransferRequired),
    );
    this.arrivalTransferRequired.set(Boolean(draft.arrivalTransferRequired));
    this.departureTransferRequired.set(Boolean(draft.departureTransferRequired));
    this.transferWaived.set(Boolean(draft.transferWaived));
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
