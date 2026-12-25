import { computed, Signal } from '@angular/core';
import { ProfileFeedback } from '../../../shared/forms/profile-feedback';
import { CreateVetRequest } from '../models/vet.model';

type Field = keyof CreateVetRequest;

export class VetFormFeedback extends ProfileFeedback<Field> {
  constructor(
    private readonly draft: Record<Field, Signal<string>>,
    private readonly mode: 'create' | 'edit',
  ) {
    super();
  }

  protected readonly labels = () => this.text().vets.form;
  private readonly errors = () => this.text().vets[this.mode].errors;
  readonly request = computed<CreateVetRequest>(() => ({
    name: this.draft.name().trim(),
    address: this.draft.address().trim() || null,
    phoneNumber: this.draft.phoneNumber().trim() || null,
    registrationNumber: this.draft.registrationNumber().trim() || null,
    notes: this.draft.notes().trim() || null,
  }));

  readonly fields = {
    name: this.field('name', 100, { required: () => this.errors().nameRequired }),
    address: this.field('address', 100),
    phoneNumber: this.field('phoneNumber', 20),
    registrationNumber: this.field('registrationNumber', 100, {
      tooLong: () => this.errors().registrationNumberTooLong,
    }),
    notes: this.field('notes', 10000, { tooLong: () => this.errors().notesTooLong }),
  };
}
