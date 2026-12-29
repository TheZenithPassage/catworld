import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MatDialog } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { vi } from 'vitest';

import { AuthSessionService } from '../../../../core/auth/auth-session.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { UserAccount } from '../../models/user-account.model';
import { UserAccountApiService } from '../../services/user-account-api.service';
import { AccountManagementPage } from './account-management-page';

describe('AccountManagementPage', () => {
  const adminAccount: UserAccount = {
    id: 'admin-1',
    username: 'admin',
    role: 'ADMIN',
    enabled: true,
  };
  const staffAccount: UserAccount = {
    id: 'staff-1',
    username: 'staff',
    role: 'STAFF',
    enabled: true,
  };

  const userAccountApiService = {
    getAccounts: vi.fn(),
    createAccount: vi.fn(),
    changeRole: vi.fn(),
    changeEnabled: vi.fn(),
    deleteAccount: vi.fn(),
  };
  const dialog = {
    open: vi.fn(),
  };
  const authSessionService = {
    getUsername: vi.fn(),
    logout: vi.fn(),
    idle: { state: () => 'active' },
    logoutState: () => 'idle',
  };
  const router = {
    navigate: vi.fn(),
  };

  let component: AccountManagementPage;
  let fixture: ComponentFixture<AccountManagementPage>;

  beforeEach(async () => {
    vi.resetAllMocks();
    userAccountApiService.getAccounts.mockReturnValue(of([adminAccount, staffAccount]));
    authSessionService.getUsername.mockReturnValue('admin');
    router.navigate.mockResolvedValue(true);
    dialog.open.mockReturnValue({ afterClosed: () => of(false) });

    await TestBed.configureTestingModule({
      imports: [AccountManagementPage],
      providers: [
        provideNoopAnimations(),
        { provide: UserAccountApiService, useValue: userAccountApiService },
        { provide: AuthSessionService, useValue: authSessionService },
        { provide: Router, useValue: router },
        { provide: MatDialog, useValue: dialog },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(AccountManagementPage);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('lists accounts returned by the API', () => {
    expect(userAccountApiService.getAccounts).toHaveBeenCalledOnce();
    expect(component.accounts()).toEqual([adminAccount, staffAccount]);
  });

  it('identifies the current account in the rendered account list', () => {
    fixture.detectChanges();

    const marker = fixture.nativeElement.querySelector(
      '.current-account-marker',
    ) as HTMLElement | null;
    expect(marker?.textContent?.trim()).toBe(`(${component.text().accounts.you})`);
  });

  it('renders the account list through a Material table with existing row actions', () => {
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    const headerText = [...compiled.querySelectorAll('th')]
      .map((header) => header.textContent?.trim())
      .join(' ');

    expect(compiled.querySelector('table[mat-table]')).not.toBeNull();
    expect(headerText).toContain(component.text().accounts.table.username);
    expect(headerText).toContain(component.text().accounts.table.actions);
    expect(compiled.textContent).toContain('admin');
    expect(compiled.textContent).toContain('staff');
    expect(compiled.querySelectorAll('.account-form mat-form-field')).toHaveLength(3);
    expect(compiled.querySelectorAll('.role-action mat-form-field')).toHaveLength(1);
    expect(compiled.querySelectorAll('.role-action button')).toHaveLength(0);
    expect(compiled.querySelector('button[mat-flat-button]')?.textContent).toContain(
      component.text().accounts.create.submit,
    );
    expect(compiled.querySelectorAll('button[mat-stroked-button]').length).toBeGreaterThanOrEqual(
      2,
    );
  });

  it('renders permanent deletion only for the non-current account', () => {
    fixture.detectChanges();

    const deleteActions = [
      ...fixture.nativeElement.querySelectorAll('.delete-account-action'),
    ] as HTMLButtonElement[];

    expect(deleteActions).toHaveLength(1);
    expect(deleteActions[0].textContent).toContain(
      component.text().accounts.actions.deletePermanently,
    );
    expect(deleteActions[0].closest('tr')?.textContent).toContain(staffAccount.username);
    expect(deleteActions[0].closest('tr')?.textContent).not.toContain(adminAccount.username);
  });

  it('fixes the current administrator role and omits its disable action', () => {
    fixture.detectChanges();

    const currentRow = fixture.nativeElement
      .querySelector('.current-account-marker')
      ?.closest('tr') as HTMLTableRowElement | null;
    const rows = [...fixture.nativeElement.querySelectorAll('tr')] as HTMLTableRowElement[];
    const otherRow = rows.find((row) => row.textContent?.includes(staffAccount.username));
    expect(currentRow?.querySelector('select')).toBeNull();
    expect(currentRow?.textContent).toContain(component.text().accounts.roles.admin);
    expect(currentRow?.textContent).not.toContain(component.text().accounts.actions.disable);
    expect(otherRow?.textContent).toContain(component.text().accounts.actions.disable);
  });

  it('uses the shared confirmation subject and sends no request when deletion is cancelled', () => {
    component.confirmDeleteAccount(staffAccount);

    expect(dialog.open).toHaveBeenCalledWith(expect.any(Function), {
      data: { subject: staffAccount.username },
    });
    expect(userAccountApiService.deleteAccount).not.toHaveBeenCalled();
    expect(component.accounts()).toEqual([adminAccount, staffAccount]);
  });

  it('removes a confirmed deleted account from the rendered list without reloading', () => {
    dialog.open.mockReturnValue({ afterClosed: () => of(true) });
    userAccountApiService.deleteAccount.mockReturnValue(of(undefined));

    component.confirmDeleteAccount(staffAccount);
    fixture.detectChanges();

    expect(userAccountApiService.deleteAccount).toHaveBeenCalledOnce();
    expect(userAccountApiService.deleteAccount).toHaveBeenCalledWith(staffAccount.id);
    expect(userAccountApiService.getAccounts).toHaveBeenCalledOnce();
    expect(component.accounts()).toEqual([adminAccount]);
    expect(fixture.nativeElement.textContent).not.toContain(staffAccount.username);
  });

  it('prevents duplicate account actions while confirmed deletion is pending', () => {
    const deletion = new Subject<void>();
    dialog.open.mockReturnValue({ afterClosed: () => of(true) });
    userAccountApiService.deleteAccount.mockReturnValue(deletion);

    component.confirmDeleteAccount(staffAccount);
    component.confirmDeleteAccount(staffAccount);
    fixture.detectChanges();

    expect(dialog.open).toHaveBeenCalledOnce();
    expect(userAccountApiService.deleteAccount).toHaveBeenCalledOnce();
    expect(component.isPending(staffAccount.id)).toBe(true);
    expect(component.isDeleting(staffAccount.id)).toBe(true);
    const row = [...fixture.nativeElement.querySelectorAll('tr')].find((candidate: Element) =>
      candidate.textContent?.includes(staffAccount.username),
    );
    const rowButtons = [...(row?.querySelectorAll('button') ?? [])] as HTMLButtonElement[];
    expect(rowButtons.length).toBeGreaterThan(0);
    expect(rowButtons.every((button) => button.disabled)).toBe(true);
    expect(row?.textContent).toContain(component.text().accounts.actions.deleting);
  });

  it.each([[409, 'deletionConflict']] as const)(
    'keeps the account and shows the expected deletion error for status %i',
    (status, messageKey) => {
      dialog.open.mockReturnValue({ afterClosed: () => of(true) });
      userAccountApiService.deleteAccount.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status })),
      );

      component.confirmDeleteAccount(staffAccount);
      fixture.detectChanges();

      expect(component.accounts()).toEqual([adminAccount, staffAccount]);
      expect(component.isPending(staffAccount.id)).toBe(false);
      expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain(
        component.text().accounts.errors[messageKey],
      );
    },
  );

  it('refreshes stale accounts and shows a useful message after deletion returns not found', () => {
    dialog.open.mockReturnValue({ afterClosed: () => of(true) });
    userAccountApiService.deleteAccount.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 404 })),
    );
    userAccountApiService.getAccounts.mockReturnValueOnce(of([adminAccount]));

    component.confirmDeleteAccount(staffAccount);
    fixture.detectChanges();

    expect(userAccountApiService.getAccounts).toHaveBeenCalledTimes(2);
    expect(component.accounts()).toEqual([adminAccount]);
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain(
      component.text().accounts.errors.deletionNotFound,
    );
  });

  it('renders loading, empty, and load-error states without the Material table', () => {
    component.loading.set(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(component.text().accounts.loading);
    expect(fixture.nativeElement.querySelector('table[mat-table]')).toBeNull();

    component.loading.set(false);
    component.accounts.set([]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(component.text().accounts.empty);
    expect(fixture.nativeElement.querySelector('table[mat-table]')).toBeNull();

    component.loadError.set(component.text().accounts.errorLoading);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(component.text().accounts.errorLoading);
    expect(fixture.nativeElement.textContent).toContain(component.text().accounts.retry);
    expect(fixture.nativeElement.querySelector('table[mat-table]')).toBeNull();
  });

  it('creates an account and preserves username and password input exactly', () => {
    const createdAccount: UserAccount = {
      id: 'staff-2',
      username: 'new-staff',
      role: 'STAFF',
      enabled: true,
    };
    userAccountApiService.createAccount.mockReturnValue(of(createdAccount));

    component.username.set(' New-Staff ');
    component.password.set('  secret value  ');
    component.newAccountRole.set('STAFF');

    component.createAccount();

    expect(userAccountApiService.createAccount).toHaveBeenCalledWith({
      username: ' New-Staff ',
      password: '  secret value  ',
      role: 'STAFF',
    });
    expect(component.accounts()).toEqual([adminAccount, staffAccount, createdAccount]);
    expect(component.password()).toBe('');
  });

  it('shows a localized password policy error on the field and allows correction', async () => {
    TestBed.inject(I18nService).language.set('es');
    const page = fixture.componentInstance;
    const failure = new HttpErrorResponse({
      status: 400,
      error: { password: 'PASSWORD_TOO_SHORT' },
    });
    userAccountApiService.createAccount.mockReturnValue(throwError(() => failure));
    page.username.set('example-staff');
    page.password.set('synthetic');

    page.createAccount();
    fixture.detectChanges();

    const password = fixture.nativeElement.querySelector('[name="password"]') as HTMLInputElement;
    expect(password.closest('mat-form-field')?.querySelector('mat-error')?.textContent).toContain(
      page.text().accounts.create.passwordPolicy.PASSWORD_TOO_SHORT,
    );
    expect(page.password()).toBe('synthetic');
    await fixture.whenStable();
    password.value = 'frase de prueba corregida';
    password.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(page.passwordError()).toBeNull();
  });

  it('requires a non-empty password before creating an account', () => {
    component.username.set('new-user');
    component.password.set('');

    component.createAccount();

    expect(userAccountApiService.createAccount).not.toHaveBeenCalled();
    expect(component.passwordError()).toBe(
      component.text().accounts.create.errors.passwordRequired,
    );
    expect(component.actionError()).toBeNull();
  });

  it('clears only a corrected field and retains a failed save while the draft is edited', async () => {
    userAccountApiService.createAccount.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 500 })),
    );
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const form = root.querySelector<HTMLFormElement>('.account-form')!;
    const username = form.querySelector<HTMLInputElement>('[name="username"]')!;
    const password = form.querySelector<HTMLInputElement>('[name="password"]')!;
    const edit = (input: HTMLInputElement, value: string) => {
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const submit = async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await fixture.whenStable();
      fixture.detectChanges();
    };

    await fixture.whenStable();
    fixture.detectChanges();
    await submit();
    const copy = component.text().accounts.create.errors;
    expect(username.closest('mat-form-field')?.querySelector('mat-error')?.textContent).toContain(
      copy.usernameRequired,
    );
    expect(password.closest('mat-form-field')?.querySelector('mat-error')?.textContent).toContain(
      copy.passwordRequired,
    );
    expect(userAccountApiService.createAccount).not.toHaveBeenCalled();

    edit(username, '   ');
    expect(username.closest('mat-form-field')?.querySelector('mat-error')).not.toBeNull();
    edit(username, 'new-staff');
    expect(username.closest('mat-form-field')?.querySelector('mat-error')).toBeNull();
    expect(password.closest('mat-form-field')?.querySelector('mat-error')).not.toBeNull();
    edit(password, 'secret');
    expect(form.querySelector('mat-error')).toBeNull();
    await submit();

    expect(userAccountApiService.createAccount).toHaveBeenCalledOnce();
    expect(root.querySelector('[role="alert"]')?.textContent).toContain(copy.createFailed);
    edit(username, 'another-staff');
    expect(root.querySelector('[role="alert"]')?.textContent).toContain(copy.createFailed);
  });

  it('shows duplicate username errors without adding an account', () => {
    userAccountApiService.createAccount.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            statusText: 'Conflict',
            error: 'User account with username staff already exists',
          }),
      ),
    );
    component.username.set(' STAFF ');
    component.password.set('secret');

    component.createAccount();

    expect(component.accounts()).toEqual([adminAccount, staffAccount]);
    expect(component.usernameError()).toBe(
      component.text().accounts.create.errors.duplicateUsername,
    );
    expect(component.actionError()).toBeNull();
    expect(component.password()).toBe('');

    fixture.detectChanges();
    const field = fixture.nativeElement
      .querySelector('input[name="username"]')
      .closest('mat-form-field') as HTMLElement;
    expect(field.querySelector('mat-error')?.textContent).toContain(
      component.text().accounts.create.errors.duplicateUsername,
    );
    component.username.set('staff');
    fixture.detectChanges();
    expect(field.querySelector('mat-error')).not.toBeNull();
    component.username.set('new-staff');
    fixture.detectChanges();
    expect(field.querySelector('mat-error')).toBeNull();
  });

  it('protects the submitted account until the server confirms the creation', async () => {
    const response = new Subject<UserAccount>();
    userAccountApiService.createAccount.mockReturnValue(response);
    component.username.set('new-staff');
    component.password.set('synthetic-password');
    fixture.detectChanges();
    const form: HTMLFormElement = fixture.nativeElement.querySelector('.account-form');
    const username = form.querySelector<HTMLInputElement>('[name="username"]')!;
    const password = form.querySelector<HTMLInputElement>('[name="password"]')!;
    const role = form.querySelector<HTMLSelectElement>('[name="newAccountRole"]')!;
    component.createAccount();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(username.readOnly).toBe(true);
    expect(password.readOnly).toBe(true);
    expect(role.disabled).toBe(true);
    component.createAccount();
    expect(userAccountApiService.createAccount).toHaveBeenCalledOnce();
    response.next({ ...staffAccount, id: 'new-id', username: 'new-staff' });
    response.complete();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(username.readOnly).toBe(false);
    expect(password.readOnly).toBe(false);
    expect(role.disabled).toBe(false);
    expect(component.password()).toBe('');
    expect(component.accounts().at(-1)?.username).toBe('new-staff');
  });

  it('associates a late duplicate response with the submitted username', () => {
    const response = new Subject<UserAccount>();
    userAccountApiService.createAccount.mockReturnValue(response);
    component.username.set('existing');
    component.password.set('synthetic-password');
    component.createAccount();
    component.username.set('different');
    response.error(new HttpErrorResponse({ status: 409 }));
    fixture.detectChanges();
    expect(component.username()).toBe('different');
    expect(component.usernameError()).toBeNull();
    expect(component.actionError()).toBeNull();
    expect(component.creating()).toBe(false);
    component.username.set('existing');
    fixture.detectChanges();
    expect(component.usernameError()).toBe(
      component.text().accounts.create.errors.duplicateUsername,
    );
  });

  it('maps structured backend validation errors to Spanish text', () => {
    TestBed.inject(I18nService).language.set('es');
    userAccountApiService.createAccount.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 400,
            statusText: 'Bad Request',
            error: {
              username: 'Username must not exceed 255 characters',
              password: 'Password is required',
            },
          }),
      ),
    );
    component.username.set('x'.repeat(256));
    component.password.set('   ');

    component.createAccount();

    expect(component.actionError()).toContain(
      component.text().accounts.create.errors.invalidUsername,
    );
    expect(component.actionError()).toContain(
      component.text().accounts.create.errors.invalidPassword,
    );
    expect(component.actionError()).not.toContain('Username');
    expect(component.actionError()).not.toContain('Password');
  });

  it('updates a role only after a successful response', () => {
    const updatedStaffAccount = { ...staffAccount, role: 'ADMIN' as const };
    userAccountApiService.changeRole.mockReturnValue(of(updatedStaffAccount));
    component.selectRole(staffAccount.id, 'ADMIN');

    component.changeRole(staffAccount);

    expect(userAccountApiService.changeRole).toHaveBeenCalledWith(staffAccount.id, 'ADMIN');
    expect(component.accounts()).toEqual([adminAccount, updatedStaffAccount]);
  });

  it('updates enabled state only after a successful response', () => {
    const disabledStaffAccount = { ...staffAccount, enabled: false };
    userAccountApiService.changeEnabled.mockReturnValue(of(disabledStaffAccount));

    component.changeEnabled(staffAccount);

    expect(userAccountApiService.changeEnabled).toHaveBeenCalledWith(staffAccount.id, false);
    expect(component.accounts()).toEqual([adminAccount, disabledStaffAccount]);
  });

  it('shows the last-enabled-ADMIN error and restores another account role after failure', () => {
    const otherAdmin = { ...staffAccount, role: 'ADMIN' as const };
    component.accounts.set([adminAccount, otherAdmin]);
    component.selectRole(otherAdmin.id, 'STAFF');
    userAccountApiService.changeRole.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            statusText: 'Conflict',
            error: 'At least one enabled ADMIN account is required',
          }),
      ),
    );
    component.changeRole(otherAdmin);

    expect(component.accounts()).toEqual([adminAccount, otherAdmin]);
    expect(component.selectedRole(otherAdmin)).toBe('ADMIN');
    expect(component.actionError()).toBe(component.text().accounts.errors.lastEnabledAdmin);
    expect(authSessionService.logout).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('does not change enabled state after a failed request', () => {
    userAccountApiService.changeEnabled.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 500,
            statusText: 'Server Error',
          }),
      ),
    );

    component.changeEnabled(staffAccount);

    expect(component.accounts()).toEqual([adminAccount, staffAccount]);
    expect(component.actionError()).toBe(component.text().accounts.errors.updateFailed);
  });

  it('does not send a self-disable request or end the current session', () => {
    component.changeEnabled(adminAccount);

    expect(component.accounts()).toEqual([adminAccount, staffAccount]);
    expect(userAccountApiService.changeEnabled).not.toHaveBeenCalled();
    expect(authSessionService.logout).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('does not send a self-demotion request or end the current session', () => {
    component.selectRole(adminAccount.id, 'STAFF');

    component.changeRole(adminAccount);

    expect(component.selectedRole(adminAccount)).toBe('ADMIN');
    expect(userAccountApiService.changeRole).not.toHaveBeenCalled();
    expect(authSessionService.logout).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  });
});
