import {
  fieldErrorMatcher,
  FormFeedback,
  formFieldError,
} from '../../../../shared/forms/form-field-error';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatSuffix, MatError, MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { ActivatedRoute, Router } from '@angular/router';

import { I18nService } from '../../../../core/i18n/i18n.service';
import { CREATION_FLOW_QUERY_PARAM } from '../../../../core/creation-flow/creation-flow.models';
import { CreationFlowService } from '../../../../core/creation-flow/creation-flow.service';
import { createLanguageResetError } from '../../../../core/i18n/language-reset-error';
import { TrimRequiredDirective } from '../../../../shared/forms/trim-required.directive';
import { UiStateComponent } from '../../../../shared/ui-state/ui-state';
import { CreateVetRequest } from '../../models/vet.model';
import { VetApiService } from '../../services/vet-api.service';

import { SectionHelp } from '../../../../shared/guidance/section-help';
import { ContextHelp } from '../../../../shared/guidance/context-help';

@Component({
  selector: 'app-vet-create-page',
  imports: [
    SectionHelp,
    ContextHelp,
    FormsModule,
    MatButton,
    MatError,
    MatFormField,
    MatSuffix,
    MatInput,
    MatLabel,
    TrimRequiredDirective,
    UiStateComponent,
  ],
  templateUrl: './vet-create-page.html',
  styleUrl: './vet-create-page.scss',
})
export class VetCreatePage {
  private readonly feedback = new FormFeedback();
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly vetApiService = inject(VetApiService);
  private readonly i18nService = inject(I18nService);
  private readonly creationFlow = inject(CreationFlowService);

  readonly text = this.i18nService.text;

  readonly name = signal('');
  readonly address = signal('');
  readonly phoneNumber = signal('');
  readonly registrationNumber = signal('');
  readonly notes = signal('');

  readonly submitting = signal(false);
  readonly error = createLanguageResetError(this.i18nService.language);
  readonly nameError = computed(() =>
    this.feedback.attempted() && !this.name().trim()
      ? this.text().vets.create.errors.nameRequired
      : null,
  );
  readonly nameErrorStateMatcher = fieldErrorMatcher(this.nameError);
  readonly registrationNumberError = computed(() =>
    this.feedback.attempted() && this.registrationNumber().trim().length > 100
      ? this.text().vets.create.errors.registrationNumberTooLong
      : null,
  );
  readonly registrationNumberErrorStateMatcher = fieldErrorMatcher(this.registrationNumberError);
  readonly notesError = computed(() =>
    this.notes().length > 10000 ? this.text().vets.create.errors.notesTooLong : null,
  );
  readonly notesErrorStateMatcher = fieldErrorMatcher(this.notesError);

  submit(): void {
    if (this.submitting()) return;
    if (!this.feedback.validate(this.nameError, this.registrationNumberError, this.notesError))
      return;
    this.error.set(null);

    const request: CreateVetRequest = {
      name: this.name().trim(),
      address: this.toNullableString(this.address()),
      phoneNumber: this.toNullableString(this.phoneNumber()),
      registrationNumber: this.toNullableString(this.registrationNumber()),
      notes: this.toNullableString(this.notes()),
    };

    this.submitting.set(true);

    this.vetApiService.createVet(request).subscribe({
      next: (vet) => {
        this.submitting.set(false);
        this.navigateAfterSuccess(vet.id);
      },
      error: (error: unknown) => {
        this.feedback.revealFirstError();
        this.error.set(
          formFieldError(
            error,
            this.text().vets.form,
            this.text().validation,
            this.text().vets.create.errors.createFailed,
          ),
        );
        this.submitting.set(false);
      },
    });
  }

  cancel(): void {
    if (this.submitting()) return;

    const returnTo = this.route.snapshot.queryParamMap.get('returnTo');
    if (returnTo === '/cats/new') {
      const queryParams: Record<string, string> = {};
      const ownerId = this.route.snapshot.queryParamMap.get('ownerId');
      const catReturnTo = this.route.snapshot.queryParamMap.get('catReturnTo');

      if (ownerId) queryParams['ownerId'] = ownerId;
      if (catReturnTo === '/stays/new') queryParams['returnTo'] = catReturnTo;
      this.prepareFlowReturn(queryParams);

      this.router.navigate(['/cats/new'], { queryParams });
      return;
    }

    this.router.navigate(['/vets']);
  }

  private toNullableString(value: string): string | null {
    const trimmedValue = value.trim();

    return trimmedValue || null;
  }

  private navigateAfterSuccess(vetId: string): void {
    const returnTo = this.route.snapshot.queryParamMap.get('returnTo');

    if (returnTo === '/cats/new') {
      const queryParams: Record<string, string> = { vetId };

      const ownerId = this.route.snapshot.queryParamMap.get('ownerId');
      const catReturnTo = this.route.snapshot.queryParamMap.get('catReturnTo');

      if (ownerId) {
        queryParams['ownerId'] = ownerId;
      }

      if (catReturnTo === '/stays/new') {
        queryParams['returnTo'] = catReturnTo;
      }

      this.prepareFlowReturn(queryParams);

      this.router.navigate(['/cats/new'], { queryParams });
      return;
    }

    this.router.navigate(['/vets']);
  }

  private prepareFlowReturn(queryParams: Record<string, string>): void {
    const queryParamMap = this.route.snapshot.queryParamMap;
    if (!queryParamMap.has(CREATION_FLOW_QUERY_PARAM)) return;
    const flowId = queryParamMap.get(CREATION_FLOW_QUERY_PARAM) ?? '';
    queryParams[CREATION_FLOW_QUERY_PARAM] = flowId;
    if (this.creationFlow.has(flowId)) {
      this.creationFlow.expectHop(flowId, '/vets/new', '/cats/new');
    }
  }
}
