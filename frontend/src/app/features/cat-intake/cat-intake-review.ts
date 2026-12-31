import { SectionHelp } from '../../shared/guidance/section-help';
import { HelpTarget } from '../../shared/guidance/guidance';
import type { CatPhotoFrame } from '../cats/models/cat.model';
import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthSessionService } from '../../core/auth/auth-session.service';
import { PracticeAccess } from '../../core/practice/practice-access';
import {
  afterNextRender,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  TemplateRef,
  computed,
  inject,
  signal,
  viewChildren,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatFormField, MatLabel, MatHint } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import {
  MatDialog,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogRef,
  MatDialogTitle,
} from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { distinctUntilChanged, finalize, map, merge, Observable, Subscription } from 'rxjs';

import { I18nService } from '../../core/i18n/i18n.service';
import { CAT_INTAKE_TRANSLATIONS } from '../../core/i18n/translations/cat-intake.translations';
import { BusinessTimeService } from '../../core/time/business-time.service';
import { CatProfileOptionField } from '../../shared/cat-profile-options/cat-profile-option-field';
import { CatalogTextConfirmation } from '../../shared/cat-profile-options/catalog-text-confirmation';
import {
  catalogOptionKey,
  catProfileOptionTextLimit,
  CatProfileOptionsService,
  matchingFoodBrandId,
} from '../../shared/cat-profile-options/cat-profile-options.service';
import { formatLocalDate } from '../../shared/date/local-date-format';
import { openDiscardChangesDialog } from '../../shared/discard-changes-dialog/discard-changes-dialog';
import { EntityDetailDialogService } from '../../shared/entity-detail/entity-detail-dialog.service';
import { TemporalPicker } from '../../shared/temporal-picker/temporal-picker';
import {
  CAT_COAT_LENGTHS,
  CATWORLD_LITTER,
  OWN_LITTER,
  CatCatalogSelection,
  CatCatalogSelectionField,
} from '../cats/models/cat.model';
import {
  catLitterChoice,
  catLitterLabel,
  catOwnLitterDetail,
} from '../cats/utils/cat-litter-label';
import { foregroundReturns } from '../../shared/foreground-returns';
import { calendarReturnUrl } from '../stays/utils/stay-return-url';
import { CatIntakeApi } from './cat-intake-api';
import { catIntakeFieldLabel } from './cat-intake-field-label';
import {
  CAT_INTAKE_FIELDS,
  CatIntakeApproval,
  CatIntakeField,
  CatIntakeFieldKey,
  CatIntakePreparationReturn,
  CatIntakeFields,
  CatIntakeReviewDetail,
  CatIntakeReviewField,
  CatIntakeReviewItem,
  CatIntakeReviewVersion,
} from './cat-intake-models';

type Decision = 'apply' | 'keep' | 'unresolved';
type ReviewAction = 'approve' | 'dismiss';
type ActionError = 'approveFailed' | 'dismissFailed' | 'catalogChanged';
type DecisionCheck =
  | 'decisionUnconfirmed'
  | 'decisionCheckFailed'
  | 'decisionChanged'
  | 'decisionPending';
type CatalogRefresh = 'loading' | 'ready' | 'failed';
type SaveFeedback = ReviewAction | 'catalog' | 'catalogReload';

function catalogSelectionField(field: unknown): CatCatalogSelectionField | undefined {
  if (field === 'litterDetail' || field === 'litterBrand') return 'litterDetail';
  const definition = CAT_INTAKE_FIELDS.find(({ key }) => key === field);
  return definition?.kind === 'option' ? definition.key : undefined;
}

interface ReviewField {
  field: CatIntakeField;
  value: string;
  conflict: boolean;
  decision: Decision;
}

interface CatalogRejection {
  value: string;
  id?: string;
  varietyBrandId?: string;
}

type CatalogRejections = Partial<Record<CatCatalogSelectionField, CatalogRejection>>;

type ReviewPhotoState =
  | { state: 'loading' | 'failed' | 'excluded' }
  | { state: 'loaded'; url: string; selected: boolean };

type ReviewPhoto = { id: string } & ReviewPhotoState;

interface AdjustmentSnapshot {
  fields: ReviewField[];
  photos: ReviewPhoto[];
  birthKey: 'birthDate' | 'birthYear';
  litterDetail: string | undefined;
  catalogSelection: CatCatalogSelection;
  catalogTextChoices: CatCatalogSelectionField[];
  varietyBrandId?: string;
  confirmingDismiss: boolean;
  photoRetries: Subscription;
}

interface ReviewGroup {
  ownerId: string;
  ownerName: string;
  items: CatIntakeReviewItem[];
}

import { ContextHelp } from '../../shared/guidance/context-help';

@Component({
  selector: 'app-cat-intake-review',
  imports: [
    ContextHelp,
    SectionHelp,
    HelpTarget,
    CatProfileOptionField,
    TemporalPicker,
    MatButton,
    MatFormField,
    MatLabel,
    MatInput,
    MatCheckbox,
    MatHint,
    MatDialogActions,
    MatDialogClose,
    MatDialogContent,
    MatDialogTitle,
  ],
  templateUrl: './cat-intake-review.html',
  styleUrl: './cat-intake-review.scss',
})
export class CatIntakeReview {
  private readonly api = inject(CatIntakeApi);
  private readonly auth = inject(AuthSessionService);
  private readonly document = inject(DOCUMENT);
  private readonly practice = inject(PracticeAccess, { optional: true });
  private readonly profileOptions = inject(CatProfileOptionsService);
  private readonly catalogTextConfirmation = inject(CatalogTextConfirmation);
  private readonly i18n = inject(I18nService);
  private readonly businessTime = inject(BusinessTimeService);
  private readonly dialog = inject(MatDialog);
  private readonly details = inject(EntityDetailDialogService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly reviewForm = viewChild<ElementRef<HTMLFieldSetElement>>('reviewForm');
  private readonly reviewHeading = viewChild<ElementRef<HTMLElement>>('reviewHeading');
  private readonly dismissTrigger = viewChild('dismissTrigger', { read: ElementRef });
  private readonly continueReview = viewChild('continueReview', { read: ElementRef });
  private readonly dismissConfirmation = viewChild<ElementRef<HTMLElement>>('dismissConfirmation');
  private readonly backButton = viewChild<unknown, ElementRef<HTMLButtonElement>>('backButton', {
    read: ElementRef,
  });
  private readonly queueHeading = viewChild<ElementRef<HTMLElement>>('queueHeading');
  private readonly queueItems = viewChildren<unknown, ElementRef<HTMLButtonElement>>('queueItem', {
    read: ElementRef,
  });
  private readonly refreshRetry = viewChild<unknown, ElementRef<HTMLButtonElement>>(
    'refreshRetry',
    {
      read: ElementRef,
    },
  );
  private readonly dateEditors = viewChildren(TemporalPicker);
  private readonly queryParams = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });
  private detailRequests = new Subscription();
  private queueRequest?: Subscription;
  private queueOrigin?: { id: string; ownerId?: string };
  private photoDialog?: MatDialogRef<unknown>;
  private adjustment?: AdjustmentSnapshot;
  private discardDialog?: ReturnType<typeof openDiscardChangesDialog>;

  readonly text = this.i18n.text;
  readonly copy = computed(() => CAT_INTAKE_TRANSLATIONS[this.i18n.language()].review);
  readonly catCopy = computed(() => this.i18n.text().cats);
  readonly litterChoice = catLitterChoice;
  readonly litterDetail = signal<string | undefined>(undefined);
  readonly catalogSelection = signal<CatCatalogSelection>({});
  private readonly catalogRejections = signal<CatalogRejections>({});
  private readonly catalogTextChoices = signal<CatCatalogSelectionField[]>([]);
  private readonly varietyBrandId = signal<string | undefined>(undefined);
  private readonly profileRefresh = signal<CatalogRefresh | null>(null);
  private readonly varietiesRefresh = signal<CatalogRefresh | null>(null);
  readonly coatLengths = CAT_COAT_LENGTHS;
  readonly returnUrl = computed(() =>
    calendarReturnUrl(this.router, this.queryParams().get('returnUrl')),
  );
  readonly preparationStayId = computed(() => this.queryParams().get('preparationStayId'));
  readonly backLabel = computed(() => {
    if (this.preparationStayId()) return this.copy().backPreparation;
    return this.returnUrl() ? this.copy().backCalendar : this.copy().back;
  });
  readonly pending = signal<CatIntakeReviewItem[]>([]);
  readonly groups = computed(() => {
    const ownerId = this.queryParams().get('ownerId');
    const catId = this.queryParams().get('catId');
    const groups = new Map<string, ReviewGroup>();
    for (const item of this.pending()) {
      if ((ownerId && item.ownerId !== ownerId) || (catId && item.catId !== catId)) continue;
      let group = groups.get(item.ownerId);
      if (!group) {
        group = { ownerId: item.ownerId, ownerName: item.ownerName, items: [] };
        groups.set(item.ownerId, group);
      }
      group.items.push(item);
    }
    return [...groups.values()];
  });
  readonly loading = signal(true);
  readonly listFailed = signal(false);
  readonly refreshFailed = signal(false);
  readonly selectedId = signal<string | null>(null);
  readonly detail = signal<CatIntakeReviewDetail | null>(null);
  readonly reviewSubject = computed(() => {
    const detail = this.detail();
    return detail ? `${detail.catName} · ${detail.ownerName}` : undefined;
  });
  readonly loadingDetail = signal(false);
  readonly detailFailed = signal(false);
  readonly notice = signal<'approved' | 'dismissed' | 'stale' | 'unavailable' | null>(null);
  readonly actionError = signal<ActionError | null>(null);
  readonly saving = signal<ReviewAction | 'check' | null>(null);
  readonly decisionCheck = signal<DecisionCheck | null>(null);
  readonly requiresDecisionCheck = computed(
    () => this.decisionCheck() !== null && this.decisionCheck() !== 'decisionPending',
  );
  readonly adjusting = signal(false);
  readonly confirmingDismiss = signal(false);
  readonly fields = signal<ReviewField[]>([]);
  readonly firstUnresolvedField = computed(
    () => this.fields().find((row) => row.decision === 'unresolved')?.field.key,
  );
  readonly portrait = signal<{ id: string; frame?: CatPhotoFrame } | undefined>(undefined);
  readonly portraitId = computed(() => this.portrait()?.id);
  readonly portraitPosition = computed(() => {
    const frame = this.portrait()?.frame;
    return frame ? frame.frameX + '% ' + frame.frameY + '%' : null;
  });
  readonly photos = signal<ReviewPhoto[]>([]);
  readonly portraitIndex = computed(() => {
    const portraitId = this.portraitId();
    return this.photos().findIndex(({ id }) => id === portraitId);
  });
  readonly birthKey = signal<'birthDate' | 'birthYear'>('birthDate');
  readonly unansweredRequests = computed(() =>
    (this.detail()?.unansweredRequestedFields ?? []).map((key) => this.fieldLabel(key)).join(', '),
  );
  private readonly showExistingFieldChoices = computed(
    () => this.fields().length > 1 || this.photos().length > 0,
  );
  readonly selectedFields = computed(() => {
    const selected: CatIntakeFields = {};
    for (const { field, decision, value } of this.fields()) {
      const key = field.key === 'birthDate' ? this.birthKey() : field.key;
      if (decision === 'apply' && value.trim()) selected[key] = value.trim();
    }
    const explicitLitter = this.litterDetail()?.trim();
    const litterDetail =
      explicitLitter ??
      (this.catalogSelection().litterDetail ? catOwnLitterDetail(selected.litterBrand).trim() : '');
    if (catLitterChoice(selected.litterBrand) === 'own' && litterDetail) {
      selected.litterDetail = litterDetail;
    }
    return selected;
  });
  readonly foodBrandForApproval = computed(
    () => this.selectedFields().foodBrand ?? this.detail()?.current?.foodBrand ?? '',
  );
  readonly foodBrandIdForApproval = computed(() => {
    const brands = this.profileOptions.catalog()?.foodBrand ?? [];
    const selectedBrand = this.selectedFields().foodBrand;
    if (!selectedBrand) {
      const id = this.detail()?.currentFoodBrandId;
      return brands.find((brand) => brand.id === id)?.id;
    }
    const explicitId = this.catalogSelection().foodBrand;
    if (
      explicitId ||
      this.retiredOption('foodBrand') ||
      this.catalogIssue('foodBrand') ||
      this.catalogTextChoice('foodBrand')
    ) {
      return explicitId;
    }
    return matchingFoodBrandId(brands, selectedBrand);
  });
  readonly foodDetailBrandMismatch = computed(() => {
    const detail = this.detail();
    const selected = this.selectedFields();
    if (
      !detail?.proposedFoodDetailBrand ||
      !selected.foodDetail ||
      this.catalogSelection().foodDetail ||
      this.catalogTextChoice('foodDetail') ||
      this.retiredOption('foodDetail')
    )
      return false;
    return (
      catalogOptionKey(selected.foodDetail) ===
        catalogOptionKey(detail.proposed.foodDetail ?? '') &&
      catalogOptionKey(this.foodBrandForApproval()) !==
        catalogOptionKey(detail.proposedFoodDetailBrand)
    );
  });
  readonly catalogIssues = computed(() =>
    (Object.keys(this.catalogRejections()) as CatCatalogSelectionField[]).filter((field) =>
      this.catalogIssue(field),
    ),
  );
  readonly catalogIssueLabels = computed(() =>
    this.catalogIssues()
      .map((field) => this.fieldLabel(field))
      .join(', '),
  );
  readonly catalogRefreshFailed = computed(() =>
    this.catalogIssues().some((field) => this.catalogRefreshState(field) === 'failed'),
  );
  private readonly selectedPhotoIds = computed(() =>
    this.photos()
      .filter((photo) => photo.state === 'loaded' && photo.selected)
      .map(({ id }) => id),
  );
  readonly emptyApproval = computed(
    () =>
      this.detail()?.catId != null &&
      Object.keys(this.selectedFields()).length === 0 &&
      this.selectedPhotoIds().length === 0,
  );
  readonly canApprove = computed(() => {
    const detail = this.detail();
    return (
      detail !== null &&
      !this.saving() &&
      !this.requiresDecisionCheck() &&
      !this.confirmingDismiss() &&
      !this.emptyApproval() &&
      !this.foodDetailBrandMismatch() &&
      !this.catalogIssues().some((field) => this.requiresCatalogSelection(field)) &&
      Number.isSafeInteger(detail.revision) &&
      this.photos().every(({ state }) => state === 'loaded' || state === 'excluded') &&
      this.fields().every((row) => {
        const { field, decision, value } = row;
        if (decision === 'unresolved') return false;
        if (decision === 'keep') return true;
        if (field.kind === 'date' && this.invalidDate(field.key)) return false;
        if (this.missingAppliedValue(row, detail.catId !== null)) return false;
        if (this.exceededTextLimit(row)) return false;
        if (field.key === 'birthDate' && this.birthKey() === 'birthYear')
          return this.validBirthYear(value);
        return true;
      })
    );
  });

  constructor() {
    this.destroyRef.onDestroy(() => this.clearDetail());
    this.route.queryParamMap
      .pipe(
        map((params) => params.get('reviewId')),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((id) => {
        if (id) this.open(id, this.preparationStayId() ? 'queue' : undefined);
        else if (this.selectedId()) this.back();
      });
    if (!this.route.snapshot.queryParamMap.get('reviewId')) this.loadPending();
    merge(foregroundReturns(this.document), this.auth.sessionResumed)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.refreshQueue());
  }

  loadPending(previous?: { id: string; ownerId?: string }, background = false): void {
    this.queueRequest?.unsubscribe();
    this.queueOrigin = previous;
    this.loading.set(true);
    this.listFailed.set(false);
    this.refreshFailed.set(false);
    this.queueRequest = this.api
      .listReview(background)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.loading.set(false);
          this.queueOrigin = undefined;
        }),
      )
      .subscribe({
        next: (items) => {
          this.pending.set(items);
          if (previous) this.focusQueue(previous);
        },
        error: () => {
          this.listFailed.set(true);
          if (previous) this.focusAfterRender(() => this.queueHeading()?.nativeElement);
        },
      });
  }

  refreshQueue(): void {
    if (
      this.selectedId() ||
      this.listFailed() ||
      this.document.visibilityState !== 'visible' ||
      (this.practice?.current ?? 'ordinary') !== 'ordinary' ||
      this.auth.idle.locked()
    )
      return;

    // A request sent before the tab was hidden may still return the old queue.
    if (this.loading()) return this.loadPending(this.queueOrigin, true);
    this.queueRequest?.unsubscribe();
    this.queueRequest = this.api
      .listReview(true)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (items) => {
          const active = this.document.activeElement;
          const focusedId = this.queueItems().find(({ nativeElement }) => nativeElement === active)
            ?.nativeElement.dataset['reviewItem'];
          const previous = this.pending().find((item) => item.id === focusedId);
          this.pending.set(items);
          this.refreshFailed.set(false);
          if (previous) this.focusQueue(previous);
          else if (active === this.refreshRetry()?.nativeElement) {
            this.focusAfterRender(() => this.queueHeading()?.nativeElement);
          }
        },
        error: () => this.refreshFailed.set(true),
      });
  }

  open(id: string, reason?: 'queue' | 'stale'): void {
    if (this.saving()) return;
    this.queueRequest?.unsubscribe();
    this.clearDetail();
    this.selectedId.set(id);
    this.notice.set(reason === 'stale' ? 'stale' : null);
    this.loadingDetail.set(true);
    this.detailFailed.set(false);
    this.detailRequests.add(
      this.api.getReview(id).subscribe({
        next: (detail) => {
          this.detail.set(detail);
          this.litterDetail.set(detail.proposed.litterDetail ?? undefined);
          this.birthKey.set(detail.proposed.birthYear ? 'birthYear' : 'birthDate');
          this.fields.set(
            CAT_INTAKE_FIELDS.filter(
              ({ key }) =>
                detail.catId === null ||
                detail.proposed[key === 'birthDate' ? this.birthKey() : key] != null,
            ).map((field) => {
              const key = field.key === 'birthDate' ? this.birthKey() : field.key;
              const conflict = detail.conflictFields.includes(key);
              return {
                field,
                value: detail.proposed[key] ?? '',
                conflict,
                decision: conflict ? 'unresolved' : 'apply',
              };
            }),
          );
          this.portrait.set(detail.photos.find(({ frame }) => frame));
          this.photos.set(detail.photos.map(({ id }) => ({ id, state: 'loading' })));
          this.loadingDetail.set(false);
          if (reason === 'queue') this.focusAfterRender(() => this.reviewHeading()?.nativeElement);
          for (const photo of detail.photos) this.loadPhoto(detail.id, photo.id);
        },
        error: (error: unknown) => {
          if (
            error instanceof HttpErrorResponse &&
            (error.status === 404 || error.status === 409)
          ) {
            this.closeUnavailable();
            return;
          }
          this.detailFailed.set(true);
          this.loadingDetail.set(false);
          if (reason === 'queue') this.focusAfterRender(() => this.backButton()?.nativeElement);
        },
      }),
    );
  }

  back(): void {
    if (this.saving()) return;
    const id = this.selectedId();
    const ownerId =
      this.detail()?.ownerId ?? this.pending().find((item) => item.id === id)?.ownerId;
    this.clearDetail();
    this.selectedId.set(null);
    this.notice.set(null);
    this.loadPending(id ? { id, ownerId } : undefined);
    if (this.route.snapshot.queryParamMap.has('reviewId')) {
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { reviewId: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    }
  }

  private focusQueue(previous: { id: string; ownerId?: string }): void {
    this.focusAfterRender(() => {
      const family = this.groups().find((group) => group.ownerId === previous.ownerId);
      const buttons = this.queueItems().map((item) => item.nativeElement);
      const original = buttons.find((button) => button.dataset['reviewItem'] === previous.id);
      const anotherId = family?.items[0]?.id;
      const another = buttons.find((button) => button.dataset['reviewItem'] === anotherId);
      return original ?? another ?? this.queueHeading()?.nativeElement;
    });
  }

  private focusAfterRender(
    target: () => HTMLElement | undefined,
    context?: () => HTMLElement | undefined,
  ): void {
    afterNextRender(
      () => {
        const element = target();
        if (element && element.ownerDocument.activeElement === element.ownerDocument.body) {
          context?.()?.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
          element.focus();
        }
      },
      { injector: this.injector },
    );
  }

  focusFieldDecision(field: CatIntakeFieldKey): void {
    const choice = this.reviewForm()?.nativeElement.querySelector<HTMLSelectElement>(
      `[name="decision-${field}"]`,
    );
    choice?.focus({ preventScroll: true });
    choice?.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
  }

  leave(): void {
    if (this.saving() || this.discardDialog) return;
    const adjustment = this.adjustment;
    if (!adjustment || !this.hasAdjustmentChanges(adjustment)) {
      this.returnToOrigin();
      return;
    }
    const dialog = this.confirmDiscardAdjustments();
    this.discardDialog = dialog;
    dialog
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((discard) => {
        if (this.discardDialog === dialog) this.discardDialog = undefined;
        if (discard && this.adjustment === adjustment) this.returnToOrigin();
      });
  }

  private returnToOrigin(notice?: CatIntakePreparationReturn['notice']): void {
    const url = this.returnUrl();
    const stayId = this.preparationStayId();
    if (stayId) {
      const catName = this.detail()?.catName;
      const reviewId = this.selectedId();
      void this.router.navigate(['/operations/arrivals'], {
        queryParams: { returnUrl: url },
        info: {
          preparationReview: {
            stayId,
            reviewId,
            catName,
            notice,
          } satisfies CatIntakePreparationReturn,
        },
        replaceUrl: true,
      });
    } else if (url) {
      void this.router.navigateByUrl(url, {
        replaceUrl: true,
        info: { calendarReviewId: this.selectedId() ?? undefined },
      });
    } else {
      this.back();
    }
  }

  setValue(key: CatIntakeFieldKey, value: string): void {
    this.reconsiderCatalogText(key);
    this.updateField(key, { value });
  }

  startAdjustments(): void {
    if (this.adjustment) return;
    this.adjustment = {
      fields: this.fields(),
      photos: this.photos(),
      birthKey: this.birthKey(),
      litterDetail: this.litterDetail(),
      catalogSelection: this.catalogSelection(),
      catalogTextChoices: this.catalogTextChoices(),
      varietyBrandId: this.varietyBrandId(),
      confirmingDismiss: this.confirmingDismiss(),
      photoRetries: new Subscription(),
    };
    this.adjusting.set(true);
    const hasFoodVariety = this.fields().some(({ field }) => field.key === 'foodDetail');
    if (hasFoodVariety) this.profileOptions.loadVarieties();
    if (
      hasFoodVariety ||
      this.fields().some(({ field }) => field.kind === 'option' || field.key === 'litterBrand')
    )
      this.profileOptions.load();
  }

  cancelAdjustments(): void {
    const snapshot = this.adjustment;
    if (!snapshot || this.discardDialog || this.saving()) return;
    if (!this.hasAdjustmentChanges(snapshot)) {
      this.restoreSummary(snapshot);
      return;
    }
    const dialog = this.confirmDiscardAdjustments();
    this.discardDialog = dialog;
    dialog
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((discard) => {
        if (this.discardDialog === dialog) this.discardDialog = undefined;
        if (discard && this.adjustment === snapshot) this.restoreSummary(snapshot);
      });
  }

  private confirmDiscardAdjustments() {
    const subject = this.reviewSubject();
    return openDiscardChangesDialog(
      this.dialog,
      subject
        ? {
            subject,
            title: this.copy().discardAdjustmentsTitle,
            message: this.copy().discardAdjustmentsMessage,
          }
        : undefined,
    );
  }

  private hasAdjustmentChanges(snapshot: AdjustmentSnapshot): boolean {
    const selection = this.catalogSelection();
    return (
      snapshot.birthKey !== this.birthKey() ||
      snapshot.catalogTextChoices.length !== this.catalogTextChoices().length ||
      snapshot.catalogTextChoices.some((field) => !this.catalogTextChoices().includes(field)) ||
      this.dateEditors().some((date) => date.badInput) ||
      (snapshot.litterDetail?.trim() ?? '') !== (this.litterDetail()?.trim() ?? '') ||
      Object.keys({ ...snapshot.catalogSelection, ...selection }).some((key) => {
        const field = key as CatCatalogSelectionField;
        return snapshot.catalogSelection[field] !== selection[field];
      }) ||
      this.fields().some(({ decision, value }, index) => {
        const original = snapshot.fields[index];
        return decision !== original.decision || value.trim() !== original.value.trim();
      }) ||
      this.photos().some((photo, index) => {
        const original = snapshot.photos[index];
        return (
          photo.state !== original.state ||
          (photo.state === 'loaded' &&
            original.state === 'loaded' &&
            photo.selected !== original.selected)
        );
      })
    );
  }

  private restoreSummary(snapshot: AdjustmentSnapshot): void {
    snapshot.photoRetries.unsubscribe();
    for (const [index, photo] of this.photos().entries()) {
      // A retry can only replace a failed or excluded photo.
      if (photo.state === 'loaded' && snapshot.photos[index].state !== 'loaded') {
        URL.revokeObjectURL(photo.url);
      }
    }
    this.fields.set(snapshot.fields);
    this.photos.set(snapshot.photos);
    this.birthKey.set(snapshot.birthKey);
    this.litterDetail.set(snapshot.litterDetail);
    this.catalogSelection.set(snapshot.catalogSelection);
    this.catalogTextChoices.set(snapshot.catalogTextChoices);
    this.varietyBrandId.set(snapshot.varietyBrandId);
    this.confirmingDismiss.set(snapshot.confirmingDismiss);
    this.adjustment = undefined;
    this.adjusting.set(false);
  }

  setBirthKey(key: string): void {
    if ((key !== 'birthYear' && key !== 'birthDate') || key === this.birthKey()) return;
    const value = this.fields().find(({ field }) => field.key === 'birthDate')?.value ?? '';
    this.setValue('birthDate', key === 'birthYear' ? value.slice(0, 4) : '');
    this.birthKey.set(key);
  }

  validBirthYear(value: string): boolean {
    return (
      /^[1-9]\d{3}$/.test(value) && value <= this.businessTime.currentLocalDateTime().slice(0, 4)
    );
  }

  setLitterSource(source: string): void {
    this.litterDetail.set(undefined);
    this.setOptionId('litterDetail');
    this.setValue(
      'litterBrand',
      source === 'shared' ? CATWORLD_LITTER : source === 'own' ? OWN_LITTER : '',
    );
  }

  ownLitterDetail(value: string): string {
    return this.litterDetail() ?? catOwnLitterDetail(value);
  }

  setLitterDescription(description: string): void {
    const detail = description.trim();
    this.litterDetail.set(description);
    this.setValue('litterBrand', detail && detail !== CATWORLD_LITTER ? description : OWN_LITTER);
  }

  setOptionId(field: CatCatalogSelectionField, id?: string): void {
    if (id && !this.catalogAvailable(field)) return;
    const previousBrandId = field === 'foodBrand' ? this.foodBrandIdForApproval() : undefined;
    this.reconsiderCatalogText(field);
    if (field === 'foodDetail')
      this.varietyBrandId.set(id ? this.foodBrandIdForApproval() : undefined);
    this.catalogSelection.update((selection) => ({ ...selection, [field]: id }));
    if (field === 'foodBrand' && this.varietyScopeChanged(previousBrandId)) {
      this.omitDependentVariety();
    }
  }

  catalogIssue(key: CatIntakeFieldKey | 'litterDetail'): boolean {
    const field = catalogSelectionField(key);
    if (!field || this.catalogSelection()[field] || this.catalogTextChoice(field)) return false;
    const rejected = this.catalogRejections()[field]?.value;
    const chosen = this.selectedFields()[field];
    const proposed = this.detail()?.proposed[field];
    // Returning to a different value supplied by the family restores its original review path.
    return !!(
      rejected &&
      chosen &&
      (!proposed ||
        catalogOptionKey(rejected) === catalogOptionKey(proposed) ||
        catalogOptionKey(chosen) !== catalogOptionKey(proposed))
    );
  }

  catalogRefreshState(key: CatIntakeFieldKey | 'litterDetail'): CatalogRefresh | null {
    return key === 'foodDetail' ? this.varietiesRefresh() : this.profileRefresh();
  }

  catalogAvailable(key: CatIntakeFieldKey | 'litterDetail'): boolean {
    const field = catalogSelectionField(key);
    return !field || !this.catalogRejections()[field] || this.catalogRefreshState(key) === 'ready';
  }

  requiresCatalogSelection(key: CatIntakeFieldKey | 'litterDetail'): boolean {
    const field = catalogSelectionField(key);
    if (!field) return false;
    if (!this.catalogAvailable(key)) return true;
    const value = catalogOptionKey(this.selectedFields()[field] ?? '');
    const proposed = this.detail()?.proposed[field];
    if (proposed && this.retiredOption(field) && value === catalogOptionKey(proposed)) {
      // The service can keep the wording of a retired selection on the original proposal.
      return false;
    }
    if (this.rejectedTextForSelectedValue(field)) return true;
    const options = this.catalogOptions(field);
    // A replacement with the same name must be selected by ID. An unmatched value uses the
    // regular save-as-text confirmation. Wait for the catalog before offering that path.
    return !options || options.some(({ name }) => value === catalogOptionKey(name));
  }

  private catalogOptions(field: CatCatalogSelectionField) {
    return field === 'foodDetail'
      ? this.profileOptions
          .varieties()
          ?.filter(({ brandId }) => brandId === this.foodBrandIdForApproval())
      : this.profileOptions.catalog()?.[field];
  }

  private rejectedTextForSelectedValue(
    field: CatCatalogSelectionField,
  ): CatalogRejection | undefined {
    const rejection = this.catalogRejections()[field];
    const value = this.selectedFields()[field];
    if (!rejection?.id || !value || catalogOptionKey(rejection.value) !== catalogOptionKey(value))
      return;
    if (
      field === 'foodDetail' &&
      (!rejection.varietyBrandId || rejection.varietyBrandId !== this.foodBrandIdForApproval())
    )
      return;
    return rejection;
  }

  private catalogTextChoice(field: CatCatalogSelectionField): CatalogRejection | undefined {
    return this.catalogTextChoices().includes(field)
      ? this.rejectedTextForSelectedValue(field)
      : undefined;
  }

  keepsCatalogText(key: CatIntakeFieldKey): boolean {
    const field = catalogSelectionField(key);
    return !!field && !!this.catalogTextChoice(field);
  }

  canKeepCatalogText(key: CatIntakeFieldKey): boolean {
    const field = catalogSelectionField(key);
    if (!field || !this.catalogAvailable(key)) return false;
    const rejected = this.rejectedTextForSelectedValue(field);
    return !!rejected && !this.catalogOptions(field)?.some(({ id }) => id === rejected.id);
  }

  keepCatalogText(key: CatIntakeFieldKey): void {
    const field = catalogSelectionField(key);
    if (!field || !this.canKeepCatalogText(key)) return;
    const rejected = this.rejectedTextForSelectedValue(field);
    if (!rejected) return;
    if (field === 'litterDetail') this.setLitterDescription(rejected.value);
    else this.setValue(field, rejected.value);
    this.catalogTextChoices.update((choices) => [...choices, field]);
  }

  reconsiderCatalogText(key: CatIntakeFieldKey | 'litterDetail'): void {
    const field = catalogSelectionField(key);
    if (field && this.catalogTextChoices().includes(field)) {
      this.catalogTextChoices.update((choices) => choices.filter((choice) => choice !== field));
    }
  }

  retiredOption(key: CatIntakeFieldKey | 'litterDetail'): boolean {
    const field = key === 'litterBrand' ? 'litterDetail' : key;
    return this.detail()?.retiredCatalogFields?.some((retired) => retired === field) ?? false;
  }

  isFixedCoatLength(value: string): value is (typeof CAT_COAT_LENGTHS)[number] {
    return this.coatLengths.some((length) => length === value);
  }

  openCurrentCat(catId: string): void {
    this.details.open({ entityType: 'cat', entityId: catId });
  }

  setDecision(key: CatIntakeFieldKey, value: string): void {
    const decision = value === 'keep' || value === 'apply' ? value : 'unresolved';
    if (key === 'litterBrand' && decision !== 'apply') {
      const proposed = this.detail()?.proposed;
      this.litterDetail.set(proposed?.litterDetail ?? undefined);
      this.setOptionId('litterDetail');
      this.updateField(key, { decision, value: proposed?.litterBrand ?? '' });
      return;
    }
    if (decision !== 'apply') this.reconsiderCatalogText(key);
    this.updateField(key, { decision });
  }

  private updateField(
    key: CatIntakeFieldKey,
    change: Partial<Pick<ReviewField, 'value' | 'decision'>>,
  ): void {
    const previousBrand = this.foodBrandForApproval();
    const previousBrandId = key === 'foodBrand' ? this.foodBrandIdForApproval() : undefined;
    this.fields.update((fields) =>
      fields.map((row) => (row.field.key === key ? { ...row, ...change } : row)),
    );
    if (
      key === 'foodBrand' &&
      (catalogOptionKey(previousBrand) !== catalogOptionKey(this.foodBrandForApproval()) ||
        this.varietyScopeChanged(previousBrandId))
    ) {
      this.omitDependentVariety();
    }
  }

  private varietyScopeChanged(previousBrandId: string | undefined): boolean {
    // Publishing the same brand can add its first ID while its variety is still plain text.
    return (
      previousBrandId !== this.foodBrandIdForApproval() &&
      (previousBrandId !== undefined ||
        this.varietyBrandId() !== undefined ||
        this.catalogTextChoices().includes('foodDetail'))
    );
  }

  private omitDependentVariety(): void {
    const variety = this.fields().find(({ field }) => field.key === 'foodDetail');
    const proposed = this.detail()?.proposed.foodDetail ?? '';
    if (!variety || (!variety.value && !proposed && !this.catalogSelection().foodDetail)) return;
    this.setOptionId('foodDetail');
    this.updateField('foodDetail', { decision: 'keep', value: proposed });
  }

  setPhoto(id: string, selected: boolean): void {
    this.photos.update((photos) =>
      photos.map((photo) =>
        photo.id === id && photo.state === 'loaded' ? { ...photo, selected } : photo,
      ),
    );
  }

  excludePhoto(id: string): void {
    this.updatePhoto(id, { state: 'excluded' });
  }

  loadPhoto(reviewId: string, photoId: string): void {
    const adjustment = this.adjustment;
    this.updatePhoto(photoId, { state: 'loading' });
    const requests = adjustment?.photoRetries ?? this.detailRequests;
    const settle = (state: ReviewPhotoState) => {
      this.updatePhoto(photoId, state);
      // A download started from the summary can settle while adjustments are open.
      if (!adjustment && this.adjustment) {
        this.adjustment.photos = this.adjustment.photos.map((photo) =>
          photo.id === photoId ? { id: photoId, ...state } : photo,
        );
      }
    };
    requests.add(
      this.api.getReviewPhoto(reviewId, photoId).subscribe({
        next: (blob) => {
          settle({
            state: 'loaded',
            url: URL.createObjectURL(blob),
            selected: true,
          });
        },
        error: () => settle({ state: 'failed' }),
      }),
    );
  }

  zoom(template: TemplateRef<unknown>, source: string, label: string): void {
    this.photoDialog = this.dialog.open(template, {
      data: { source, label },
      panelClass: 'cw-full-dialog',
      maxWidth: '95vw',
      width: '56rem',
    });
  }

  requiredForCreation(field: CatIntakeField): boolean {
    return 'required' in field && field.required;
  }

  showFieldChoices(row: ReviewField, existing: boolean): boolean {
    return (
      row.conflict ||
      (this.adjusting() &&
        (existing ? this.showExistingFieldChoices() : !this.requiredForCreation(row.field)))
    );
  }

  missingAppliedValue(row: ReviewField, existing: boolean): boolean {
    return (
      row.decision === 'apply' &&
      !row.value.trim() &&
      (existing || this.requiredForCreation(row.field))
    );
  }

  invalidDate(key: CatIntakeFieldKey): boolean {
    return (
      this.adjusting() && this.dateEditors().some((date) => date.name === key && date.badInput)
    );
  }

  exceededTextLimit({ field, value, decision }: ReviewField): number | undefined {
    if (decision !== 'apply') return undefined;
    if (field.key === 'litterBrand' && this.litterChoice(value) === 'own') {
      const limit = catProfileOptionTextLimit('litterDetail');
      return this.ownLitterDetail(value).trim().length > limit ? limit : undefined;
    }
    const limit =
      field.kind === 'option'
        ? catProfileOptionTextLimit(field.key)
        : 'maxLength' in field
          ? field.maxLength
          : undefined;
    return limit && value.trim().length > limit ? limit : undefined;
  }

  fieldLabel(key: CatIntakeReviewField): string {
    return catIntakeFieldLabel(key, this.catCopy(), this.copy());
  }

  protected hasCurrentValue(key: CatIntakeField['key'], current: CatIntakeFields | null): boolean {
    return !!(
      current?.[key]?.trim() ||
      (key === 'birthDate' && current?.birthYear?.trim()) ||
      (key === 'litterBrand' && current?.litterDetail?.trim())
    );
  }

  keepLabel(key: CatIntakeField['key'], current: CatIntakeFields | null): string {
    return this.hasCurrentValue(key, current) ? this.copy().keepCurrent : this.copy().skipField;
  }

  retainedValue(key: CatIntakeField['key'], current: CatIntakeFields | null): string {
    return this.hasCurrentValue(key, current)
      ? this.displayField(key, current)
      : this.copy().noRecordedValue;
  }

  displayField(key: CatIntakeField['key'], fields: CatIntakeFields | null): string {
    if (key === 'birthDate' && fields?.birthYear)
      return this.copy().formatYearOnly(fields.birthYear);
    if (key === 'litterBrand' && fields?.litterDetail) {
      return catLitterLabel(fields.litterBrand, this.catCopy().form, 'OWN', fields.litterDetail);
    }
    return this.displayValue(key, fields?.[key]);
  }

  displayValue(key: CatIntakeFieldKey, value: string | null | undefined): string {
    if (key === 'litterBrand') return catLitterLabel(value, this.catCopy().form);
    if (!value) return this.catCopy().emptyValue;
    if (key === 'coat' && this.isFixedCoatLength(value))
      return this.catCopy().form.coatLengths[value];
    if (key === 'sex')
      return value === 'MALE' ? this.catCopy().form.male : this.catCopy().form.female;
    if (CAT_INTAKE_FIELDS.some((field) => field.key === key && field.kind === 'date')) {
      return formatLocalDate(value, this.i18n.dateLocale());
    }
    return value;
  }

  displayInstant(value: string): string {
    return this.businessTime.formatInstant(value, this.i18n.dateLocale());
  }

  approve(event: Event): void {
    event.preventDefault();
    const detail = this.detail();
    if (!detail || !this.canApprove()) return;
    const fields = this.selectedFields();
    const selectedIds = { ...this.catalogSelection() };
    const unavailableCatalogFields: CatCatalogSelectionField[] = [];
    for (const field of this.catalogTextChoices()) {
      const choice = this.catalogTextChoice(field);
      if (!choice?.id) continue;
      selectedIds[field] = choice.id;
      unavailableCatalogFields.push(field);
    }
    const { foodDetail: varietyId, ...selection } = selectedIds;
    const foodVarietyId = fields.foodDetail ? varietyId : undefined;
    const foodVarietyBrandId =
      this.catalogTextChoice('foodDetail')?.varietyBrandId ?? this.varietyBrandId();
    const catalogOptionIds = Object.fromEntries(
      Object.entries(selection).filter(
        ([field, id]) => id && fields[field as keyof CatIntakeFields],
      ),
    );
    const approval: CatIntakeApproval = {
      fields,
      photoIds: this.selectedPhotoIds(),
      ...(foodVarietyId ? { foodVarietyId } : {}),
      ...(foodVarietyId && foodVarietyBrandId ? { foodVarietyBrandId } : {}),
      ...(Object.keys(catalogOptionIds).length ? { catalogOptionIds } : {}),
      ...(unavailableCatalogFields.length ? { unavailableCatalogFields } : {}),
      ...this.version(detail),
    };
    this.save(
      detail.id,
      'approve',
      this.catalogTextConfirmation.save(
        (confirmedCatalogText) =>
          this.api.approve(
            detail.id,
            confirmedCatalogText ? { ...approval, confirmedCatalogText } : approval,
          ),
        () => this.startAdjustments(),
      ),
    );
  }

  beginDismiss(): void {
    this.confirmingDismiss.set(true);
    this.focusAfterRender(
      () => this.continueReview()?.nativeElement,
      () => this.dismissConfirmation()?.nativeElement,
    );
  }

  dismiss(): void {
    const detail = this.detail();
    if (!detail || !this.confirmingDismiss() || this.saving() || this.requiresDecisionCheck())
      return;
    this.save(detail.id, 'dismiss', this.api.dismiss(detail.id, this.version(detail)));
  }

  checkDecision(): void {
    const detail = this.detail();
    if (!detail || !this.requiresDecisionCheck() || this.saving()) return;
    if (this.decisionCheck() === 'decisionChanged') {
      this.open(detail.id, 'stale');
      return;
    }

    this.saving.set('check');
    this.api
      .getReview(detail.id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(null)),
      )
      .subscribe({
        next: (current) => {
          const sameVersion =
            current.id === detail.id &&
            current.revision === detail.revision &&
            current.catUpdatedAt === detail.catUpdatedAt;
          this.decisionCheck.set(sameVersion ? 'decisionPending' : 'decisionChanged');
          this.focusAfterRender(
            () =>
              this.reviewForm()?.nativeElement.querySelector<HTMLElement>(
                '[data-decision-status]',
              ) ?? undefined,
          );
        },
        error: (error: unknown) => {
          this.saving.set(null);
          if (
            error instanceof HttpErrorResponse &&
            (error.status === 404 || error.status === 409)
          ) {
            this.closeUnavailable();
          } else {
            this.decisionCheck.set('decisionCheckFailed');
            this.focusAfterRender(
              () =>
                this.reviewForm()?.nativeElement.querySelector<HTMLElement>(
                  '[data-check-decision]',
                ) ?? undefined,
            );
          }
        },
      });
  }

  cancelDismiss(): void {
    this.confirmingDismiss.set(false);
    if (this.actionError() === 'dismissFailed') this.actionError.set(null);
    this.focusAfterRender(() => this.dismissTrigger()?.nativeElement);
  }

  private version(detail: CatIntakeReviewDetail): CatIntakeReviewVersion {
    return {
      expectedCatUpdatedAt: detail.catUpdatedAt,
      expectedReviewRevision: detail.revision,
    };
  }

  private invalidateCatalogChoice(field: CatCatalogSelectionField): boolean {
    const fields = this.selectedFields();
    const value = fields[field];
    if (!value) return false;
    const previous = this.rejectedTextForSelectedValue(field);
    const invalidated: CatalogRejections = {
      [field]: {
        value,
        id: this.catalogSelection()[field] ?? previous?.id,
        ...(field === 'foodDetail'
          ? { varietyBrandId: this.varietyBrandId() ?? previous?.varietyBrandId }
          : {}),
      },
    };
    if (field === 'foodBrand' && fields.foodDetail) {
      invalidated.foodDetail = { value: fields.foodDetail };
    }
    this.catalogRejections.update((rejected) => ({ ...rejected, ...invalidated }));
    this.reconsiderCatalogText(field);
    const cleared: CatCatalogSelection = { [field]: undefined };
    if (invalidated.foodDetail) cleared.foodDetail = undefined;
    this.catalogSelection.update((selection) => ({ ...selection, ...cleared }));
    if (invalidated.foodDetail) this.varietyBrandId.set(undefined);
    if (field === 'foodBrand' && invalidated.foodDetail) this.omitDependentVariety();
    if (this.adjustment) {
      this.adjustment.catalogSelection = { ...this.adjustment.catalogSelection, ...cleared };
      this.adjustment.catalogTextChoices = this.adjustment.catalogTextChoices.filter(
        (choice) => !invalidated[choice],
      );
      if (invalidated.foodDetail) this.adjustment.varietyBrandId = undefined;
    }
    return true;
  }

  retryCatalog(): void {
    const failed = this.catalogIssues().filter(
      (field) => this.catalogRefreshState(field) === 'failed',
    );
    const profileField = failed.find((field) => field !== 'foodDetail');
    if (profileField) this.refreshCatalog(profileField);
    if (failed.includes('foodDetail')) this.refreshCatalog('foodDetail');
  }

  private refreshCatalog(field: CatCatalogSelectionField): void {
    const refresh = field === 'foodDetail' ? this.varietiesRefresh : this.profileRefresh;
    refresh.set('loading');
    const onResult = (loaded: boolean) => {
      refresh.set(loaded ? 'ready' : 'failed');
      if (!loaded) this.revealFeedback('approve', 'catalogReload');
    };
    const request =
      field === 'foodDetail'
        ? this.profileOptions.refreshVarieties(onResult)
        : this.profileOptions.refreshOptions(onResult);
    this.detailRequests.add(request);
  }

  private revealFeedback(action: ReviewAction, feedback: SaveFeedback): void {
    const form = this.reviewForm()?.nativeElement;
    const control = form?.querySelector(
      action === 'approve' ? 'button[type="submit"]' : '[data-confirm-dismiss]',
    );
    if (!form || !control) return;
    const { left, top, width, height } = control.getBoundingClientRect();
    const target = control.ownerDocument.elementFromPoint?.(left + width / 2, top + height / 2);
    if (!target || !control.parentElement?.contains(target)) return;
    afterNextRender(
      () => {
        const message = form.querySelector(`[data-save-feedback="${feedback}"]`);
        if (!message) return;
        const { left, top, bottom, width } = message.getBoundingClientRect();
        const x = left + width / 2;
        const visible = [top + 1, bottom - 1].every((y) =>
          message.contains(message.ownerDocument.elementFromPoint(x, y)),
        );
        if (visible) return;
        message.scrollIntoView({
          block: 'nearest',
          inline: 'nearest',
          behavior: 'instant',
        });
      },
      { injector: this.injector },
    );
  }

  private save(id: string, action: ReviewAction, request: Observable<void>): void {
    this.saving.set(action);
    this.notice.set(null);
    this.actionError.set(null);
    this.decisionCheck.set(null);
    request
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(null)),
      )
      .subscribe({
        next: () => {
          this.saving.set(null);
          const notice = action === 'approve' ? 'approved' : 'dismissed';
          this.returnToOrigin(notice);
          this.notice.set(notice);
        },
        error: (error: unknown) => {
          this.saving.set(null);
          if (error instanceof HttpErrorResponse && error.status === 409) {
            const code = error.error?.code;
            if (
              code === 'CAT_INTAKE_CATALOG_CHANGED' ||
              (code === 'CAT_CATALOG_SELECTION_CHANGED' && error.error?.reason === 'selectAgain')
            ) {
              const field = catalogSelectionField(error.error?.field);
              if (!field || !this.invalidateCatalogChoice(field)) {
                this.actionError.set('catalogChanged');
                this.revealFeedback('approve', 'approve');
              } else {
                this.refreshCatalog(field);
                if (field === 'foodBrand' && this.catalogRejections().foodDetail) {
                  this.refreshCatalog('foodDetail');
                }
                this.revealFeedback('approve', 'catalog');
              }
              return;
            }
            if (code !== 'CAT_CATALOG_TEXT_CONFIRMATION_REQUIRED') {
              this.open(id, 'stale');
              return;
            }
          }
          if (error instanceof HttpErrorResponse && error.status === 404) {
            this.closeUnavailable();
          } else if (
            (this.practice?.current ?? 'ordinary') === 'ordinary' &&
            (!(error instanceof HttpErrorResponse) ||
              error.status < 400 ||
              error.status === 408 ||
              error.status >= 500)
          ) {
            this.decisionCheck.set('decisionUnconfirmed');
            this.focusAfterRender(
              () =>
                this.reviewForm()?.nativeElement.querySelector<HTMLElement>(
                  '[data-check-decision]',
                ) ?? undefined,
            );
          } else {
            this.actionError.set(action === 'approve' ? 'approveFailed' : 'dismissFailed');
            this.revealFeedback(action, action);
          }
        },
      });
  }

  private updatePhoto(photoId: string, state: ReviewPhotoState): void {
    this.photos.update((photos) =>
      photos.map((photo) => (photo.id === photoId ? { id: photoId, ...state } : photo)),
    );
  }

  private closeUnavailable(): void {
    if (this.preparationStayId()) {
      this.returnToOrigin('unavailable');
      return;
    }
    this.back();
    this.notice.set('unavailable');
  }

  private clearDetail(): void {
    this.actionError.set(null);
    this.decisionCheck.set(null);
    this.catalogRejections.set({});
    this.catalogTextChoices.set([]);
    this.varietyBrandId.set(undefined);
    this.profileRefresh.set(null);
    this.varietiesRefresh.set(null);
    this.detailRequests.unsubscribe();
    this.detailRequests = new Subscription();
    this.adjustment?.photoRetries.unsubscribe();
    this.adjustment = undefined;
    this.discardDialog?.close(false);
    this.discardDialog = undefined;
    this.photoDialog?.close();
    this.photoDialog = undefined;
    for (const photo of this.photos()) {
      if (photo.state === 'loaded') URL.revokeObjectURL(photo.url);
    }
    this.detail.set(null);
    this.photos.set([]);
    this.fields.set([]);
    this.litterDetail.set(undefined);
    this.catalogSelection.set({});
    this.adjusting.set(false);
    this.confirmingDismiss.set(false);
  }
}
