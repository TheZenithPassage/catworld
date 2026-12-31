import { TemporalPicker } from '../../../../shared/temporal-picker/temporal-picker';
import { CatFormFeedback } from '../cat-form-feedback';
import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  Injector,
  input,
  output,
  signal,
  untracked,
  viewChild,
  ViewChild,
  viewChildren,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatSuffix, MatError, MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { createLanguageResetError } from '../../../../core/i18n/language-reset-error';
import { EntityLookupState } from '../../../../shared/entity-lookup/entity-lookup.models';
import {
  OwnerLookupAdapter,
  VetLookupAdapter,
} from '../../../../shared/entity-lookup/domain-lookup.adapters';
import { RemoteEntitySelector } from '../../../../shared/entity-lookup/remote-entity-selector';
import { TrimRequiredDirective } from '../../../../shared/forms/trim-required.directive';
import { UiStateComponent } from '../../../../shared/ui-state/ui-state';
import { OwnerLookup } from '../../../owners/models/owner.model';
import { VetLookup } from '../../../vets/models/vet.model';
import {
  CAT_COAT_LENGTHS,
  Cat,
  CatCatalogSelection,
  CatCatalogSelectionField,
  CatCatalogText,
  CatLitterPreference,
  Sex,
  UpdateCatRequest,
} from '../../models/cat.model';
import { CatProfileOptionField } from '../../../../shared/cat-profile-options/cat-profile-option-field';
import { CatalogTextConfirmation } from '../../../../shared/cat-profile-options/catalog-text-confirmation';
import {
  catalogOptionKey,
  CatProfileOptionsService,
} from '../../../../shared/cat-profile-options/cat-profile-options.service';
import { catLitterRequest } from '../../utils/cat-litter-label';
import { catCatalogSelectionRequest } from '../../utils/cat-catalog-selection';
import { CatCatalogDraft } from '../../utils/cat-catalog-draft';
import { CatBirthField } from '../cat-birth-field/cat-birth-field';
import { CatApiService } from '../../services/cat-api.service';
import { catPhotoErrorMessage } from '../../utils/cat-photo-error';
import { CatPhotoInput } from '../cat-photo-input/cat-photo-input';
import { CatCareFields } from '../cat-care-fields/cat-care-fields';
import { CatInformationalPhotoGallery } from '../cat-informational-photos/cat-informational-photo-gallery';
import { catPhotoRequestError } from '../../utils/cat-photo-file';

import { SectionHelp } from '../../../../shared/guidance/section-help';
import { ContextHelp } from '../../../../shared/guidance/context-help';

const CATALOG_CONTROL_NAMES = {
  breed: 'breed',
  foodBrand: 'foodBrand',
  foodDetail: 'foodDetail',
  litterDetail: 'litterBrand',
  lastInternalDewormerName: 'lastInternalDewormerName',
  lastExternalDewormerName: 'lastExternalDewormerName',
} satisfies Record<CatCatalogSelectionField, string>;

@Component({
  selector: 'app-cat-editor',
  imports: [
    TemporalPicker,
    SectionHelp,
    ContextHelp,
    FormsModule,
    RouterLink,
    MatButton,
    MatCheckbox,
    MatError,
    MatFormField,
    MatSuffix,
    MatInput,
    MatLabel,
    RemoteEntitySelector,
    TrimRequiredDirective,
    UiStateComponent,
    CatPhotoInput,
    CatInformationalPhotoGallery,
    CatCareFields,
    CatBirthField,
    CatProfileOptionField,
  ],
  templateUrl: '../../pages/cat-edit-page/cat-edit-page.html',
  styleUrl: '../../pages/cat-edit-page/cat-edit-page.scss',
})
export class CatEditor {
  private readonly photoInput = viewChild(CatPhotoInput);
  private readonly gallery = viewChild(CatInformationalPhotoGallery);
  private readonly birthField = viewChild(CatBirthField);
  private readonly healthDates = viewChildren(TemporalPicker);
  private readonly initialDraft = signal<string | null>(null);
  private ownerSelector?: RemoteEntitySelector<OwnerLookup>;
  private vetSelector?: RemoteEntitySelector<VetLookup>;
  private initialCat: Cat | null = null;
  private readonly api = inject(CatApiService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly profileOptions = inject(CatProfileOptionsService);
  private readonly catalogTextConfirmation = inject(CatalogTextConfirmation);
  private readonly i18n = inject(I18nService);
  readonly entityId = input.required<string>();
  readonly entity = input<Cat | null>(null);
  readonly routed = input(false);
  readonly saved = output<Cat>();
  readonly reloaded = output<Cat>();
  readonly cancelled = output<void>();
  readonly submittingChanged = output<boolean>();
  readonly text = this.i18n.text;
  readonly ownerLookup = inject(OwnerLookupAdapter);
  readonly vetLookup = inject(VetLookupAdapter);
  readonly name = signal('');
  readonly deceased = signal(false);
  readonly birthDate = signal('');
  readonly birthYear = signal('');
  readonly yearOnly = signal(false);
  readonly sex = signal<Sex | ''>('');
  readonly ownerId = signal('');
  readonly vetId = signal('');
  readonly vetRawContentPresent = signal(false);
  readonly breed = signal('');
  readonly coat = signal('');
  readonly color = signal('');
  readonly catalogSelection = signal<CatCatalogSelection>({});
  protected readonly catalogDraft = new CatCatalogDraft(this.profileOptions, this.catalogSelection);
  readonly foodBrand = this.catalogDraft.brand;
  readonly foodDetail = this.catalogDraft.detail;
  readonly coatLengths = CAT_COAT_LENGTHS;
  readonly historicalCoat = signal('');
  readonly litterBrand = signal('');
  readonly litterPreference = signal<CatLitterPreference | null | undefined>(undefined);
  readonly personality = signal('');
  readonly careInstructions = signal('');
  readonly notes = signal('');
  readonly lastInternalDewormerName = signal('');
  readonly lastInternalDewormingDate = signal('');
  readonly lastExternalDewormerName = signal('');
  readonly lastExternalDewormingDate = signal('');
  readonly lastTripleFelineDate = signal('');
  readonly lastRabiesDate = signal('');
  readonly loadingData = signal(false);
  readonly submitting = signal(false);
  readonly staleEdit = signal(false);
  readonly formRevision = signal(0);
  readonly error = createLanguageResetError(this.i18n.language);
  readonly catLoaded = signal(false);
  readonly saveDisabled = computed(
    () => this.loadingData() || !this.catLoaded() || this.staleEdit() || this.submitting(),
  );
  readonly hasSavedPhoto = signal(false);
  readonly hasUnsavedChanges = computed(() => {
    const initial = this.initialDraft();
    const gallery = this.gallery();
    const photo = this.photoInput()?.mutation();
    return (
      initial !== null &&
      (this.draftValues() !== initial ||
        this.birthField()?.badInput ||
        this.healthDates().some((control) => control.badInput) ||
        !!photo?.photo ||
        !!photo?.removePhoto ||
        !!photo?.frame ||
        !!gallery?.drafts().length ||
        !!gallery?.removals().length)
    );
  });
  readonly feedback = new CatFormFeedback(this, 'edit', () => this.initialCat?.birthYear ?? null);

  closeGalleryPreview(): boolean {
    return this.gallery()?.closePreview() ?? false;
  }

  setCatalogSelection(field: CatCatalogSelectionField, id?: string): void {
    this.catalogSelection.update((current) => ({ ...current, [field]: id }));
  }

  changeFoodBrand(value: string): void {
    this.catalogDraft.editBrand(value);
  }

  constructor() {
    effect(() => {
      const id = this.entityId();
      const entity = this.entity();
      if (entity?.id === id) {
        if (entity !== this.initialCat) this.setValues(entity);
      } else {
        this.catLoaded.set(false);
        this.loadCat(id);
      }
    });
  }
  @ViewChild('ownerSelector')
  set ownerSelectorInstance(selector: RemoteEntitySelector<OwnerLookup> | undefined) {
    this.ownerSelector = selector;
    const cat = this.initialCat;
    if (cat) selector?.trustInitialValue({ id: cat.ownerId, label: cat.ownerName });
  }
  @ViewChild('vetSelector')
  set vetSelectorInstance(selector: RemoteEntitySelector<VetLookup> | undefined) {
    this.vetSelector = selector;
    const cat = this.initialCat;
    if (cat) {
      selector?.trustInitialValue(
        cat.vetId && cat.vetName ? { id: cat.vetId, label: cat.vetName } : null,
      );
    }
  }
  reloadCat(): void {
    if (this.staleEdit() && !this.loadingData()) this.loadCat(this.entityId(), true);
  }
  private loadCat(id: string, reload = false): void {
    this.error.set(null);
    if (!id) {
      this.error.set(this.text().cats.edit.errors.catIdMissing);
      return;
    }
    this.loadingData.set(true);
    this.api
      .getCatById(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (cat) => {
          if (id !== this.entityId()) return;
          this.setValues(cat);
          this.loadingData.set(false);
          if (reload) {
            this.formRevision.update((revision) => revision + 1);
            this.reloaded.emit(cat);
          }
        },
        error: (e) => {
          if (id !== this.entityId()) return;
          const errors = this.text().cats.edit.errors;
          this.error.set(
            reload ? errors.staleReloadFailed : this.apiMessage(e, errors.loadFormDataFailed),
          );
          this.loadingData.set(false);
          if (reload) this.feedback.revealFirstError();
        },
      });
  }
  submit(): void {
    if (this.submitting() || this.staleEdit() || this.loadingData()) return;
    if (this.catalogDraft.changedField()) {
      this.error.set(this.text().cats.form.catalogSelectionChanged);
      return;
    }
    this.error.set(null);
    if (this.photoInput()?.valid() === false) return;
    if (!this.entityId()) {
      this.error.set(this.text().cats.edit.errors.catIdMissing);
      return;
    }
    const expectedUpdatedAt = this.initialCat?.updatedAt;
    if (!expectedUpdatedAt) {
      this.error.set(this.text().cats.edit.errors.dataNotLoaded);
      return;
    }
    if (!this.feedback.validateDraft()) return;
    if (this.healthDates().some((control) => control.badInput)) {
      this.feedback.revealFirstError();
      return;
    }
    const birthYear = this.feedback.parsedBirthYear();
    const careInstructions = this.careInstructions().trim();

    this.ownerSelector?.markSubmitted();
    this.vetSelector?.markSubmitted();
    if (!this.ownerId() || (this.vetRawContentPresent() && !this.vetId())) {
      this.feedback.revealFirstError();
      return;
    }
    const photoMutation = this.photoInput()?.mutation() ?? { photo: null, removePhoto: false };
    const attachments = this.gallery()?.files() ?? [];
    const photoError = catPhotoRequestError(photoMutation.photo, attachments, true);
    if (photoError) {
      this.error.set(this.text().cats.photo.errors[photoError]);
      return;
    }
    const removedInformationalPhotoIds = this.gallery()?.removals();
    const original = this.initialCat;
    const catalogSelection = catCatalogSelectionRequest(
      this.catalogSelection(),
      this.savedCatalogSelection(original),
    );
    const unavailableCatalogFields = this.catalogDraft.unavailableFields();
    const foodDetail = this.optional(this.foodDetail());
    const foodBrandChanged =
      !!catalogSelection.foodBrandId ||
      catalogOptionKey(this.foodBrand()) !== catalogOptionKey(original?.foodBrand ?? '');
    const request: UpdateCatRequest = {
      expectedUpdatedAt,
      ...(photoMutation.frame ? { photoFrame: photoMutation.frame } : {}),
      ...(removedInformationalPhotoIds?.length ? { removedInformationalPhotoIds } : {}),
      name: this.name().trim(),
      deceased: this.deceased(),
      birthDate: this.yearOnly() ? null : this.birthDate(),
      ...(birthYear === null ? {} : { birthYear }),
      sex: this.sex() as Sex,
      breed: this.storedValue(this.breed(), original?.breed),
      coat: this.storedValue(this.coat(), original?.coat),
      color: this.storedValue(this.color(), original?.color),
      ...(this.foodBrand() !== (original?.foodBrand ?? '') ||
      catalogSelection.foodBrandId ||
      unavailableCatalogFields.includes('foodBrand')
        ? { foodBrand: this.optional(this.foodBrand()) }
        : {}),
      ...(this.foodDetail() !== (original?.foodDetail ?? '') ||
      (foodBrandChanged && foodDetail) ||
      catalogSelection.foodVarietyId ||
      unavailableCatalogFields.includes('foodDetail')
        ? { foodDetail }
        : {}),
      ...catalogSelection,
      ...(unavailableCatalogFields.length ? { unavailableCatalogFields } : {}),
      ...this.litterUpdate(original),
      personality: this.optional(this.personality()),
      ...(this.careInstructions() !== (this.initialCat?.careInstructions ?? '')
        ? { careInstructions: careInstructions || null }
        : {}),
      notes: this.optional(this.notes()),
      lastInternalDewormerName: this.storedValue(
        this.lastInternalDewormerName(),
        original?.lastInternalDewormerName,
      ),
      lastInternalDewormingDate: this.optional(this.lastInternalDewormingDate()),
      lastExternalDewormerName: this.storedValue(
        this.lastExternalDewormerName(),
        original?.lastExternalDewormerName,
      ),
      lastExternalDewormingDate: this.optional(this.lastExternalDewormingDate()),
      lastTripleFelineDate: this.optional(this.lastTripleFelineDate()),
      lastRabiesDate: this.optional(this.lastRabiesDate()),
      ownerId: this.ownerId(),
      vetId: this.optional(this.vetId()),
    };
    const id = this.entityId();
    this.setSubmitting(true);
    this.catalogTextConfirmation
      .save(
        (confirmedCatalogText) =>
          this.api.updateCat(
            id,
            confirmedCatalogText ? { ...request, confirmedCatalogText } : request,
            photoMutation.photo,
            photoMutation.removePhoto,
            attachments,
          ),
        (fields) => this.revealCatalogCorrection(fields),
        (fields) => this.catalogDraft.markRejected(fields),
      )
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (!this.destroyRef.destroyed && this.submitting()) this.setSubmitting(false);
        }),
      )
      .subscribe({
        next: (c) => {
          this.releaseDraftMedia();
          this.initialDraft.set(this.draftValues());
          this.setSubmitting(false);
          this.saved.emit(c);
        },
        error: (e) => {
          this.feedback.revealFirstError();
          if (
            e instanceof HttpErrorResponse &&
            e.status === 409 &&
            e.error?.code === 'CAT_EDIT_STALE'
          ) {
            this.staleEdit.set(true);
          } else if (this.catalogDraft.markChanged(e)) {
            this.error.set(this.text().cats.form.catalogSelectionChanged);
          } else {
            this.error.set(
              catPhotoErrorMessage(e, this.text().cats.photo.errors) ??
                this.apiMessage(e, this.text().cats.edit.errors.updateFailed),
            );
          }
        },
      });
  }

  private revealCatalogCorrection(fields: CatCatalogText): void {
    const catalogFields = Object.keys(CATALOG_CONTROL_NAMES) as CatCatalogSelectionField[];
    const controls = catalogFields
      .filter((field) => fields[field])
      .map((field) => `input[name="${CATALOG_CONTROL_NAMES[field]}"]`);
    if (!controls.length) return;
    const selector = controls.join(', ');
    // ngModel re-enables inputs in a microtask after the submitting state renders.
    afterNextRender(
      () =>
        queueMicrotask(() => {
          if (!this.destroyRef.destroyed && !this.submitting()) this.feedback.report(selector);
        }),
      { injector: this.injector },
    );
  }

  cancel(): void {
    this.cancelled.emit();
  }
  releaseDraftMedia(): void {
    this.photoInput()?.reset();
    this.gallery()?.resetDraft();
  }
  ownerChanged(state: EntityLookupState<OwnerLookup>): void {
    this.ownerId.set(state.selectedId ?? '');
  }
  vetChanged(state: EntityLookupState<VetLookup>): void {
    this.vetId.set(state.selectedId ?? '');
    this.vetRawContentPresent.set(state.rawContentPresent);
  }
  private setSubmitting(value: boolean): void {
    this.submitting.set(value);
    this.submittingChanged.emit(value);
  }
  private setValues(c: Cat): void {
    this.initialCat = c;
    untracked(() => this.releaseDraftMedia());
    this.staleEdit.set(false);
    this.feedback.attempted.set(false);
    this.name.set(c.name);
    this.deceased.set(c.deceased ?? false);
    this.birthDate.set(c.birthDate ?? '');
    this.birthYear.set(c.birthYear?.toString() ?? '');
    this.yearOnly.set(!c.birthDate && c.birthYear != null);
    this.sex.set(c.sex);
    this.ownerId.set(c.ownerId);
    this.vetId.set(c.vetId ?? '');
    this.vetRawContentPresent.set(c.vetId !== null);
    this.breed.set(c.breed ?? '');
    this.coat.set(c.coat ?? '');
    this.historicalCoat.set(
      this.coatLengths.some((length) => length === c.coat) ? '' : (c.coat ?? ''),
    );
    this.color.set(c.color ?? '');
    this.catalogDraft.loadSaved(
      c.foodBrand ?? '',
      c.foodDetail ?? '',
      this.savedCatalogSelection(c),
    );
    this.litterPreference.set(c.litterPreference);
    this.litterBrand.set((c.litterPreference == null ? c.litterBrand : c.litterDetail) ?? '');
    this.personality.set(c.personality ?? '');
    this.careInstructions.set(c.careInstructions ?? '');
    this.notes.set(c.notes ?? '');
    this.lastInternalDewormerName.set(c.lastInternalDewormerName ?? '');
    this.lastInternalDewormingDate.set(c.lastInternalDewormingDate ?? '');
    this.lastExternalDewormerName.set(c.lastExternalDewormerName ?? '');
    this.lastExternalDewormingDate.set(c.lastExternalDewormingDate ?? '');
    this.lastTripleFelineDate.set(c.lastTripleFelineDate ?? '');
    this.lastRabiesDate.set(c.lastRabiesDate ?? '');
    this.hasSavedPhoto.set(c.hasPhoto);
    this.catLoaded.set(true);
    this.ownerSelector?.trustInitialValue({ id: c.ownerId, label: c.ownerName });
    this.vetSelector?.trustInitialValue(
      c.vetId && c.vetName ? { id: c.vetId, label: c.vetName } : null,
    );
    this.initialDraft.set(untracked(() => this.draftValues()));
  }
  private draftValues(): string {
    const catalogIds = Object.entries(this.catalogSelection())
      .filter(([, id]) => !!id)
      .sort(([left], [right]) => left.localeCompare(right));
    return JSON.stringify([
      this.name().trim(),
      this.deceased(),
      this.yearOnly(),
      this.yearOnly() ? this.birthYear() : this.birthDate(),
      this.sex(),
      this.ownerId(),
      this.vetId(),
      this.vetRawContentPresent(),
      this.breed().trim(),
      this.coat().trim(),
      this.color().trim(),
      this.foodBrand().trim(),
      this.foodDetail().trim(),
      catalogIds,
      this.litterPreference(),
      this.litterBrand().trim(),
      this.personality().trim(),
      this.careInstructions().trim(),
      this.notes().trim(),
      this.lastInternalDewormerName().trim(),
      this.lastInternalDewormingDate(),
      this.lastExternalDewormerName().trim(),
      this.lastExternalDewormingDate(),
      this.lastTripleFelineDate(),
      this.lastRabiesDate(),
    ]);
  }
  legacyLitter(): string {
    return this.initialCat?.litterPreference === null ? (this.initialCat.litterBrand ?? '') : '';
  }

  private litterUpdate(original: Cat | null) {
    const preference = this.litterPreference();
    const value = this.litterBrand();
    const originalValue =
      original?.litterPreference == null ? original?.litterBrand : original.litterDetail;
    const selection = this.catalogSelection().litterDetail;
    const newSelection = selection && selection !== original?.catalogOptionIds?.litterDetail;
    if (
      preference !== original?.litterPreference ||
      value !== (originalValue ?? '') ||
      newSelection ||
      this.catalogDraft.unavailableFields().includes('litterDetail')
    ) {
      return catLitterRequest(value, newSelection ? 'OWN' : preference);
    }
    return {};
  }

  private savedCatalogSelection(cat: Cat | null): CatCatalogSelection {
    return {
      breed: cat?.catalogOptionIds?.breed,
      foodBrand: cat?.foodBrandId ?? undefined,
      foodDetail: cat?.catalogOptionIds?.foodDetail,
      litterDetail: cat?.catalogOptionIds?.litterDetail,
      lastInternalDewormerName: cat?.catalogOptionIds?.lastInternalDewormerName,
      lastExternalDewormerName: cat?.catalogOptionIds?.lastExternalDewormerName,
    };
  }
  private storedValue(value: string, saved?: string | null): string | null {
    return value === saved ? saved : this.optional(value);
  }
  private optional(v: string): string | null {
    return v.trim() || null;
  }
  private apiMessage(e: unknown, f: string): string {
    if (!(e instanceof HttpErrorResponse)) return f;
    const b: unknown = e.error;
    if (this.isValidationMap(b)) {
      const errors = this.text().cats.edit.errors;
      const messages = Object.keys(b).flatMap((field) =>
        field === 'name'
          ? [errors.nameRequired]
          : field === 'birthDate'
            ? [errors.birthDateRequired]
            : field === 'sex'
              ? [errors.sexRequired]
              : field === 'ownerId'
                ? [errors.ownerRequired]
                : [],
      );
      return [...new Set(messages)].join('. ') || f;
    }
    return f;
  }
  private isValidationMap(value: unknown): value is Record<string, string> {
    return (
      typeof value === 'object' &&
      value !== null &&
      !Array.isArray(value) &&
      Object.values(value).every((message) => typeof message === 'string')
    );
  }
}
