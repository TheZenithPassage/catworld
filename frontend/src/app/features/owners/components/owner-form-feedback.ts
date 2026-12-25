import { computed, Signal } from '@angular/core';
import { ProfileFeedback } from '../../../shared/forms/profile-feedback';
import { CreateOwnerRequest } from '../models/owner.model';

type Field = keyof CreateOwnerRequest;

export class OwnerFormFeedback extends ProfileFeedback<Field> {
  constructor(
    private readonly draft: Record<Field, Signal<string>>,
    private readonly mode: 'create' | 'edit',
  ) {
    super();
  }

  protected readonly labels = () => this.text().owners.form;
  private readonly errors = () => this.text().owners[this.mode].errors;
  readonly request = computed<CreateOwnerRequest>(() => ({
    fullName: this.draft.fullName().trim(),
    primaryPhone: this.draft.primaryPhone().trim(),
    address: this.draft.address().trim() || null,
    secondaryPhone: this.draft.secondaryPhone().trim() || null,
    secondaryPhoneName: this.draft.secondaryPhoneName().trim() || null,
    instagram: this.draft.instagram().trim() || null,
    facebook: this.draft.facebook().trim() || null,
    notes: this.draft.notes().trim() || null,
  }));

  readonly fields = {
    fullName: this.field('fullName', 100, { required: () => this.errors().fullNameRequired }),
    primaryPhone: this.field('primaryPhone', 20, {
      required: () => this.errors().primaryPhoneRequired,
    }),
    address: this.field('address', 100),
    secondaryPhone: this.field('secondaryPhone', 20),
    secondaryPhoneName: this.field('secondaryPhoneName', 100),
    instagram: this.field('instagram', 100),
    facebook: this.field('facebook', 100),
    notes: this.field('notes', 10000, { tooLong: () => this.errors().notesTooLong }),
  };
}
