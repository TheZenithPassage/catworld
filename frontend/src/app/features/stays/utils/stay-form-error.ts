import type { AppTranslations } from '../../../core/i18n/app-translations';
import { formFieldError } from '../../../shared/forms/form-field-error';
import { HttpErrorResponse } from '@angular/common/http';

export function stayWriteOutcomeUnknown(error: unknown): boolean {
  return (
    !(error instanceof HttpErrorResponse) || ![400, 401, 403, 404, 409, 422].includes(error.status)
  );
}

export function stayBookingConflictCatName(error: unknown): string | null {
  const body = error instanceof HttpErrorResponse ? error.error : null;
  return body?.code === 'STAY_DATES_OVERLAP' && typeof body.catName === 'string'
    ? body.catName
    : null;
}

export function stayFormError(error: unknown, fallback: string, text: AppTranslations): string {
  const catName = stayBookingConflictCatName(error);
  const create = text.stays.create;
  if (catName !== null) return create.errors.bookingConflict(catName);
  return formFieldError(
    error,
    { startAt: create.startDateTime, endAt: create.endDateTime, notes: create.notes },
    text.validation,
    fallback,
  );
}
