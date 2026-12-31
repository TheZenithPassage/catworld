import { fieldErrorMatcher, FormFeedback } from '../../../../shared/forms/form-field-error';
import { TemporalPicker } from '../../../../shared/temporal-picker/temporal-picker';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule, NgForm } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import {
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogRef,
  MatDialogTitle,
} from '@angular/material/dialog';
import { MatError, MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { RouterLink } from '@angular/router';
import { writeOutcomeUnconfirmed } from '../../../../shared/forms/write-outcome';
import { RuntimeConfigService } from '../../../../core/config/runtime-config.service';
import { PracticeAccess } from '../../../../core/practice/practice-access';

import { I18nService } from '../../../../core/i18n/i18n.service';
import {
  OperationsTask,
  OperationsTaskApiService,
  OperationsTaskLinkTarget,
} from '../../data-access/operations-task-api.service';
import { OperationsTaskLinkPicker } from '../operations-task-link-picker/operations-task-link-picker';

type CreateError = 'createFailed' | 'linkMissing' | 'createUnconfirmed';

@Component({
  selector: 'app-create-operations-task-dialog',
  imports: [
    TemporalPicker,
    FormsModule,
    MatButton,
    MatDialogActions,
    MatDialogClose,
    MatDialogContent,
    MatDialogTitle,
    MatError,
    MatFormField,
    MatInput,
    MatLabel,
    RouterLink,

    OperationsTaskLinkPicker,
  ],
  templateUrl: './create-operations-task-dialog.html',
  styleUrl: './create-operations-task-dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CreateOperationsTaskDialog {
  private readonly api = inject(OperationsTaskApiService);
  private readonly i18n = inject(I18nService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialogRef = inject(MatDialogRef<CreateOperationsTaskDialog, OperationsTask>);
  private readonly feedback = new FormFeedback();
  private selectedLink: OperationsTaskLinkTarget | null = null;

  readonly demoMode = inject(RuntimeConfigService).demoMode;
  readonly practice = inject(PracticeAccess, { optional: true });
  readonly copy = computed(() => this.i18n.text().operationsTasks);
  readonly description = signal('');
  readonly descriptionError = computed(() => {
    if (this.description().length > 500) return this.copy().descriptionTooLong;
    return this.feedback.attempted() && !this.description().trim()
      ? this.copy().descriptionRequired
      : null;
  });
  readonly dueDate = signal('');
  readonly saving = signal(false);
  readonly createError = signal<CreateError | null>(null);

  readonly descriptionErrorMatcher = fieldErrorMatcher(this.descriptionError);

  setLink(link: OperationsTaskLinkTarget | null): void {
    this.selectedLink = link;
    if (this.createError() === 'linkMissing') this.createError.set(null);
  }

  create(form: NgForm, dateInput: HTMLInputElement): void {
    if (this.saving()) return;
    this.createError.set(null);
    if (!this.feedback.validate(this.descriptionError)) return;
    const description = this.description().trim();
    if (!dateInput.validity.valid) {
      this.feedback.revealFirstError();
      return;
    }
    if (form.invalid) return;

    const link = this.selectedLink;
    this.saving.set(true);
    this.dialogRef.disableClose = true;
    this.api
      .create({
        description,
        dueDate: this.dueDate() || null,
        stayId: link?.kind === 'STAY' ? link.id : null,
        ownerId: link?.kind === 'OWNER' ? link.id : null,
        catId: link?.kind === 'CAT' ? link.id : null,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (task) => this.dialogRef.close(task),
        error: (error: HttpErrorResponse) => {
          this.saving.set(false);
          this.dialogRef.disableClose = false;
          this.createError.set(
            error.status === 404 && link
              ? 'linkMissing'
              : writeOutcomeUnconfirmed(error)
                ? 'createUnconfirmed'
                : 'createFailed',
          );
          this.feedback.revealFirstError();
        },
      });
  }
}
