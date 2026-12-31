import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of, Subject, throwError } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { vi } from 'vitest';
import { AuthSessionService } from '../../../../core/auth/auth-session.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import {
  PermanentDeletionConfirmationDialog,
  type PermanentDeletionConfirmationDialogData,
} from '../../../../shared/permanent-deletion/permanent-deletion-confirmation-dialog';
import { Stay } from '../../models/stay.model';
import { StayApiService } from '../../services/stay-api.service';
import { PaymentActionDialog } from '../payment-action-dialog/payment-action-dialog';
import { StayPayments } from './stay-payments';

describe('StayPayments', () => {
  const payment = {
    paymentId: 'p1',
    amount: '10',
    paymentDate: '2026-08-05',
    note: null,
    state: 'ACTIVE' as const,
    registeredByUsername: 'admin',
    registeredAt: '2026-08-05T09:00:00Z',
    annulledByUsername: null,
    annulledAt: null,
  };
  const annulled = {
    ...payment,
    paymentId: 'p2',
    state: 'ANNULLED' as const,
    annulledByUsername: 'admin',
    annulledAt: '2026-08-06T09:00:00Z',
  };
  const stay: Stay = {
    stayId: 's1',
    startAt: '2099-01-01T10:00:00',
    endAt: '2099-01-02T10:00:00',
    numberOfNights: 1,
    cancelledAt: null,
    createdAt: '2026-08-05T09:00:00Z',
    updatedAt: '2026-08-05T09:00:00Z',
    notes: null,
    catIds: ['c1'],
    ownerId: 'o1',
    ownerName: 'Ada',
    cats: [{ catId: 'c1', name: 'Milo' }],
    retainedNightlyRate: '20',
    suggestedAmount: '20',
    agreedAmount: '20',
    totalPaid: '10',
    remainingAmount: '10',
    paymentCondition: 'PARTIAL_PAYMENT',
    payments: [payment, annulled],
  };
  const api = {
    registerPayment: vi.fn(),
    editPayment: vi.fn(),
    annulPayment: vi.fn(),
    removePayment: vi.fn(),
  };
  let role: 'ADMIN' | 'STAFF' | 'OWNER';
  let closed: Subject<unknown>;
  const dialog = { open: vi.fn() };
  beforeEach(async () => {
    vi.resetAllMocks();
    role = 'ADMIN';
    closed = new Subject();
    dialog.open.mockReturnValue({ afterClosed: () => closed.asObservable() });
    await TestBed.configureTestingModule({
      imports: [StayPayments],
      providers: [
        provideNoopAnimations(),
        { provide: StayApiService, useValue: api },
        { provide: AuthSessionService, useValue: { hasRole: (value: string) => value === role } },
        { provide: MatDialog, useValue: dialog },
      ],
    }).compileComponents();
    TestBed.inject(I18nService).language.set('es');
  });
  function create() {
    const fixture = TestBed.createComponent(StayPayments);
    setStay(fixture, stay);
    fixture.detectChanges();
    return fixture;
  }

  function setStay(fixture: ComponentFixture<StayPayments>, value: Stay): void {
    fixture.componentRef.setInput('stayRecord', signal(value));
  }

  it('renders history and launches focused payment dialogs with no inline forms', () => {
    TestBed.inject(I18nService).language.set('es');
    const fixture = create();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelectorAll('.payment-row')).toHaveLength(2);
    expect(host.textContent).toContain('10');
    expect(host.textContent).toContain('admin');
    expect(host.textContent).toContain('05/08/2026');
    expect(host.textContent).toContain('6 de ago de 2026, 06:00');
    host.querySelector<HTMLButtonElement>('[data-payment-action="register"]')!.click();
    expect(dialog.open).toHaveBeenCalledWith(
      PaymentActionDialog,
      expect.objectContaining({
        data: expect.objectContaining({ stay, mode: 'register', payment: undefined }),
        closeOnNavigation: false,
      }),
    );
    expect(host.querySelector('form')).toBeNull();
  });
  it('renders empty history while preserving exact authoritative economics', () => {
    const fixture = create();
    setStay(fixture, {
      ...stay,
      payments: [],
      agreedAmount: '9999999999999999999',
      totalPaid: '0',
      remainingAmount: '9999999999999999999',
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('$\u00a09.999.999.999.999.999.999');
    expect(fixture.nativeElement.querySelector('.empty-history')).not.toBeNull();
  });
  it('emits only complete successful dialog results and unlocks after dismiss', () => {
    const fixture = create();
    const component = fixture.componentInstance;
    const emitted = vi.fn();
    component.stayChange.subscribe(emitted);
    component.startEdit(payment);
    const updated = { ...stay, totalPaid: '12' };
    closed.next(updated);
    expect(emitted).toHaveBeenCalledWith(updated);
    component.startAnnul(payment);
    closed.next(undefined);
    expect(emitted).toHaveBeenCalledTimes(1);
    expect(component.actionDialogOpen()).toBe(false);
  });
  it('confirms the saved balance without stealing a later focus or scrolling it', async () => {
    await new Promise((resolve) => setTimeout(resolve));
    const fixture = create();
    const component = fixture.componentInstance;
    const host = fixture.nativeElement as HTMLElement;
    const register = host.querySelector<HTMLButtonElement>('[data-payment-action="register"]')!;
    const focus = vi.spyOn(register, 'focus');
    register.focus();
    register.blur();
    focus.mockClear();
    component.startRegister();
    const saved = { ...stay, remainingAmount: '5' };
    closed.next(saved);
    setStay(fixture, saved);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    expect(host.querySelector('.payment-confirmation[role="status"]')?.textContent).toContain(
      'Pago registrado. Saldo pendiente al registrar: $\u00a05.',
    );
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });

    closed = new Subject();
    dialog.open.mockReturnValue({ afterClosed: () => closed.asObservable() });
    component.startRegister();
    fixture.detectChanges();
    expect(host.querySelector('.payment-confirmation')).toBeNull();
    const other = host.querySelector<HTMLButtonElement>('[data-payment-action="edit"]')!;
    focus.mockClear();
    const pending = { ...stay, remainingAmount: null, pricePending: true };
    closed.next(pending);
    setStay(fixture, pending);
    fixture.detectChanges();
    other.focus();
    await new Promise((resolve) => setTimeout(resolve));
    expect(document.activeElement).toBe(other);
    expect(focus).not.toHaveBeenCalled();
    expect(host.querySelector('.payment-confirmation')?.textContent).toContain(
      'El saldo todavía no está disponible.',
    );
  });
  it('retires the registration notice for deletion, revalidation and another stay', () => {
    const fixture = create();
    const component = fixture.componentInstance;
    const current = signal<Stay>(stay);
    const refresh = signal<'loading' | 'failed' | null>(null);
    fixture.componentRef.setInput('stayRecord', current);
    fixture.componentRef.setInput('refresh', refresh);
    component.stayChange.subscribe((value) => current.set(value));
    const host = fixture.nativeElement as HTMLElement;
    const saved = { ...stay, totalPaid: '15', remainingAmount: '5' };
    const register = () => {
      closed = new Subject();
      dialog.open.mockReturnValue({ afterClosed: () => closed.asObservable() });
      component.startRegister();
      closed.next(saved);
      fixture.detectChanges();
      expect(host.querySelector('.payment-confirmation')).not.toBeNull();
    };

    register();
    closed = new Subject();
    dialog.open.mockReturnValue({ afterClosed: () => closed.asObservable() });
    api.removePayment.mockReturnValue(of(stay));
    component.remove(payment);
    fixture.detectChanges();
    expect(host.querySelector('.payment-confirmation')).toBeNull();
    closed.next({ confirmed: true, reason: 'Correct the record' });
    fixture.detectChanges();
    expect(current().remainingAmount).toBe('10');
    expect(host.querySelector('.payment-confirmation')).toBeNull();

    register();
    refresh.set('loading');
    fixture.detectChanges();
    expect(host.querySelector('.payment-confirmation')).toBeNull();
    refresh.set(null);
    fixture.detectChanges();
    expect(host.querySelector('.payment-confirmation')).toBeNull();

    register();
    current.set({ ...saved, stayId: 's2' });
    fixture.detectChanges();
    current.set(saved);
    fixture.detectChanges();
    expect(host.querySelector('.payment-confirmation')).toBeNull();

    register();
    current.set({ ...saved, updatedAt: '2026-08-06T09:00:00Z' });
    fixture.detectChanges();
    current.set(saved);
    fixture.detectChanges();
    expect(host.querySelector('.payment-confirmation')).toBeNull();
  });
  it('preserves role and lifecycle visibility', () => {
    role = 'STAFF';
    const fixture = create();
    expect(fixture.nativeElement.querySelectorAll('[data-payment-action="remove"]')).toHaveLength(
      0,
    );
    setStay(fixture, {
      ...stay,
      startAt: '2000-01-01T00:00:00',
      endAt: '2000-01-02T00:00:00',
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-payment-action="register"]')).toBeNull();
  });
  it('shows payment writes only to staff with an open backend state and to administrators', () => {
    role = 'OWNER';
    const fixture = create();
    setStay(fixture, { ...stay, status: 'CHECKED_IN' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-payment-action="register"]')).toBeNull();
    fixture.componentInstance.startRegister();
    expect(dialog.open).not.toHaveBeenCalled();

    role = 'STAFF';
    const staffFixture = create();
    expect(staffFixture.nativeElement.querySelector('[data-payment-action="register"]')).toBeNull();
    setStay(staffFixture, { ...stay, status: 'CHECKED_IN' });
    staffFixture.detectChanges();
    expect(
      staffFixture.nativeElement.querySelector('[data-payment-action="register"]'),
    ).not.toBeNull();
  });
  it('uses confirmed checkout even when the scheduled departure is ahead', () => {
    role = 'STAFF';
    const fixture = create();
    setStay(fixture, { ...stay, status: 'CHECKED_OUT' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-payment-action="register"]')).toBeNull();

    role = 'ADMIN';
    const adminFixture = create();
    setStay(adminFixture, { ...stay, status: 'CHECKED_OUT' });
    adminFixture.detectChanges();
    expect(
      adminFixture.nativeElement.querySelector('[data-payment-action="register"]'),
    ).not.toBeNull();
  });
  it('uses shared protected deletion for active and annulled payments', () => {
    const component = create().componentInstance;
    component.remove(payment);
    expect(dialog.open).toHaveBeenCalledWith(
      PermanentDeletionConfirmationDialog,
      expect.any(Object),
    );
    closed.next(undefined);
    component.remove(annulled);
    expect(dialog.open).toHaveBeenLastCalledWith(
      PermanentDeletionConfirmationDialog,
      expect.any(Object),
    );
    expect(api.removePayment).not.toHaveBeenCalled();
  });

  it('blocks permanent deletion through a failed recheck and refuses a changed payment', () => {
    const fixture = create();
    const currentStay = signal<Stay>(stay);
    const refresh = signal<'loading' | 'failed' | null>(null);
    fixture.componentRef.setInput('stayRecord', currentStay);
    fixture.componentRef.setInput('refresh', refresh);
    const component = fixture.componentInstance;
    const retry = vi.fn();
    component.retryConfirmation.subscribe(retry);
    component.remove(payment);
    const data = dialog.open.mock.lastCall?.[1].data as PermanentDeletionConfirmationDialogData;
    refresh.set('loading');
    expect(data.confirmationBlock?.()?.kind).toBe('loading');
    refresh.set('failed');
    data.confirmationBlock?.()?.retry?.();
    expect(retry).toHaveBeenCalledOnce();

    currentStay.set({ ...stay, payments: [{ ...payment, amount: '11' }] });
    refresh.set(null);
    expect(data.confirmationBlock?.()?.message).toBe(component.text().stays.payments.targetChanged);
    closed.next({ confirmed: true, reason: 'Reason entered before the change' });
    expect(api.removePayment).not.toHaveBeenCalled();
    expect(component.removalReason()).toBe('Reason entered before the change');
  });
  it('enforces page-wide single flight and clears stale removal error before payment actions', () => {
    const fixture = create();
    const component = fixture.componentInstance;
    fixture.componentRef.setInput('externalMutationLocked', true);
    fixture.detectChanges();
    component.startRegister();
    expect(dialog.open).not.toHaveBeenCalled();
    fixture.componentRef.setInput('externalMutationLocked', false);
    component.error.set('stale');
    component.removalPayment.set(payment);
    component.removalReason.set('old');
    component.startRegister();
    expect(component.error()).toBeNull();
    expect(component.removalPayment()).toBeNull();
    expect(component.removalReason()).toBe('');
  });
  it('passes localized permanent-removal subject/reason and preserves recovery after failure', () => {
    api.removePayment.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
    const fixture = create();
    const component = fixture.componentInstance;
    component.remove(annulled);
    expect(dialog.open).toHaveBeenCalledWith(
      PermanentDeletionConfirmationDialog,
      expect.objectContaining({
        data: expect.objectContaining({ subject: expect.stringContaining('10 · 05/08/2026') }),
      }),
    );
    closed.next({ confirmed: true, reason: 'Duplicate' });
    expect(api.removePayment).toHaveBeenCalledWith('s1', 'p2', { reason: 'Duplicate' });
    expect(component.removalPayment()).toBe(annulled);
    expect(component.removalReason()).toBe('Duplicate');
    expect(component.error()).toBe(component.text().stays.payments.errors.conflict);
  });
  it('emits authoritative removal success and restores focus to a surviving action', async () => {
    const updated = { ...stay, payments: [annulled] };
    api.removePayment.mockReturnValue(of(updated));
    const fixture = create();
    const component = fixture.componentInstance;
    const emitted = vi.fn();
    component.stayChange.subscribe(emitted);
    const trigger = fixture.nativeElement.querySelector(
      '[data-payment-id="p1"][data-payment-action="remove"]',
    ) as HTMLButtonElement;
    trigger.focus();
    component.remove(payment, trigger);
    closed.next({ confirmed: true, reason: 'Mistake' });
    setStay(fixture, updated);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    expect(emitted).toHaveBeenCalledWith(updated);
    expect(document.activeElement).toBe(
      fixture.nativeElement.querySelector('[data-payment-action="register"]'),
    );
  });
  it('restores payment action focus after dismissal and authoritative replacement', async () => {
    const fixture = create();
    const component = fixture.componentInstance;
    const edit = fixture.nativeElement.querySelector(
      '[data-payment-id="p1"][data-payment-action="edit"]',
    ) as HTMLButtonElement;
    component.startEdit(payment, edit);
    closed.next(undefined);
    await new Promise((resolve) => setTimeout(resolve));
    expect(document.activeElement).toBe(edit);
    closed = new Subject();
    dialog.open.mockReturnValue({ afterClosed: () => closed.asObservable() });
    component.startAnnul(payment);
    closed.next({ ...stay, payments: [annulled] });
    setStay(fixture, { ...stay, payments: [annulled] });
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    expect(document.activeElement).toBe(
      fixture.nativeElement.querySelector('[data-payment-action="register"]'),
    );
  });
  it('resets errors on language change and keeps failed-removal recovery dismissible', async () => {
    const fixture = create();
    const component = fixture.componentInstance;
    component.error.set('failure');
    component.removalPayment.set(payment);
    TestBed.inject(I18nService).toggleLanguage();
    expect(component.error()).toBeNull();
    component.abandonRemoval();
    await new Promise((resolve) => setTimeout(resolve));
    expect(component.removalPayment()).toBeNull();
    expect(component.removalReason()).toBe('');
  });
});
