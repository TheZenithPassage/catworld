import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatSuffix, MatError, MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { RouterLink } from '@angular/router';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TrimRequiredDirective } from '../../../../shared/forms/trim-required.directive';
import { ContactEditReview, contactField } from '../../../../shared/forms/contact-edit-review';
import { EditConflictReview } from '../../../../shared/forms/edit-conflict-review';
import { UiStateComponent } from '../../../../shared/ui-state/ui-state';
import { VetFormFeedback } from '../vet-form-feedback';
import { Vet } from '../../models/vet.model';
import { VetApiService } from '../../services/vet-api.service';

import { SectionHelp } from '../../../../shared/guidance/section-help';
import { ContextHelp } from '../../../../shared/guidance/context-help';

@Component({
  selector: 'app-vet-editor',
  imports: [
    SectionHelp,
    ContextHelp,
    FormsModule,
    RouterLink,
    MatButton,
    MatError,
    MatFormField,
    MatSuffix,
    MatInput,
    MatLabel,
    TrimRequiredDirective,
    EditConflictReview,
    UiStateComponent,
  ],
  templateUrl: '../../pages/vet-edit-page/vet-edit-page.html',
  styleUrl: '../../pages/vet-edit-page/vet-edit-page.scss',
})
export class VetEditor {
  private readonly api = inject(VetApiService);
  private readonly i18n = inject(I18nService);
  readonly entityId = input.required<string>();
  readonly entity = input<Vet | null>(null);
  readonly routed = input(false);
  readonly saved = output<Vet>();
  readonly cancelled = output<void>();
  readonly submittingChanged = output<boolean>();
  readonly text = this.i18n.text;
  readonly name = signal('');
  readonly address = signal('');
  readonly phoneNumber = signal('');
  readonly registrationNumber = signal('');
  readonly notes = signal('');
  readonly loading = signal(false);
  readonly submitting = signal(false);
  private readonly labels = () => this.text().vets.form;
  readonly review = new ContactEditReview<Vet>(
    [
      contactField(
        () => this.labels().name,
        this.name,
        (v: Vet) => v.name,
      ),
      contactField(
        () => this.labels().address,
        this.address,
        (v: Vet) => v.address ?? '',
      ),
      contactField(
        () => this.labels().phoneNumber,
        this.phoneNumber,
        (v: Vet) => v.phoneNumber ?? '',
      ),
      contactField(
        () => this.labels().registrationNumber,
        this.registrationNumber,
        (v: Vet) => v.registrationNumber ?? '',
      ),
      contactField(
        () => this.labels().notes,
        this.notes,
        (v: Vet) => v.notes ?? '',
      ),
    ],
    (id) => this.api.getVetById(id),
  );
  readonly vetLoaded = computed(() => this.review.version() !== undefined);
  readonly saveDisabled = computed(
    () => this.loading() || !this.vetLoaded() || this.submitting() || this.review.blocked(),
  );
  private readonly feedback = new VetFormFeedback(this, 'edit');
  readonly fields = this.feedback.fields;
  readonly error = this.feedback.operationError;

  constructor() {
    effect(() => {
      const entity = this.entity();
      entity ? this.setValues(entity) : this.loadVet();
    });
  }
  loadVet(): void {
    this.error.set(null);
    this.review.setInitial(null);
    if (!this.entityId()) {
      this.error.set(this.text().vets.edit.errors.vetIdMissing);
      return;
    }
    this.loading.set(true);
    this.api.getVetById(this.entityId()).subscribe({
      next: (v) => {
        this.setValues(v);
        this.loading.set(false);
      },
      error: () => {
        this.error.set(this.text().vets.edit.errors.loadFailed);
        this.loading.set(false);
      },
    });
  }
  submit(): void {
    if (this.submitting() || this.review.blocked()) return;
    if (!this.entityId()) {
      this.error.set(this.text().vets.edit.errors.vetIdMissing);
      this.feedback.revealFirstError();
      return;
    }
    const expectedEditVersion = this.review.version();
    if (expectedEditVersion === undefined || this.loading()) return;
    if (!this.feedback.validateDraft()) return;

    const request = { ...this.feedback.request(), expectedEditVersion };
    this.setSubmitting(true);
    this.api.updateVet(this.entityId(), request).subscribe({
      next: (v) => {
        this.setSubmitting(false);
        this.saved.emit(v);
      },
      error: (e) => {
        if (!this.review.handleSaveFailure(e)) {
          this.feedback.saveFailure(e, request, this.text().vets.edit.errors.updateFailed);
        }
        this.setSubmitting(false);
      },
    });
  }
  private setSubmitting(value: boolean): void {
    this.submitting.set(value);
    this.submittingChanged.emit(value);
  }
  private setValues(v: Vet): void {
    this.feedback.reset();
    this.review.setInitial(v);
  }
}
