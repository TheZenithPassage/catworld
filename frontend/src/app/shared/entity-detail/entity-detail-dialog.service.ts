import { Location } from '@angular/common';
import { DestroyRef, effect, inject, Injectable, untracked } from '@angular/core';
import { MatDialog, MatDialogState } from '@angular/material/dialog';
import { Observable, Subject } from 'rxjs';
import { AuthSessionService } from '../../core/auth/auth-session.service';
import { EntityDetailDialog } from './entity-detail-dialog';
import { EntityDetailUpdate, EntityReference } from './entity-reference';

export const ENTITY_DETAIL_DIALOG_WIDTH = 'min(52rem, calc(100vw - 2rem))';
@Injectable({ providedIn: 'root' })
export class EntityDetailDialogService {
  private readonly dialog = inject(MatDialog);
  private readonly authSession = inject(AuthSessionService);
  private readonly location = inject(Location);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    let hadSession = this.authSession.authenticated() !== null;
    effect(() => {
      const authenticated = this.authSession.authenticated() !== null;
      if (hadSession && !authenticated) {
        untracked(() => {
          for (const ref of this.dialog.openDialogs) {
            if (
              ref.componentInstance instanceof EntityDetailDialog &&
              ref.getState() === MatDialogState.OPEN
            ) {
              ref.componentInstance.closeImmediately();
            }
          }
        });
      }
      hadSession = authenticated;
    });
  }

  open(reference: EntityReference, practice = false): Observable<EntityDetailUpdate> {
    const updates = new Subject<EntityDetailUpdate>();
    const ref = this.dialog.open(EntityDetailDialog, {
      data: practice ? { ...reference, practice } : reference,
      panelClass: 'cw-full-dialog',
      width: ENTITY_DETAIL_DIALOG_WIDTH,
      maxWidth: 'calc(100vw - 2rem)',
      maxHeight: 'calc(100dvh - 2rem)',
      autoFocus: 'dialog',
      disableClose: practice,
      // The Router guard handles popstate for draft editors and nested previews.
      closeOnNavigation: false,
      closePredicate: (_result, _config, component) =>
        this.destroyRef.destroyed ||
        !(component instanceof EntityDetailDialog) ||
        component.allowClose(),
    });
    ref.componentInstance.entityUpdated.subscribe((update) => updates.next(update));
    const locationChanges = practice
      ? undefined
      : this.location.subscribe(() => {
          if (
            ref.getState() === MatDialogState.OPEN &&
            !ref.componentInstance.catEditor() &&
            !ref.componentInstance.stayEditor() &&
            !ref.componentInstance.hasMemoriesDialog()
          ) {
            ref.componentInstance.closeImmediately();
          }
        });
    ref.afterClosed().subscribe(() => {
      locationChanges?.unsubscribe();
      updates.complete();
    });
    return updates.asObservable();
  }

  closePracticeDialogs(): void {
    for (const ref of this.dialog.openDialogs) {
      if (
        ref.componentInstance instanceof EntityDetailDialog &&
        ref.componentInstance.practice &&
        ref.getState() === MatDialogState.OPEN
      ) {
        ref.componentInstance.closeImmediately();
      }
    }
  }

  confirmCatDraftNavigation(destination: string): boolean | Observable<boolean> {
    if (!this.authSession.authenticated()) return true;
    for (const ref of this.dialog.openDialogs) {
      if (
        !(ref.componentInstance instanceof EntityDetailDialog) ||
        ref.getState() !== MatDialogState.OPEN
      )
        continue;
      const detail = ref.componentInstance;
      if (detail.hasMemoriesDialog()) return detail.confirmMemoryNavigation();
      if (detail.catEditor() || detail.stayEditor())
        return detail.confirmDraftNavigation(destination);
    }
    return true;
  }
}
