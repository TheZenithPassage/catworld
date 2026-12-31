import { Component, computed, inject } from '@angular/core';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogRef,
  MatDialogTitle,
} from '@angular/material/dialog';
import { I18nService } from '../../core/i18n/i18n.service';

interface DiscardChangesContext {
  subject?: string;
  title: string;
  message: string;
  stayLabel?: string;
  leaveLabel?: string;
}

@Component({
  selector: 'app-discard-changes-dialog',
  imports: [MatButton, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogTitle],
  template: `
    <h2 mat-dialog-title [class.discard-with-context]="context">
      {{ context?.title ?? text().title }}
    </h2>
    <mat-dialog-content [class.discard-with-context]="context">
      @if (context?.subject; as subject) {
        <p class="discard-subject">{{ subject }}</p>
      }
      {{ context?.message ?? text().message }}
    </mat-dialog-content>
    <mat-dialog-actions align="end" [class.discard-with-context]="context">
      <button class="keep-editing" mat-flat-button type="button" [mat-dialog-close]="false">
        {{ context?.stayLabel ?? text().keepEditing }}
      </button>
      <button class="discard-changes" mat-button type="button" [mat-dialog-close]="true">
        {{ context?.leaveLabel ?? text().discard }}
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    h2[mat-dialog-title] {
      padding-block-end: 0.75rem;
      font-weight: 750;
    }

    mat-dialog-actions {
      flex-wrap: wrap;
      gap: 0.5rem;
      padding: 0.5rem 1.5rem 1.25rem;
    }

    mat-dialog-actions button {
      margin: 0;
    }

    mat-dialog-content.discard-with-context {
      overflow-wrap: anywhere;
    }

    .discard-subject {
      margin: 0 0 0.45rem;
      font-weight: 650;
    }

    @media (max-height: 23rem) {
      h2.discard-with-context {
        padding: 0.55rem 0.85rem;
        font-size: 1.15rem;
        line-height: 1.25;
      }

      h2.discard-with-context::before {
        display: none;
      }

      mat-dialog-content.discard-with-context {
        padding: 0.35rem 0.85rem;
        line-height: 1.35;
      }

      mat-dialog-actions.discard-with-context {
        padding: 0.4rem 0.85rem 0.55rem;
      }
    }

    @media (max-width: 31rem) and (max-height: 23rem) {
      mat-dialog-actions.discard-with-context {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        min-height: 0;
      }

      mat-dialog-actions.discard-with-context button {
        min-width: 0;
        min-height: 2.5rem;
        height: auto;
        padding: 0.35rem 0.3rem;
        line-height: 1.2;
        white-space: normal;
      }
    }
  `,
})
export class DiscardChangesDialog {
  private readonly i18n = inject(I18nService);

  protected readonly text = computed(() => this.i18n.text().entityDetail.discardChanges);
  protected readonly context = inject<DiscardChangesContext>(MAT_DIALOG_DATA, {
    optional: true,
  });
}

export function openDiscardChangesDialog(
  dialog: MatDialog,
  context?: DiscardChangesContext,
): MatDialogRef<DiscardChangesDialog, boolean> {
  return dialog.open<DiscardChangesDialog, DiscardChangesContext, boolean>(DiscardChangesDialog, {
    width: '30rem',
    maxWidth: 'calc(100vw - 2rem)',
    autoFocus: '.keep-editing',
    closeOnNavigation: false,
    ...(context ? { data: context, maxHeight: 'calc(100dvh - 1rem)' } : {}),
  });
}
