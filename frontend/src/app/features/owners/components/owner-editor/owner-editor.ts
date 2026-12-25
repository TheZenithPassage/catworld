import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatSuffix, MatError, MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { RouterLink } from '@angular/router';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TrimRequiredDirective } from '../../../../shared/forms/trim-required.directive';
import { UiStateComponent } from '../../../../shared/ui-state/ui-state';
import { OwnerFormFeedback } from '../owner-form-feedback';
import { Owner } from '../../models/owner.model';
import { OwnerApiService } from '../../services/owner-api.service';

import { SectionHelp } from '../../../../shared/guidance/section-help';
import { ContextHelp } from '../../../../shared/guidance/context-help';

@Component({
  selector: 'app-owner-editor',
  imports: [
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
    TrimRequiredDirective,
    UiStateComponent,
  ],
  templateUrl: '../../pages/owner-edit-page/owner-edit-page.html',
  styleUrl: '../../pages/owner-edit-page/owner-edit-page.scss',
})
export class OwnerEditor {
  private readonly api = inject(OwnerApiService);
  private readonly i18n = inject(I18nService);
  readonly entityId = input.required<string>();
  readonly entity = input<Owner | null>(null);
  readonly routed = input(false);
  readonly saved = output<Owner>();
  readonly cancelled = output<void>();
  readonly submittingChanged = output<boolean>();
  readonly text = this.i18n.text;
  readonly fullName = signal('');
  readonly deceased = signal(false);
  readonly address = signal('');
  readonly primaryPhone = signal('');
  readonly secondaryPhone = signal('');
  readonly secondaryPhoneName = signal('');
  readonly instagram = signal('');
  readonly facebook = signal('');
  readonly notes = signal('');
  readonly loading = signal(false);
  readonly submitting = signal(false);
  readonly ownerLoaded = signal(false);
  readonly saveDisabled = computed(
    () => this.loading() || !this.ownerLoaded() || this.submitting(),
  );
  private readonly feedback = new OwnerFormFeedback(this, 'edit');
  readonly fields = this.feedback.fields;
  readonly error = this.feedback.operationError;

  constructor() {
    effect(() => {
      const entity = this.entity();
      entity ? this.setValues(entity) : this.loadOwner();
    });
  }
  loadOwner(): void {
    this.error.set(null);
    this.ownerLoaded.set(false);
    if (!this.entityId()) {
      this.error.set(this.text().owners.edit.errors.ownerIdMissing);
      return;
    }
    this.loading.set(true);
    this.api.getOwnerById(this.entityId()).subscribe({
      next: (o) => {
        this.setValues(o);
        this.loading.set(false);
      },
      error: () => {
        this.error.set(this.text().owners.edit.errors.loadFailed);
        this.loading.set(false);
      },
    });
  }
  submit(): void {
    if (this.submitting()) return;
    if (!this.entityId()) {
      this.error.set(this.text().owners.edit.errors.ownerIdMissing);
      this.feedback.revealFirstError();
      return;
    }
    if (!this.feedback.validateDraft()) return;

    const request = { ...this.feedback.request(), deceased: this.deceased() };
    this.setSubmitting(true);
    this.api.updateOwner(this.entityId(), request).subscribe({
      next: (o) => {
        this.setSubmitting(false);
        this.saved.emit(o);
      },
      error: (e) => {
        this.feedback.saveFailure(e, request, this.text().owners.edit.errors.updateFailed);
        this.setSubmitting(false);
      },
    });
  }
  private setSubmitting(value: boolean): void {
    this.submitting.set(value);
    this.submittingChanged.emit(value);
  }
  private setValues(o: Owner): void {
    this.feedback.reset();
    this.fullName.set(o.fullName);
    this.deceased.set(o.deceased ?? false);
    this.address.set(o.address ?? '');
    this.primaryPhone.set(o.primaryPhone);
    this.secondaryPhone.set(o.secondaryPhone ?? '');
    this.secondaryPhoneName.set(o.secondaryPhoneName ?? '');
    this.instagram.set(o.instagram ?? '');
    this.facebook.set(o.facebook ?? '');
    this.notes.set(o.notes ?? '');
    this.ownerLoaded.set(true);
  }
}
