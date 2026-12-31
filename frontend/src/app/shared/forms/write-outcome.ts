import { HttpErrorResponse } from '@angular/common/http';

/** A missing or failed response can follow a committed create. */
export function writeOutcomeUnconfirmed(error: unknown): boolean {
  return (
    !(error instanceof HttpErrorResponse) ||
    error.status === 0 ||
    error.status === 408 ||
    error.status >= 500 ||
    (error.status >= 200 && error.status < 300)
  );
}
