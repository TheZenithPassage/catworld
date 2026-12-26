import type { DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { MatDialogRef } from '@angular/material/dialog';
import { takeUntil, tap, type Observable } from 'rxjs';

// The draft belongs to the editor. A decision about the old stay must be made
// again against the refreshed details. These dialogs only confirm a future write.
export function stayConfirmationResult<C, R>(
  dialog: MatDialogRef<C, R>,
  resumed: Observable<void>,
  destroyRef: DestroyRef,
): Observable<R | undefined> {
  const expired = resumed.pipe(tap(() => dialog.close()));
  return dialog.afterClosed().pipe(takeUntil(expired), takeUntilDestroyed(destroyRef));
}
