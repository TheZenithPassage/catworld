import { TemporalPicker } from '../../../../shared/temporal-picker/temporal-picker';
import type { IncompleteTemporalDraft } from '../../../../shared/temporal-picker/temporal-segments';
import { HelpTarget } from '../../../../shared/guidance/guidance';
import { StayTip } from '../../../../shared/guidance/stay-tip';
import { FormFeedback, formFieldError } from '../../../../shared/forms/form-field-error';
import {
  AfterViewInit,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
  ViewChild,
  viewChildren,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { ErrorStateMatcher } from '@angular/material/core';
import { MatSuffix, MatError, MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { ActivatedRoute, Router } from '@angular/router';
import { finalize } from 'rxjs';

import { I18nService } from '../../../../core/i18n/i18n.service';
import { CREATION_FLOW_QUERY_PARAM } from '../../../../core/creation-flow/creation-flow.models';
import { CreationFlowService } from '../../../../core/creation-flow/creation-flow.service';
import { createLanguageResetError } from '../../../../core/i18n/language-reset-error';
import { TrimRequiredDirective } from '../../../../shared/forms/trim-required.directive';
import { EntityLookupState } from '../../../../shared/entity-lookup/entity-lookup.models';
import {
  OwnerLookupAdapter,
  VetLookupAdapter,
} from '../../../../shared/entity-lookup/domain-lookup.adapters';
import { RemoteEntitySelector } from '../../../../shared/entity-lookup/remote-entity-selector';
import { UiStateComponent } from '../../../../shared/ui-state/ui-state';
import { OwnerLookup } from '../../../owners/models/owner.model';
import { VetLookup } from '../../../vets/models/vet.model';
import {
  CAT_COAT_LENGTHS,
  CatCatalogSelection,
  CatCatalogSelectionField,
  CatLitterPreference,
  CreateCatRequest,
  Sex,
} from '../../models/cat.model';
import { CatProfileOptionField } from '../../../../shared/cat-profile-options/cat-profile-option-field';
import { CatalogTextConfirmation } from '../../../../shared/cat-profile-options/catalog-text-confirmation';
import {
  catalogOptionKey,
  CatProfileOptionsService,
  matchingFoodBrandId,
} from '../../../../shared/cat-profile-options/cat-profile-options.service';
import { catLitterRequest } from '../../utils/cat-litter-label';
import { catCatalogSelectionRequest } from '../../utils/cat-catalog-selection';
import { CatBirthField, parseBirthYear } from '../../components/cat-birth-field/cat-birth-field';
import { CatApiService } from '../../services/cat-api.service';
import { catPhotoErrorMessage } from '../../utils/cat-photo-error';
import { CatPhotoInput } from '../../components/cat-photo-input/cat-photo-input';
import { CatCareFields } from '../../components/cat-care-fields/cat-care-fields';
import { CatInformationalPhotoGallery } from '../../components/cat-informational-photos/cat-informational-photo-gallery';
import { catPhotoRequestError } from '../../utils/cat-photo-file';

import { SectionHelp } from '../../../../shared/guidance/section-help';
import { ContextHelp } from '../../../../shared/guidance/context-help';

@Component({
  selector: 'app-cat-create-page',
  imports: [
    TemporalPicker,
    SectionHelp,
    ContextHelp,
    StayTip,
    HelpTarget,
    FormsModule,
    MatButton,
    MatError,
    MatFormField,
    MatSuffix,
    MatInput,
    MatLabel,
    TrimRequiredDirective,
    RemoteEntitySelector,
    UiStateComponent,
    CatPhotoInput,
    CatInformationalPhotoGallery,
    CatCareFields,
    CatBirthField,
    CatProfileOptionField,
  ],
  templateUrl: './cat-create-page.html',
  styleUrl: './cat-create-page.scss',
})
export class CatCreatePage implements AfterViewInit {
  private readonly feedback = new FormFeedback();
  @ViewChild(CatPhotoInput) private photoInput?: CatPhotoInput;
  @ViewChild(CatInformationalPhotoGallery) private gallery?: CatInformationalPhotoGallery;
  @ViewChild('ownerSelector') private ownerSelector?: RemoteEntitySelector<OwnerLookup>;
  @ViewChild('vetSelector') private vetSelector?: RemoteEntitySelector<VetLookup>;
  private readonly catApiService = inject(CatApiService);
  private readonly profileOptions = inject(CatProfileOptionsService);
  private readonly catalogTextConfirmation = inject(CatalogTextConfirmation);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly i18nService = inject(I18nService);
  private readonly creationFlow = inject(CreationFlowService);

  readonly text = this.i18nService.text;

  readonly ownerLookup = inject(OwnerLookupAdapter);
  readonly vetLookup = inject(VetLookupAdapter);

  readonly name = signal('');
  readonly birthDate = signal('');
  readonly birthYear = signal('');
  readonly yearOnly = signal(false);
  readonly sex = signal<Sex | ''>('');
  readonly ownerId = signal('');
  readonly vetId = signal('');
  readonly vetRawContentPresent = signal(false);
  private pendingCommittedOwnerId = '';
  private pendingCommittedVetId = '';

  readonly breed = signal('');
  readonly coat = signal('');
  readonly color = signal('');
  readonly foodBrand = signal('');
  readonly foodDetail = signal('');
  readonly catalogSelection = signal<CatCatalogSelection>({});
  readonly foodBrandId = computed(
    () =>
      this.catalogSelection().foodBrand ??
      matchingFoodBrandId(this.profileOptions.catalog()?.foodBrand, this.foodBrand()),
  );
  readonly coatLengths = CAT_COAT_LENGTHS;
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
  protected readonly lastRabiesDateDraft = signal<IncompleteTemporalDraft | undefined>(undefined);

  readonly submitting = signal(false);
  readonly error = createLanguageResetError(this.i18nService.language);
  readonly nameError = createLanguageResetError(this.i18nService.language);
  readonly birthDateError = createLanguageResetError(this.i18nService.language);
  readonly sexError = createLanguageResetError(this.i18nService.language);
  readonly notesError = createLanguageResetError(this.i18nService.language);
  readonly careInstructionsError = createLanguageResetError(this.i18nService.language);
  readonly careInstructionsErrorStateMatcher: ErrorStateMatcher = {
    isErrorState: () => this.careInstructionsError() !== null,
  };
  readonly notesErrorStateMatcher: ErrorStateMatcher = {
    isErrorState: () => this.notesError() !== null,
  };

  setCatalogSelection(field: CatCatalogSelectionField, id?: string): void {
    this.catalogSelection.update((current) => ({ ...current, [field]: id }));
  }

  changeFoodBrand(value: string): void {
    const previous = this.foodBrand();
    this.foodBrand.set(value);
    if (catalogOptionKey(value) !== catalogOptionKey(previous)) {
      this.foodDetail.set('');
      this.setCatalogSelection('foodDetail');
    }
  }

  updateCareInstructions(value: string): void {
    this.careInstructions.set(value);
    this.careInstructionsError.set(
      value.trim().length > 2000 ? this.text().cats.form.careInstructionsTooLong : null,
    );
  }

  updateNotes(value: string): void {
    this.notes.set(value);
    this.notesError.set(value.length > 10000 ? this.text().cats.create.errors.notesTooLong : null);
  }
  ngAfterViewInit(): void {
    const queryParamMap = this.route.snapshot.queryParamMap;
    const flowId = queryParamMap.get(CREATION_FLOW_QUERY_PARAM);
    const hasFlowMarker = queryParamMap.has(CREATION_FLOW_QUERY_PARAM);
    const hasMatchingFlow = this.creationFlow.has(flowId);
    const draft = hasMatchingFlow ? this.creationFlow.consumeCat(flowId) : null;
    if (draft) {
      this.name.set(draft.name);
      this.birthDate.set(draft.birthDate);
      this.birthYear.set(draft.birthYear ?? '');
      this.yearOnly.set(draft.yearOnly ?? false);
      this.sex.set(draft.sex);
      this.breed.set(draft.breed);
      this.coat.set(draft.coat);
      this.color.set(draft.color);
      this.foodBrand.set(draft.foodBrand);
      this.foodDetail.set(draft.foodDetail ?? '');
      this.catalogSelection.set(draft.catalogSelection ?? {});
      this.litterBrand.set(draft.litterBrand);
      this.litterPreference.set(draft.litterPreference);
      this.personality.set(draft.personality);
      this.careInstructions.set(draft.careInstructions ?? '');
      this.notes.set(draft.notes);
      this.lastInternalDewormerName.set(draft.lastInternalDewormerName);
      this.lastInternalDewormingDate.set(draft.lastInternalDewormingDate);
      this.lastExternalDewormerName.set(draft.lastExternalDewormerName);
      this.lastExternalDewormingDate.set(draft.lastExternalDewormingDate);
      this.lastTripleFelineDate.set(draft.lastTripleFelineDate);
      this.lastRabiesDate.set(draft.lastRabiesDate);
      this.lastRabiesDateDraft.set(draft.lastRabiesDateDraft);
      const returnedOwnerId = this.route.snapshot.queryParamMap.get('ownerId');
      const returnedVetId = this.route.snapshot.queryParamMap.get('vetId');
      const ownerId = returnedOwnerId || draft.ownerId;
      const vetId = returnedVetId || draft.vetId;
      if (ownerId) this.resolveCommittedOwnerId(ownerId);
      if (vetId) this.resolveCommittedVetId(vetId);
      if (draft.photo) this.photoInput?.restore(draft.photo);
      for (const file of draft.informationalPhotos ?? []) this.gallery?.stage(file);
      return;
    }
    if (!hasFlowMarker) {
      const ownerId = queryParamMap.get('ownerId');
      const vetId = queryParamMap.get('vetId');
      if (ownerId) this.resolveCommittedOwnerId(ownerId);
      if (vetId) this.resolveCommittedVetId(vetId);
    } else if (hasMatchingFlow) {
      const ownerId = queryParamMap.get('ownerId');
      if (ownerId) this.resolveCommittedOwnerId(ownerId);
      if (this.creationFlow.root(flowId) === 'cat') {
        const vetId = queryParamMap.get('vetId');
        if (vetId) this.resolveCommittedVetId(vetId);
      }
    }
  }

  ownerChanged(state: EntityLookupState<OwnerLookup>): void {
    this.ownerId.set(state.selectedId ?? '');
    this.pendingCommittedOwnerId = state.selectedId ?? '';
  }

  vetChanged(state: EntityLookupState<VetLookup>): void {
    this.vetId.set(state.selectedId ?? '');
    this.pendingCommittedVetId = state.selectedId ?? '';
    this.vetRawContentPresent.set(state.rawContentPresent);
  }

  private readonly healthDates = viewChildren(TemporalPicker);
  submit(): void {
    if (this.submitting()) return;
    this.error.set(null);
    this.feedback.revealFirstError();
    this.clearValidationErrors();
    if (this.photoInput && !this.photoInput.valid()) return;

    if (!this.name().trim()) {
      this.nameError.set(this.text().cats.create.errors.nameRequired);
      return;
    }

    const birthYear = this.yearOnly() ? parseBirthYear(this.birthYear()) : null;
    if (this.yearOnly() && birthYear === null) {
      this.birthDateError.set(this.text().cats.form.birthYearInvalid);
      return;
    }
    if (!this.yearOnly() && !this.birthDate()) {
      this.birthDateError.set(this.text().cats.create.errors.birthDateRequired);
      return;
    }

    if (!this.sex()) {
      this.sexError.set(this.text().cats.create.errors.sexRequired);
      return;
    }
    if (this.healthDates().some((control) => control.badInput)) return;
    if (this.notes().length > 10000) {
      this.notesError.set(this.text().cats.create.errors.notesTooLong);
      return;
    }

    const careInstructions = this.careInstructions().trim();
    if (careInstructions.length > 2000) {
      this.careInstructionsError.set(this.text().cats.form.careInstructionsTooLong);
      return;
    }

    this.ownerSelector?.markSubmitted();
    this.vetSelector?.markSubmitted();
    if (!this.ownerId() || (this.vetRawContentPresent() && !this.vetId())) return;

    const foodDetail = this.toNullableString(this.foodDetail());
    const request: CreateCatRequest = {
      name: this.name().trim(),
      birthDate: this.yearOnly() ? null : this.birthDate(),
      ...(birthYear === null ? {} : { birthYear }),
      sex: this.sex() as Sex,
      breed: this.toNullableString(this.breed()),
      coat: this.toNullableString(this.coat()),
      color: this.toNullableString(this.color()),
      foodBrand: this.toNullableString(this.foodBrand()),
      ...(foodDetail ? { foodDetail } : {}),
      ...catCatalogSelectionRequest(this.catalogSelection()),
      ...catLitterRequest(this.litterBrand(), this.litterPreference()),
      personality: this.toNullableString(this.personality()),
      ...(careInstructions ? { careInstructions } : {}),
      notes: this.toNullableString(this.notes()),
      lastInternalDewormerName: this.toNullableString(this.lastInternalDewormerName()),
      lastInternalDewormingDate: this.toNullableString(this.lastInternalDewormingDate()),
      lastExternalDewormerName: this.toNullableString(this.lastExternalDewormerName()),
      lastExternalDewormingDate: this.toNullableString(this.lastExternalDewormingDate()),
      lastTripleFelineDate: this.toNullableString(this.lastTripleFelineDate()),
      lastRabiesDate: this.toNullableString(this.lastRabiesDate()),
      ownerId: this.ownerId(),
      vetId: this.toNullableString(this.vetId()),
    };

    const photoMutation = this.photoInput?.mutation();
    const photo = photoMutation?.photo ?? null;
    if (photoMutation?.frame) request.photoFrame = photoMutation.frame;
    const attachments = this.gallery?.files() ?? [];
    const photoError = catPhotoRequestError(photo, attachments);
    if (photoError) {
      this.error.set(this.text().cats.photo.errors[photoError]);
      return;
    }
    this.submitting.set(true);
    this.catalogTextConfirmation
      .save((confirmedCatalogText) =>
        this.catApiService.createCat(
          confirmedCatalogText ? { ...request, confirmedCatalogText } : request,
          photo,
          attachments,
        ),
      )
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.submitting.set(false)),
      )
      .subscribe({
        next: (cat) => {
          this.photoInput?.reset();
          this.gallery?.resetDraft();
          this.navigateAfterSuccess(cat.id, cat.ownerId);
        },
        error: (error: unknown) => {
          this.feedback.revealFirstError();
          this.error.set(
            catPhotoErrorMessage(error, this.text().cats.photo.errors) ??
              formFieldError(
                error,
                this.text().cats.form,
                this.text().validation,
                this.text().cats.create.errors.createFailed,
              ),
          );
        },
      });
  }

  cancel(): void {
    if (this.submitting()) return;

    this.photoInput?.reset();
    this.gallery?.resetDraft();
    const returnTo = this.route.snapshot.queryParamMap.get('returnTo');
    if (returnTo === '/stays/new') {
      const queryParams: Record<string, string> = {};
      const flowId = this.route.snapshot.queryParamMap.get(CREATION_FLOW_QUERY_PARAM);
      const isStayFlow = this.creationFlow.has(flowId) && this.creationFlow.root(flowId) === 'stay';
      if (!isStayFlow) {
        const ownerId = this.currentCommittedOwnerId();
        if (ownerId) queryParams['ownerId'] = ownerId;
      }
      this.prepareFlowReturn('/stays/new', queryParams);
      this.router.navigate(['/stays/new'], {
        queryParams: Object.keys(queryParams).length > 0 ? queryParams : undefined,
      });
      return;
    }
    this.clearRootFlow();
    this.router.navigate(['/cats']);
  }

  private clearValidationErrors(): void {
    this.nameError.set(null);
    this.birthDateError.set(null);
    this.sexError.set(null);
    this.notesError.set(null);
    this.careInstructionsError.set(null);
  }

  getCreateVetQueryParams(): Record<string, string> {
    const queryParams: Record<string, string> = {
      returnTo: '/cats/new',
    };

    const currentOwnerId = this.currentCommittedOwnerId();
    const currentReturnTo = this.route.snapshot.queryParamMap.get('returnTo');

    if (currentOwnerId) {
      queryParams['ownerId'] = currentOwnerId;
    }

    if (currentReturnTo === '/stays/new') {
      queryParams['catReturnTo'] = currentReturnTo;
    }

    return queryParams;
  }

  createRelated(kind: 'owner' | 'vet', event: Event): void {
    event.preventDefault();
    if (this.submitting()) return;
    const existingId = this.route.snapshot.queryParamMap.get(CREATION_FLOW_QUERY_PARAM);
    const flowId = this.creationFlow.has(existingId) ? existingId : this.creationFlow.start('cat');
    this.creationFlow.captureCat(flowId, this.captureDraft());
    const destination = kind === 'owner' ? '/owners/new' : '/vets/new';
    this.creationFlow.expectHop(flowId, '/cats/new', destination);
    const queryParams =
      kind === 'owner' ? this.getCreateOwnerQueryParams() : this.getCreateVetQueryParams();
    queryParams[CREATION_FLOW_QUERY_PARAM] = flowId;
    this.router.navigate([destination], { queryParams });
  }

  getCreateOwnerQueryParams(): Record<string, string> {
    const queryParams: Record<string, string> = {
      returnTo: '/cats/new',
    };

    const currentVetId = this.currentCommittedVetId();
    const currentReturnTo = this.route.snapshot.queryParamMap.get('returnTo');

    if (currentVetId) {
      queryParams['vetId'] = currentVetId;
    }

    if (currentReturnTo === '/stays/new') {
      queryParams['catReturnTo'] = currentReturnTo;
    }

    return queryParams;
  }

  private toNullableString(value: string): string | null {
    const trimmedValue = value.trim();

    return trimmedValue || null;
  }

  private navigateAfterSuccess(catId: string, ownerId: string): void {
    const returnTo = this.route.snapshot.queryParamMap.get('returnTo');

    if (returnTo === '/stays/new') {
      const queryParams: Record<string, string> = { ownerId, catId };
      this.prepareFlowReturn('/stays/new', queryParams);
      this.router.navigate(['/stays/new'], {
        queryParams,
      });
      return;
    }

    this.clearRootFlow();
    this.router.navigate(['/cats']);
  }

  private captureDraft() {
    return {
      name: this.name(),
      birthDate: this.birthDate(),
      birthYear: this.birthYear(),
      yearOnly: this.yearOnly(),
      sex: this.sex(),
      breed: this.breed(),
      coat: this.coat(),
      color: this.color(),
      foodBrand: this.foodBrand(),
      foodDetail: this.foodDetail(),
      catalogSelection: this.catalogSelection(),
      litterBrand: this.litterBrand(),
      litterPreference: this.litterPreference(),
      personality: this.personality(),
      careInstructions: this.careInstructions(),
      notes: this.notes(),
      lastInternalDewormerName: this.lastInternalDewormerName(),
      lastInternalDewormingDate: this.lastInternalDewormingDate(),
      lastExternalDewormerName: this.lastExternalDewormerName(),
      lastExternalDewormingDate: this.lastExternalDewormingDate(),
      lastTripleFelineDate: this.lastTripleFelineDate(),
      lastRabiesDate: this.lastRabiesDate(),
      lastRabiesDateDraft: this.healthDates()
        .find((field) => field.name === 'lastRabiesDate')
        ?.captureIncompleteDraft(),
      ownerId: this.currentCommittedOwnerId(),
      vetId: this.currentCommittedVetId(),
      photo: this.photoInput?.mutation().photo ?? null,
      informationalPhotos: this.gallery?.files() ?? [],
    };
  }

  private resolveCommittedOwnerId(ownerId: string): void {
    this.pendingCommittedOwnerId = ownerId;
    this.ownerSelector?.resolveKnownId(ownerId);
  }

  private resolveCommittedVetId(vetId: string): void {
    this.pendingCommittedVetId = vetId;
    this.vetSelector?.resolveKnownId(vetId);
  }

  private currentCommittedOwnerId(): string {
    return this.ownerId() || (this.ownerSelector?.loading() ? this.pendingCommittedOwnerId : '');
  }

  private currentCommittedVetId(): string {
    return this.vetId() || (this.vetSelector?.loading() ? this.pendingCommittedVetId : '');
  }

  private prepareFlowReturn(destination: string, queryParams: Record<string, string>): void {
    const queryParamMap = this.route.snapshot.queryParamMap;
    if (!queryParamMap.has(CREATION_FLOW_QUERY_PARAM)) return;
    const flowId = queryParamMap.get(CREATION_FLOW_QUERY_PARAM) ?? '';
    if (this.creationFlow.has(flowId) && this.creationFlow.root(flowId) === 'cat') {
      this.creationFlow.clear(flowId);
      return;
    }
    queryParams[CREATION_FLOW_QUERY_PARAM] = flowId;
    if (this.creationFlow.has(flowId)) {
      this.creationFlow.expectHop(flowId, '/cats/new', destination);
    }
  }

  private clearRootFlow(): void {
    const flowId = this.route.snapshot.queryParamMap.get(CREATION_FLOW_QUERY_PARAM);
    if (flowId && this.creationFlow.root(flowId) === 'cat') this.creationFlow.clear(flowId);
  }
}
