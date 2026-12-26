import { computed, inject, signal, Signal } from '@angular/core';
import { I18nService } from '../../../core/i18n/i18n.service';
import { BusinessTimeService } from '../../../core/time/business-time.service';
import { catProfileOptionTextLimit } from '../../../shared/cat-profile-options/cat-profile-options.service';
import { fieldErrorMatcher, FormFeedback } from '../../../shared/forms/form-field-error';

const options = [
  'breed',
  'foodBrand',
  'foodDetail',
  'lastInternalDewormerName',
  'lastExternalDewormerName',
] as const;

type CatDraft = Record<
  | (typeof options)[number]
  | 'name'
  | 'birthDate'
  | 'birthYear'
  | 'sex'
  | 'color'
  | 'personality'
  | 'litterBrand'
  | 'careInstructions'
  | 'notes',
  Signal<string>
> & { yearOnly: Signal<boolean> };

/** Creation and editing use the same draft checks, including when opened in a dialog. */
export class CatFormFeedback extends FormFeedback {
  private readonly text = inject(I18nService).text;
  private readonly businessTime = inject(BusinessTimeService);
  private readonly latestBirthYear = signal<string | null>(null);

  constructor(
    private readonly draft: CatDraft,
    private readonly mode: 'create' | 'edit',
    private readonly storedBirthYear?: () => number | null,
  ) {
    super();
  }

  private lengthError(value: string, label: string, limit: number) {
    return value.trim().length > limit ? this.text().validation.maxLength(label, limit) : null;
  }

  readonly nameError = computed(() =>
    this.attempted() && !this.draft.name().trim()
      ? this.text().cats[this.mode].errors.nameRequired
      : this.lengthError(this.draft.name(), this.text().cats.form.name, 100),
  );
  readonly parsedBirthYear = computed(() => {
    if (!this.draft.yearOnly()) return null;
    const value = this.draft.birthYear();
    const latestYear =
      this.latestBirthYear() ?? this.businessTime.currentLocalDateTime().slice(0, 4);
    const year = Number(value);
    return /^[1-9]\d{3}$/.test(value) && (value <= latestYear || year === this.storedBirthYear?.())
      ? year
      : null;
  });

  readonly birthDateError = computed(() => {
    if (!this.attempted()) return null;
    if (this.draft.yearOnly())
      return this.parsedBirthYear() === null ? this.text().cats.form.birthYearInvalid : null;
    return this.draft.birthDate() ? null : this.text().cats[this.mode].errors.birthDateRequired;
  });
  readonly sexError = computed(() =>
    this.attempted() && !this.draft.sex() ? this.text().cats[this.mode].errors.sexRequired : null,
  );
  readonly colorError = computed(() =>
    this.lengthError(
      this.draft.color(),
      this.text().cats.form.color,
      catProfileOptionTextLimit('color'),
    ),
  );
  readonly personalityError = computed(() =>
    this.lengthError(this.draft.personality(), this.text().cats.form.personality, 255),
  );
  readonly notesError = computed(() =>
    this.draft.notes().length > 10000 ? this.text().cats[this.mode].errors.notesTooLong : null,
  );
  readonly careInstructionsError = computed(() =>
    this.draft.careInstructions().trim().length > 2000
      ? this.text().cats.form.careInstructionsTooLong
      : null,
  );

  // The option controls display their own messages. Check the actual draft
  // before requesting catalog confirmation or saving, even on a direct submit.
  private readonly optionError = computed(() => {
    const labels = this.text().cats.form;
    for (const key of options) {
      const error = this.lengthError(
        this.draft[key](),
        labels[key],
        catProfileOptionTextLimit(key),
      );
      if (error) return error;
    }
    return this.lengthError(
      this.draft.litterBrand(),
      labels.ownLitterDetail,
      catProfileOptionTextLimit('litterDetail'),
    );
  });

  readonly nameMatcher = fieldErrorMatcher(this.nameError);
  readonly sexMatcher = fieldErrorMatcher(this.sexError);
  readonly colorMatcher = fieldErrorMatcher(this.colorError);
  readonly personalityMatcher = fieldErrorMatcher(this.personalityError);
  readonly careInstructionsMatcher = fieldErrorMatcher(this.careInstructionsError);
  readonly notesMatcher = fieldErrorMatcher(this.notesError);

  validateDraft(): boolean {
    if (this.draft.yearOnly()) {
      this.latestBirthYear.set(this.businessTime.currentLocalDateTime().slice(0, 4));
    }
    return this.validate(
      this.nameError,
      this.birthDateError,
      this.sexError,
      this.colorError,
      this.personalityError,
      this.notesError,
      this.careInstructionsError,
      this.optionError,
    );
  }
}
