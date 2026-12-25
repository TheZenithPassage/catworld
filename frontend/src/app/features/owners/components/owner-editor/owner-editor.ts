import { fieldErrorMatcher, FormFeedback } from '../../../../shared/forms/form-field-error';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatSuffix, MatError, MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { RouterLink } from '@angular/router';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { createLanguageResetError } from '../../../../core/i18n/language-reset-error';
import { TrimRequiredDirective } from '../../../../shared/forms/trim-required.directive';
import { UiStateComponent } from '../../../../shared/ui-state/ui-state';
import { Owner, UpdateOwnerRequest } from '../../models/owner.model';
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
  private readonly feedback = new FormFeedback();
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
  readonly error = createLanguageResetError(this.i18n.language);
  readonly ownerLoaded = signal(false);
  readonly saveDisabled = computed(
    () => this.loading() || !this.ownerLoaded() || this.submitting(),
  );
  readonly fullNameError = computed(() =>
    this.feedback.attempted() && !this.fullName().trim()
      ? this.text().owners.edit.errors.fullNameRequired
      : null,
  );
  readonly fullNameErrorStateMatcher = fieldErrorMatcher(this.fullNameError);
  readonly primaryPhoneError = computed(() =>
    this.feedback.attempted() && !this.primaryPhone().trim()
      ? this.text().owners.edit.errors.primaryPhoneRequired
      : null,
  );
  readonly primaryPhoneErrorStateMatcher = fieldErrorMatcher(this.primaryPhoneError);
  readonly notesError = computed(() =>
    this.notes().length > 10000 ? this.text().owners.edit.errors.notesTooLong : null,
  );
  readonly notesErrorStateMatcher = fieldErrorMatcher(this.notesError);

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
      error: (e) => {
        this.error.set(this.apiMessage(e, this.text().owners.edit.errors.loadFailed));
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
    this.error.set(null);
    if (!this.feedback.validate(this.fullNameError, this.primaryPhoneError, this.notesError))
      return;

    const request: UpdateOwnerRequest = {
      fullName: this.fullName().trim(),
      deceased: this.deceased(),
      address: this.optional(this.address()),
      primaryPhone: this.primaryPhone().trim(),
      secondaryPhone: this.optional(this.secondaryPhone()),
      secondaryPhoneName: this.optional(this.secondaryPhoneName()),
      instagram: this.optional(this.instagram()),
      facebook: this.optional(this.facebook()),
      notes: this.optional(this.notes()),
    };
    this.setSubmitting(true);
    this.api.updateOwner(this.entityId(), request).subscribe({
      next: (o) => {
        this.setSubmitting(false);
        this.saved.emit(o);
      },
      error: (e) => {
        this.feedback.revealFirstError();
        this.error.set(this.apiMessage(e, this.text().owners.edit.errors.updateFailed));
        this.setSubmitting(false);
      },
    });
  }
  private setSubmitting(value: boolean): void {
    this.submitting.set(value);
    this.submittingChanged.emit(value);
  }
  private setValues(o: Owner): void {
    this.feedback.report(null);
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
  private optional(v: string): string | null {
    return v.trim() || null;
  }
  private apiMessage(e: unknown, fallback: string): string {
    if (!(e instanceof HttpErrorResponse)) return fallback;
    const b: unknown = e.error;
    if (this.isValidationMap(b)) {
      const messages = Object.keys(b).flatMap((field) =>
        field === 'fullName'
          ? [this.text().owners.edit.errors.fullNameRequired]
          : field === 'primaryPhone'
            ? [this.text().owners.edit.errors.primaryPhoneRequired]
            : [],
      );
      return [...new Set(messages)].join('. ') || fallback;
    }
    return fallback;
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
