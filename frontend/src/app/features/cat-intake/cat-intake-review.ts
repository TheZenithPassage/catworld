import { SectionHelp } from '../../shared/guidance/section-help';
import { HelpTarget } from '../../shared/guidance/guidance';
import type { CatPhotoFrame } from '../cats/models/cat.model';
import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  DestroyRef,
  TemplateRef,
  computed,
  inject,
  signal,
  viewChildren,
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
import { distinctUntilChanged, finalize, map, Observable, Subscription } from 'rxjs';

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
import { calendarReturnUrl } from '../stays/utils/stay-return-url';
import { CatIntakeApi } from './cat-intake-api';
import { catIntakeFieldLabel } from './cat-intake-field-label';
import {
  CAT_INTAKE_FIELDS,
  CatIntakeApproval,
  CatIntakeField,
  CatIntakeFieldKey,
  CatIntakeFields,
  CatIntakeReviewDetail,
  CatIntakeReviewField,
  CatIntakeReviewItem,
  CatIntakeReviewVersion,
} from './cat-intake-models';

type Decision = 'apply' | 'keep' | 'unresolved';
type ReviewAction = 'approve' | 'dismiss';

interface ReviewField {
  field: CatIntakeField;
  value: string;
  conflict: boolean;
  decision: Decision;
}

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
  private readonly profileOptions = inject(CatProfileOptionsService);
  private readonly catalogTextConfirmation = inject(CatalogTextConfirmation);
  private readonly i18n = inject(I18nService);
  private readonly businessTime = inject(BusinessTimeService);
  private readonly dialog = inject(MatDialog);
  private readonly details = inject(EntityDetailDialogService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dateEditors = viewChildren(TemporalPicker);
  private readonly queryParams = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });
  private detailRequests = new Subscription();
  private photoDialog?: MatDialogRef<unknown>;
  private adjustment?: AdjustmentSnapshot;
  private discardDialog?: ReturnType<typeof openDiscardChangesDialog>;

  readonly text = this.i18n.text;
  readonly copy = computed(() => CAT_INTAKE_TRANSLATIONS[this.i18n.language()].review);
  readonly catCopy = computed(() => this.i18n.text().cats);
  readonly litterChoice = catLitterChoice;
  readonly litterDetail = signal<string | undefined>(undefined);
  readonly catalogSelection = signal<CatCatalogSelection>({});
  readonly coatLengths = CAT_COAT_LENGTHS;
  readonly returnUrl = computed(() =>
    calendarReturnUrl(this.router, this.queryParams().get('returnUrl')),
  );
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
  readonly selectedId = signal<string | null>(null);
  readonly detail = signal<CatIntakeReviewDetail | null>(null);
  readonly loadingDetail = signal(false);
  readonly detailFailed = signal(false);
  readonly notice = signal<
    | 'approved'
    | 'dismissed'
    | 'approveFailed'
    | 'dismissFailed'
    | 'stale'
    | 'unavailable'
    | 'catalogChanged'
    | null
  >(null);
  readonly saving = signal<ReviewAction | null>(null);
  readonly adjusting = signal(false);
  readonly confirmingDismiss = signal(false);
  readonly fields = signal<ReviewField[]>([]);
  readonly portrait = signal<{ id: string; frame?: CatPhotoFrame } | undefined>(undefined);
  readonly portraitId = computed(() => this.portrait()?.id);
  readonly portraitPosition = computed(() => {
    const frame = this.portrait()?.frame;
    return frame ? frame.frameX + '% ' + frame.frameY + '%' : null;
  });
  readonly photos = signal<ReviewPhoto[]>([]);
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
    if (explicitId || this.retiredOption('foodBrand')) return explicitId;
    return matchingFoodBrandId(brands, selectedBrand);
  });
  readonly foodDetailBrandMismatch = computed(() => {
    const detail = this.detail();
    const selected = this.selectedFields();
    if (
      !detail?.proposedFoodDetailBrand ||
      !selected.foodDetail ||
      this.catalogSelection().foodDetail ||
      this.retiredOption('foodDetail')
    )
      return false;
    return (
      catalogOptionKey(this.foodBrandForApproval()) !==
      catalogOptionKey(detail.proposedFoodDetailBrand)
    );
  });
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
      !this.confirmingDismiss() &&
      !this.emptyApproval() &&
      !this.foodDetailBrandMismatch() &&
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
        if (id) this.open(id);
        else if (this.selectedId()) this.back();
      });
    if (!this.route.snapshot.queryParamMap.get('reviewId')) this.loadPending();
  }

  loadPending(): void {
    this.loading.set(true);
    this.listFailed.set(false);
    this.api
      .listReview()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (items) => {
          this.pending.set(items);
          this.loading.set(false);
        },
        error: () => {
          this.listFailed.set(true);
          this.loading.set(false);
        },
      });
  }

  open(id: string, stale = false): void {
    if (this.saving()) return;
    this.clearDetail();
    this.selectedId.set(id);
    this.notice.set(stale ? 'stale' : null);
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
        },
      }),
    );
  }

  back(): void {
    if (this.saving()) return;
    this.clearDetail();
    this.selectedId.set(null);
    this.notice.set(null);
    this.loadPending();
    if (this.route.snapshot.queryParamMap.has('reviewId')) {
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { reviewId: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    }
  }

  leave(): void {
    if (this.saving() || this.discardDialog) return;
    const adjustment = this.adjustment;
    if (!adjustment || !this.hasAdjustmentChanges(adjustment)) {
      this.returnToOrigin();
      return;
    }
    const dialog = openDiscardChangesDialog(this.dialog);
    this.discardDialog = dialog;
    dialog
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((discard) => {
        if (this.discardDialog === dialog) this.discardDialog = undefined;
        if (discard && this.adjustment === adjustment) this.returnToOrigin();
      });
  }

  private returnToOrigin(): void {
    const url = this.returnUrl();
    if (url) {
      void this.router.navigateByUrl(url, { replaceUrl: true });
    } else {
      this.back();
    }
  }

  setValue(key: CatIntakeFieldKey, value: string): void {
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
    const dialog = openDiscardChangesDialog(this.dialog);
    this.discardDialog = dialog;
    dialog
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((discard) => {
        if (this.discardDialog === dialog) this.discardDialog = undefined;
        if (discard && this.adjustment === snapshot) this.restoreSummary(snapshot);
      });
  }

  private hasAdjustmentChanges(snapshot: AdjustmentSnapshot): boolean {
    const selection = this.catalogSelection();
    return (
      snapshot.birthKey !== this.birthKey() ||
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
    this.catalogSelection.update((selection) => ({ ...selection, [field]: id }));
  }

  retiredOption(key: CatIntakeFieldKey): boolean {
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
    this.updateField(key, { decision });
  }

  private updateField(
    key: CatIntakeFieldKey,
    change: Partial<Pick<ReviewField, 'value' | 'decision'>>,
  ): void {
    const previousBrand = this.foodBrandForApproval();
    this.fields.update((fields) =>
      fields.map((row) => (row.field.key === key ? { ...row, ...change } : row)),
    );
    if (
      key === 'foodBrand' &&
      this.catalogSelection().foodDetail &&
      catalogOptionKey(previousBrand) !== catalogOptionKey(this.foodBrandForApproval())
    ) {
      this.setOptionId('foodDetail');
      this.setValue('foodDetail', this.detail()?.proposed.foodDetail ?? '');
    }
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

  private hasCurrentValue(key: CatIntakeField['key'], current: CatIntakeFields | null): boolean {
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
    const { foodDetail: varietyId, ...selection } = this.catalogSelection();
    const foodVarietyId = fields.foodDetail ? varietyId : undefined;
    const catalogOptionIds = Object.fromEntries(
      Object.entries(selection).filter(
        ([field, id]) => id && fields[field as keyof CatIntakeFields],
      ),
    );
    const approval: CatIntakeApproval = {
      fields,
      photoIds: this.selectedPhotoIds(),
      ...(foodVarietyId ? { foodVarietyId } : {}),
      ...(Object.keys(catalogOptionIds).length ? { catalogOptionIds } : {}),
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

  dismiss(): void {
    const detail = this.detail();
    if (!detail || !this.confirmingDismiss() || this.saving()) return;
    this.save(detail.id, 'dismiss', this.api.dismiss(detail.id, this.version(detail)));
  }

  private version(detail: CatIntakeReviewDetail): CatIntakeReviewVersion {
    return {
      expectedCatUpdatedAt: detail.catUpdatedAt,
      expectedReviewRevision: detail.revision,
    };
  }

  private save(id: string, action: ReviewAction, request: Observable<void>): void {
    this.saving.set(action);
    this.notice.set(null);
    request
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(null)),
      )
      .subscribe({
        next: () => {
          this.saving.set(null);
          this.returnToOrigin();
          this.notice.set(action === 'approve' ? 'approved' : 'dismissed');
        },
        error: (error: unknown) => {
          this.saving.set(null);
          if (error instanceof HttpErrorResponse && error.status === 409) {
            const code = error.error?.code;
            if (code === 'CAT_INTAKE_CATALOG_CHANGED') {
              this.startAdjustments();
              this.profileOptions.load();
              this.profileOptions.loadVarieties();
              this.notice.set('catalogChanged');
              return;
            }
            if (code !== 'CAT_CATALOG_TEXT_CONFIRMATION_REQUIRED') {
              this.open(id, true);
              return;
            }
          }
          if (error instanceof HttpErrorResponse && error.status === 404) {
            this.closeUnavailable();
          } else {
            this.notice.set(action === 'approve' ? 'approveFailed' : 'dismissFailed');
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
    this.back();
    this.notice.set('unavailable');
  }

  private clearDetail(): void {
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
