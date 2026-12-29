import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatError, MatFormField, MatHint, MatLabel, MatSuffix } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatTableModule } from '@angular/material/table';
import { Router } from '@angular/router';
import { finalize } from 'rxjs';

import { AuthSessionService } from '../../../../core/auth/auth-session.service';
import { UserRole } from '../../../../core/auth/auth.model';
import { RuntimeConfigService } from '../../../../core/config/runtime-config.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { createLanguageResetError } from '../../../../core/i18n/language-reset-error';
import { deletionErrorKind } from '../../../../shared/permanent-deletion/deletion-error';
import {
  isPermanentDeletionConfirmed,
  PermanentDeletionConfirmationDialog,
} from '../../../../shared/permanent-deletion/permanent-deletion-confirmation-dialog';
import { RecordList } from '../../../../shared/record-list';
import { fieldErrorMatcher, FormFeedback } from '../../../../shared/forms/form-field-error';
import { PasswordVisibility } from '../../../../shared/forms/password-visibility';
import { UiStateComponent } from '../../../../shared/ui-state/ui-state';
import { UserAccount } from '../../models/user-account.model';
import { UserAccountApiService } from '../../services/user-account-api.service';

import { SectionHelp } from '../../../../shared/guidance/section-help';
import { ContextHelp } from '../../../../shared/guidance/context-help';

@Component({
  selector: 'app-account-management-page',
  imports: [
    SectionHelp,
    ContextHelp,
    FormsModule,
    MatButton,
    MatError,
    MatFormField,
    MatHint,
    MatInput,
    MatLabel,
    MatSuffix,
    MatTableModule,
    PasswordVisibility,
    RecordList,
    UiStateComponent,
  ],
  templateUrl: './account-management-page.html',
  styleUrl: './account-management-page.scss',
})
export class AccountManagementPage {
  private readonly feedback = new FormFeedback();
  private readonly userAccountApiService = inject(UserAccountApiService);
  private readonly authSessionService = inject(AuthSessionService);
  private readonly router = inject(Router);
  private readonly i18nService = inject(I18nService);
  private readonly dialog = inject(MatDialog);

  readonly text = this.i18nService.text;
  readonly demoMode = inject(RuntimeConfigService).demoMode;
  readonly accounts = signal<UserAccount[]>([]);
  readonly loading = signal(false);
  readonly loadError = createLanguageResetError(this.i18nService.language);
  readonly actionError = createLanguageResetError(this.i18nService.language);
  readonly username = signal('');
  readonly password = signal('');
  private readonly passwordPolicyError = signal<string | null>(null);

  protected updatePassword(value: string): void {
    this.password.set(value);
    this.passwordPolicyError.set(null);
  }
  private readonly duplicateUsername = signal<string | null>(null);
  private readonly usernameRequiredError = computed(() =>
    this.feedback.attempted() && !this.username().trim()
      ? this.text().accounts.create.errors.usernameRequired
      : null,
  );
  readonly usernameError = computed(
    () =>
      this.usernameRequiredError() ??
      (this.duplicateUsername() === this.username().trim().toLowerCase()
        ? this.text().accounts.create.errors.duplicateUsername
        : null),
  );
  readonly usernameErrorStateMatcher = fieldErrorMatcher(this.usernameError);
  readonly passwordError = computed(() => {
    const policy = this.text().accounts.create.passwordPolicy;
    const failure = this.passwordPolicyError();
    if (failure && Object.hasOwn(policy, failure)) return policy[failure as keyof typeof policy];
    return this.feedback.attempted() && !this.password()
      ? this.text().accounts.create.errors.passwordRequired
      : null;
  });
  readonly passwordErrorStateMatcher = fieldErrorMatcher(this.passwordError);
  readonly newAccountRole = signal<UserRole>('STAFF');
  readonly creating = signal(false);
  protected readonly passwordVisibilityDisabled = computed(
    () =>
      this.creating() ||
      this.authSessionService.idle.state() !== 'active' ||
      this.authSessionService.logoutState() === 'pending',
  );
  readonly pendingAccountIds = signal<ReadonlySet<string>>(new Set());
  readonly deletingAccountIds = signal<ReadonlySet<string>>(new Set());
  readonly roleSelections = signal<Record<string, UserRole>>({});
  readonly displayedColumns = ['username', 'role', 'enabled', 'actions'];

  constructor() {
    this.loadAccounts();
  }

  loadAccounts(): void {
    this.loading.set(true);
    this.loadError.set(null);

    this.userAccountApiService.getAccounts().subscribe({
      next: (accounts) => {
        this.accounts.set(accounts);
        this.roleSelections.set(
          Object.fromEntries(accounts.map((account) => [account.id, account.role])) as Record<
            string,
            UserRole
          >,
        );
        this.loading.set(false);
      },
      error: () => {
        this.loadError.set(this.text().accounts.errorLoading);
        this.loading.set(false);
      },
    });
  }

  createAccount(): void {
    if (this.creating()) return;
    this.actionError.set(null);
    if (!this.feedback.validate(this.usernameRequiredError, this.passwordError)) return;
    this.duplicateUsername.set(null);
    const username = this.username();

    this.creating.set(true);

    this.userAccountApiService
      .createAccount({
        username,
        password: this.password(),
        role: this.newAccountRole(),
      })
      .pipe(
        finalize(() => {
          if (!this.passwordPolicyError()) this.password.set('');
          this.creating.set(false);
        }),
      )
      .subscribe({
        next: (account) => {
          this.accounts.update((accounts) => [...accounts, account]);
          this.roleSelections.update((selections) => ({
            ...selections,
            [account.id]: account.role,
          }));
          this.username.set('');
          this.newAccountRole.set('STAFF');
        },
        error: (error: unknown) => {
          if (error instanceof HttpErrorResponse && error.status === 409) {
            this.duplicateUsername.set(username.trim().toLowerCase());
            return;
          }
          if (
            error instanceof HttpErrorResponse &&
            error.status === 400 &&
            this.isValidationErrorMap(error.error) &&
            Object.hasOwn(this.text().accounts.create.passwordPolicy, error.error['password'])
          ) {
            this.passwordPolicyError.set(error.error['password']);
            this.feedback.report('#new-account-password');
            return;
          }
          this.actionError.set(
            this.getApiErrorMessage(error, this.text().accounts.create.errors.createFailed),
          );
        },
      });
  }

  selectedRole(account: UserAccount): UserRole {
    return this.roleSelections()[account.id] ?? account.role;
  }

  selectRole(accountId: string, role: UserRole): void {
    this.roleSelections.update((selections) => ({ ...selections, [accountId]: role }));
  }

  changeRole(account: UserAccount): void {
    if (this.isQuickAccessAccount(account)) {
      return;
    }

    const role = this.selectedRole(account);

    if (
      role === account.role ||
      this.isPending(account.id) ||
      (this.isCurrentAccount(account) && role !== 'ADMIN')
    ) {
      if (this.isCurrentAccount(account)) {
        this.selectRole(account.id, 'ADMIN');
      }
      return;
    }

    this.actionError.set(null);
    this.setPending(account.id, true);

    this.userAccountApiService.changeRole(account.id, role).subscribe({
      next: (updatedAccount) => {
        this.replaceAccount(updatedAccount);
        this.selectRole(updatedAccount.id, updatedAccount.role);
        this.setPending(account.id, false);
        this.endSessionIfCurrentAccountLostAdminAccess(updatedAccount);
      },
      error: (error: unknown) => {
        this.selectRole(account.id, account.role);
        this.setPending(account.id, false);
        this.refreshAccountsIfNotFound(error);

        this.actionError.set(
          this.getApiErrorMessage(
            error,
            this.text().accounts.errors.updateFailed,
            this.text().accounts.errors.lastEnabledAdmin,
          ),
        );
      },
    });
  }

  changeEnabled(account: UserAccount): void {
    if (!this.canManageAccount(account) || this.isPending(account.id)) {
      return;
    }

    this.actionError.set(null);
    this.setPending(account.id, true);

    this.userAccountApiService.changeEnabled(account.id, !account.enabled).subscribe({
      next: (updatedAccount) => {
        this.replaceAccount(updatedAccount);
        this.setPending(account.id, false);
        this.endSessionIfCurrentAccountLostAdminAccess(updatedAccount);
      },
      error: (error: unknown) => {
        this.setPending(account.id, false);
        this.refreshAccountsIfNotFound(error);

        this.actionError.set(
          this.getApiErrorMessage(
            error,
            this.text().accounts.errors.updateFailed,
            this.text().accounts.errors.lastEnabledAdmin,
          ),
        );
      },
    });
  }

  confirmDeleteAccount(account: UserAccount): void {
    if (!this.canManageAccount(account) || this.isPending(account.id)) {
      return;
    }

    this.actionError.set(null);

    this.dialog
      .open(PermanentDeletionConfirmationDialog, {
        data: { subject: account.username },
      })
      .afterClosed()
      .subscribe((result) => {
        if (isPermanentDeletionConfirmed(result)) {
          this.deleteAccount(account);
        }
      });
  }

  isCurrentAccount(account: UserAccount): boolean {
    return account.username === this.authSessionService.getUsername();
  }

  isQuickAccessAccount(account: UserAccount): boolean {
    return this.demoMode() && account.username === 'demo';
  }

  canManageAccount(account: UserAccount): boolean {
    return !this.isCurrentAccount(account) && !this.isQuickAccessAccount(account);
  }

  isPending(accountId: string): boolean {
    return this.pendingAccountIds().has(accountId);
  }

  isDeleting(accountId: string): boolean {
    return this.deletingAccountIds().has(accountId);
  }

  private replaceAccount(updatedAccount: UserAccount): void {
    this.accounts.update((accounts) =>
      accounts.map((account) => (account.id === updatedAccount.id ? updatedAccount : account)),
    );
  }

  private deleteAccount(account: UserAccount): void {
    if (this.isPending(account.id)) {
      return;
    }

    this.setPending(account.id, true);
    this.setDeleting(account.id, true);

    this.userAccountApiService.deleteAccount(account.id).subscribe({
      next: () => {
        this.accounts.update((accounts) =>
          accounts.filter((candidate) => candidate.id !== account.id),
        );
        this.roleSelections.update((selections) => {
          const nextSelections = { ...selections };
          delete nextSelections[account.id];
          return nextSelections;
        });
        this.setDeleting(account.id, false);
        this.setPending(account.id, false);
      },
      error: (error: unknown) => {
        this.setDeleting(account.id, false);
        this.setPending(account.id, false);
        this.refreshAccountsIfNotFound(error);
        this.actionError.set(this.getDeletionErrorMessage(error));
      },
    });
  }

  private setDeleting(accountId: string, deleting: boolean): void {
    this.deletingAccountIds.update((currentIds) => {
      const nextIds = new Set(currentIds);

      if (deleting) {
        nextIds.add(accountId);
      } else {
        nextIds.delete(accountId);
      }

      return nextIds;
    });
  }

  private getDeletionErrorMessage(error: unknown): string {
    switch (deletionErrorKind(error)) {
      case 'notFound':
        return this.text().accounts.errors.deletionNotFound;
      case 'conflict':
        return this.text().accounts.errors.deletionConflict;
      default:
        return this.text().accounts.errors.deletionFailed;
    }
  }

  private setPending(accountId: string, pending: boolean): void {
    this.pendingAccountIds.update((currentIds) => {
      const nextIds = new Set(currentIds);

      if (pending) {
        nextIds.add(accountId);
      } else {
        nextIds.delete(accountId);
      }

      return nextIds;
    });
  }

  private endSessionIfCurrentAccountLostAdminAccess(account: UserAccount): void {
    if (this.isCurrentAccount(account) && (!account.enabled || account.role !== 'ADMIN')) {
      this.authSessionService.logout();
      this.router.navigate(['/login']);
    }
  }

  private getApiErrorMessage(
    error: unknown,
    fallbackMessage: string,
    conflictMessage = fallbackMessage,
  ): string {
    if (!(error instanceof HttpErrorResponse)) {
      return fallbackMessage;
    }

    if (error.status === 409) {
      return conflictMessage;
    }

    if (error.status === 404) {
      return this.text().accounts.errors.notFound;
    }

    if (error.status !== 400) {
      return fallbackMessage;
    }

    if (this.isValidationErrorMap(error.error)) {
      return this.getValidationErrorMessage(error.error, fallbackMessage);
    }

    return fallbackMessage;
  }

  private isValidationErrorMap(value: unknown): value is Record<string, string> {
    return (
      typeof value === 'object' &&
      value !== null &&
      !Array.isArray(value) &&
      Object.values(value).every((message) => typeof message === 'string')
    );
  }

  private getValidationErrorMessage(
    validationErrors: Record<string, string>,
    fallbackMessage: string,
  ): string {
    const messages = Object.keys(validationErrors).map((field) => {
      if (field === 'username') {
        return this.text().accounts.create.errors.invalidUsername;
      }

      if (field === 'password') {
        return this.text().accounts.create.errors.invalidPassword;
      }

      return this.text().accounts.errors.invalidInput;
    });

    const uniqueMessages = [...new Set(messages)];
    return uniqueMessages.length > 0 ? uniqueMessages.join(' ') : fallbackMessage;
  }

  private refreshAccountsIfNotFound(error: unknown): void {
    if (error instanceof HttpErrorResponse && error.status === 404) {
      this.loadAccounts();
    }
  }
}
