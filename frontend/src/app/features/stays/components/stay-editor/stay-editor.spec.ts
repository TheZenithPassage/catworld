import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of, Subject, throwError } from 'rxjs';
import { vi } from 'vitest';

import { AuthSessionService } from '../../../../core/auth/auth-session.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import type { Stay } from '../../models/stay.model';
import { StayApiService } from '../../services/stay-api.service';
import { StayEditor } from './stay-editor';

describe('StayEditor', () => {
  let component: StayEditor;
  let fixture: ComponentFixture<StayEditor>;
  let dialogClosed: Subject<boolean | undefined>;

  const stay: Stay = {
    stayId: 'stay-1',
    status: 'RESERVED',
    startAt: '2099-01-02T10:00:00',
    endAt: '2099-01-09T10:00:00',
    numberOfNights: 7,
    cancelledAt: null,
    createdAt: '2026-07-02T10:00:00',
    updatedAt: '2026-07-02T10:00:00',
    notes: 'needs quiet room',
    catIds: ['cat-1', 'cat-2'],
    ownerId: 'owner-1',
    ownerName: 'Ada Lovelace',
    cats: [
      { catId: 'cat-1', name: 'Milo' },
      { catId: 'cat-2', name: 'Luna' },
    ],
    retainedNightlyRate: '50',
    suggestedAmount: '100',
    agreedAmount: '100',
    totalPaid: '0',
    remainingAmount: '100',
    paymentCondition: 'NO_PAYMENT',
    payments: [],
  };

  const stayApiService = {
    updateStay: vi.fn(),
    previewQuote: vi.fn(),
  };

  const authSessionService = {
    hasRole: vi.fn(),
  };

  const matDialog = {
    open: vi.fn(),
  };

  const vaccineConflict = {
    code: 'VACCINE_VALIDITY_CONFLICT',
    violations: [
      {
        catId: 'cat-1',
        catName: 'Milo',
        vaccineType: 'RABIES',
        reason: 'EXPIRED_BY_ARRIVAL',
        vaccinatedOn: '2025-07-01',
        expiresOn: '2026-07-01',
      },
    ],
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    authSessionService.hasRole.mockReturnValue(true);
    dialogClosed = new Subject<boolean | undefined>();
    matDialog.open.mockReturnValue({
      afterClosed: () => dialogClosed.asObservable(),
    });

    await TestBed.configureTestingModule({
      imports: [StayEditor],
      providers: [
        provideNoopAnimations(),
        {
          provide: StayApiService,
          useValue: stayApiService,
        },
        {
          provide: AuthSessionService,
          useValue: authSessionService,
        },
        {
          provide: MatDialog,
          useValue: matDialog,
        },
      ],
    }).compileComponents();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  function createComponent(entity: Stay = stay): void {
    fixture = TestBed.createComponent(StayEditor);
    fixture.componentRef.setInput('entity', entity);
    fixture.componentRef.setInput('showCancel', true);
    fixture.detectChanges();
    component = fixture.componentInstance;
  }
  it('renders route-free Stay inputs and actions from its authoritative entity input', async () => {
    createComponent();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelectorAll('mat-form-field')).toHaveLength(3);
    expect((compiled.querySelector('input[name="startAt"]') as HTMLInputElement).value).toBe(
      '2099-01-02T10:00',
    );
    expect(compiled.querySelector('.stay-summary')?.textContent).toContain('Milo, Luna');
    expect(compiled.querySelector('button[mat-flat-button]')).not.toBeNull();
    expect(compiled.querySelector('button.cancel-edit')).not.toBeNull();
  });

  it('keeps dates, transfers and notes stable during save and unlocks the draft after failure', async () => {
    const pending = new Subject<Stay>();
    stayApiService.updateStay.mockReturnValueOnce(pending).mockReturnValueOnce(of(stay));
    createComponent({ ...stay, arrivalTransferRequired: true });
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    const notes = page.querySelector<HTMLTextAreaElement>('textarea[name=notes]')!;
    const dates = Array.from(
      page.querySelectorAll<HTMLInputElement>('app-temporal-picker input[data-part]'),
    );
    const transfers = Array.from(
      page.querySelectorAll<HTMLInputElement>('.transfer-option input[type=checkbox]'),
    );
    expect(dates).toHaveLength(10);
    expect(transfers).toHaveLength(4);

    function enterNotes(value: string) {
      notes.value = value;
      notes.dispatchEvent(new Event('input', { bubbles: true }));
    }

    enterNotes('Draft that was submitted');
    await fixture.whenStable();
    component.submit();
    await fixture.whenStable();
    expect(notes.readOnly).toBe(true);
    expect(dates.every((date) => date.disabled)).toBe(true);
    expect(transfers.every((transfer) => transfer.disabled)).toBe(true);
    expect(stayApiService.updateStay).toHaveBeenLastCalledWith(
      'stay-1',
      expect.objectContaining({ notes: 'Draft that was submitted', arrivalTransferRequired: true }),
    );

    pending.error(new HttpErrorResponse({ status: 500 }));
    await fixture.whenStable();
    expect(notes.value).toBe('Draft that was submitted');
    expect(notes.readOnly).toBe(false);
    expect(dates.some((date) => date.disabled)).toBe(false);
    expect(transfers.some((transfer) => transfer.disabled)).toBe(false);
    enterNotes('Corrected draft');
    await fixture.whenStable();
    component.submit();
    expect(stayApiService.updateStay).toHaveBeenLastCalledWith(
      'stay-1',
      expect.objectContaining({ notes: 'Corrected draft', arrivalTransferRequired: true }),
    );
  });

  it('reflects persisted transfer need in one aggregate control and clears all hidden options together', () => {
    const transferStay = {
      ...stay,
      arrivalTransferRequired: true,
      departureTransferRequired: false,
      transferWaived: true,
      retainedTransferRate: '10',
      transferSuggestedAmount: '0',
    };
    createComponent(transferStay);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(component.transferAssistanceActive()).toBe(true);
    const assistanceOption = compiled.querySelector(
      '.date-transfer-row .transfer-assistance-control mat-checkbox',
    ) as HTMLElement;
    expect(assistanceOption).not.toBeNull();
    expect(assistanceOption.classList).toContain('transfer-option');
    expect(compiled.querySelector('.night-count')).toBeNull();
    expect(compiled.querySelector('.transfer-options-container')).not.toBeNull();
    expect(compiled.querySelectorAll('.transfer-options > mat-checkbox')).toHaveLength(3);
    expect(compiled.querySelectorAll('.transfer-options > .transfer-option')).toHaveLength(3);
    expect(compiled.querySelector('.transfer-options h3')).toBeNull();

    const departureOption = compiled.querySelectorAll(
      '.transfer-options .transfer-option',
    )[1] as HTMLElement;
    const transferChangeSpy = vi.spyOn(component, 'onTransferChange');
    departureOption.querySelector('label')!.click();
    expect(transferChangeSpy).toHaveBeenCalledOnce();
    expect(transferChangeSpy).toHaveBeenCalledWith('departure', true);
    expect(component.departureTransferRequired()).toBe(true);

    const assistanceChangeSpy = vi.spyOn(component, 'onTransferAssistanceChange');
    assistanceOption.querySelector('label')!.click();
    fixture.detectChanges();

    expect(assistanceChangeSpy).toHaveBeenCalledOnce();
    expect(assistanceChangeSpy).toHaveBeenCalledWith(false);
    expect(component.arrivalTransferRequired()).toBe(false);
    expect(component.departureTransferRequired()).toBe(false);
    expect(component.transferWaived()).toBe(false);
    expect(compiled.querySelector('.transfer-options')).toBeNull();
    expect(stayApiService.previewQuote).not.toHaveBeenCalled();

    stayApiService.updateStay.mockReturnValue(of(stay));
    component.submit();

    expect(stayApiService.updateStay).toHaveBeenCalledWith(
      'stay-1',
      expect.objectContaining({
        arrivalTransferRequired: false,
        transferWaived: false,
        keepAgreedPrice: true,
      }),
    );
  });

  it('keeps the existing agreement and previews only the legs explicitly selected after activating transfers', () => {
    stayApiService.previewQuote
      .mockReturnValueOnce(of({ total: '100' }))
      .mockReturnValue(of({ total: '120' }));
    stayApiService.updateStay.mockReturnValue(of(stay));
    createComponent();
    component.requestCurrentPricing();

    const page = fixture.nativeElement as HTMLElement;
    const assistance = page.querySelector<HTMLInputElement>('.transfer-assistance-control input')!;
    assistance.click();
    fixture.detectChanges();

    const [arrival, departure, waived] =
      page.querySelectorAll<HTMLInputElement>('.transfer-options input');
    expect([arrival.checked, departure.checked, waived.checked]).toEqual([false, false, false]);
    expect(waived.disabled).toBe(true);
    expect(stayApiService.previewQuote).toHaveBeenCalledOnce();
    expect(component.pricingPreview()?.total).toBe('100');
    expect(stayApiService.previewQuote.mock.lastCall?.[0]).not.toHaveProperty(
      'arrivalTransferRequired',
    );
    expect(stayApiService.previewQuote.mock.lastCall?.[0]).not.toHaveProperty(
      'departureTransferRequired',
    );

    component.submit();
    fixture.detectChanges();
    expect(stayApiService.updateStay).not.toHaveBeenCalled();
    expect(page.querySelector('#stay-edit-transfer-error')?.textContent).toContain(
      component.text().stays.pricing.selectTransferLeg,
    );
    expect(document.activeElement).toBe(arrival);

    arrival.click();
    fixture.detectChanges();
    expect(page.querySelector('#stay-edit-transfer-error')).toBeNull();
    expect(component.pricingPreview()?.total).toBe('120');
    expect(stayApiService.previewQuote).toHaveBeenLastCalledWith({
      startAt: '2099-01-02T10:00',
      endAt: '2099-01-09T10:00',
      catCount: 2,
      arrivalTransferRequired: true,
    });

    departure.click();
    waived.click();
    arrival.click();
    fixture.detectChanges();
    expect(waived.checked).toBe(true);
    expect(stayApiService.previewQuote).toHaveBeenLastCalledWith(
      expect.objectContaining({ departureTransferRequired: true, transferWaived: true }),
    );

    departure.focus();
    departure.click();
    fixture.detectChanges();
    expect(assistance.checked).toBe(true);
    expect(waived.checked).toBe(false);
    expect(waived.disabled).toBe(true);
    expect(document.activeElement).toBe(departure);

    assistance.click();
    fixture.detectChanges();
    assistance.click();
    fixture.detectChanges();
    const options = Array.from(page.querySelectorAll<HTMLInputElement>('.transfer-options input'));
    expect(options.map((option) => option.checked)).toEqual([false, false, false]);
    expect(options[2].disabled).toBe(true);

    options[0].click();
    component.submit();
    expect(stayApiService.updateStay).toHaveBeenCalledExactlyOnceWith('stay-1', {
      startAt: '2099-01-02T10:00',
      endAt: '2099-01-09T10:00',
      notes: 'needs quiet room',
      overrideVaccineConflicts: false,
      arrivalTransferRequired: true,
      keepAgreedPrice: true,
    });
  });

  it('keeps historically completed stays read-only even before their scheduled departure', () => {
    createComponent({ ...stay, status: 'CHECKED_OUT' });

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.stay-summary')?.textContent).toContain('Milo, Luna');
    expect(compiled.querySelector('.read-only-stay')?.textContent).toContain(
      component.text().stays.payments.readOnlyStay,
    );
    expect(compiled.querySelector('form')).toBeNull();

    component.submit();
    expect(stayApiService.updateStay).not.toHaveBeenCalled();
  });

  it('does not update when the end date is not after the start date', () => {
    createComponent();

    component.startAt.set('2099-01-09T10:00');
    component.endAt.set('2099-01-02T10:00');

    component.submit();
    fixture.detectChanges();

    expect(stayApiService.updateStay).not.toHaveBeenCalled();
    expect(component.error()).toBe(component.text().stays.edit.errors.endAfterStart);
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain(
      component.text().stays.edit.errors.endAfterStart,
    );
  });

  it('completes an accepted non-extending update without opening the vaccine dialog', () => {
    createComponent();
    stayApiService.updateStay.mockReturnValue(of(stay));

    component.startAt.set('2099-01-02T10:00');
    component.endAt.set('2099-01-09T10:00');
    component.notes.set('  ');

    component.submit();

    expect(stayApiService.updateStay).toHaveBeenCalledWith('stay-1', {
      startAt: '2099-01-02T10:00',
      endAt: '2099-01-09T10:00',
      notes: null,
      overrideVaccineConflicts: false,
      keepAgreedPrice: true,
    });
    expect(matDialog.open).not.toHaveBeenCalled();
    expect(component.submitting()).toBe(false);
  });

  it('shows update errors through shared Material error state', () => {
    createComponent();
    stayApiService.updateStay.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            error: { startAt: 'overlaps another stay' },
            status: 400,
          }),
      ),
    );

    component.startAt.set('2099-01-02T10:00');
    component.endAt.set('2099-01-09T10:00');

    component.submit();
    fixture.detectChanges();

    const message = component
      .text()
      .validation.checkField(component.text().stays.edit.startDateTime);
    expect(component.error()).toBe(message);
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain(message);
  });

  it('names the cat whose stay overlaps a rejected date edit', () => {
    stayApiService.updateStay.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: { code: 'STAY_DATES_OVERLAP', catName: 'Milo' },
          }),
      ),
    );
    createComponent();
    component.onEndAtChange('2099-01-15T10:00');
    component.submit();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain(
      component.text().stays.create.errors.bookingConflict('Milo'),
    );
    expect(component.endAt()).toBe('2099-01-15T10:00');
  });

  it('preserves values when an administrator cancels and keeps a later update normal', () => {
    createComponent();
    stayApiService.updateStay
      .mockReturnValueOnce(
        throwError(
          () =>
            new HttpErrorResponse({
              error: vaccineConflict,
              status: 409,
            }),
        ),
      )
      .mockReturnValueOnce(of(stay));

    component.startAt.set('2099-02-02T10:00');
    component.endAt.set('2099-02-09T10:00');
    component.notes.set('  updated notes  ');

    component.submit();

    expect(matDialog.open).toHaveBeenCalledWith(
      expect.any(Function),
      expect.objectContaining({
        data: {
          violations: vaccineConflict.violations,
          canOverride: true,
        },
      }),
    );

    dialogClosed.next(false);

    expect(stayApiService.updateStay).toHaveBeenCalledTimes(1);
    expect(component.startAt()).toBe('2099-02-02T10:00');
    expect(component.endAt()).toBe('2099-02-09T10:00');
    expect(component.notes()).toBe('  updated notes  ');

    component.submit();

    expect(stayApiService.updateStay).toHaveBeenNthCalledWith(2, 'stay-1', {
      startAt: '2099-02-02T10:00',
      endAt: '2099-02-09T10:00',
      notes: 'updated notes',
      overrideVaccineConflicts: false,
      keepAgreedPrice: true,
    });
  });

  it('retries once with the captured update when an administrator continues', () => {
    createComponent();
    stayApiService.updateStay
      .mockReturnValueOnce(
        throwError(
          () =>
            new HttpErrorResponse({
              error: vaccineConflict,
              status: 409,
            }),
        ),
      )
      .mockReturnValueOnce(of(stay));

    component.startAt.set('2099-02-02T10:00');
    component.endAt.set('2099-02-09T10:00');
    component.notes.set('updated notes');

    component.submit();
    dialogClosed.next(true);

    expect(stayApiService.updateStay).toHaveBeenNthCalledWith(2, 'stay-1', {
      startAt: '2099-02-02T10:00',
      endAt: '2099-02-09T10:00',
      notes: 'updated notes',
      overrideVaccineConflicts: true,
      keepAgreedPrice: true,
    });
    expect(stayApiService.updateStay).toHaveBeenCalledTimes(2);
  });

  it('does not retry an update for staff even if the dialog produces a continue result', () => {
    authSessionService.hasRole.mockReturnValue(false);
    createComponent();
    stayApiService.updateStay.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            error: vaccineConflict,
            status: 409,
          }),
      ),
    );

    component.startAt.set('2099-02-02T10:00');
    component.endAt.set('2099-02-09T10:00');

    component.submit();

    expect(matDialog.open).toHaveBeenCalledWith(
      expect.any(Function),
      expect.objectContaining({
        data: {
          violations: vaccineConflict.violations,
          canOverride: false,
        },
      }),
    );

    dialogClosed.next(true);

    expect(stayApiService.updateStay).toHaveBeenCalledTimes(1);
  });

  it('requires fresh vaccine approval when the date draft changes after an administrator sees a conflict', () => {
    stayApiService.updateStay.mockReturnValue(
      throwError(() => new HttpErrorResponse({ error: vaccineConflict, status: 409 })),
    );
    createComponent();
    component.onEndAtChange('2099-01-15T10:00');
    component.submit();
    expect(matDialog.open).toHaveBeenCalledOnce();

    component.onEndAtChange('2099-01-16T10:00');
    dialogClosed.next(true);
    expect(stayApiService.updateStay).toHaveBeenCalledTimes(1);
    expect(component.endAt()).toBe('2099-01-16T10:00');

    component.submit();
    expect(stayApiService.updateStay).toHaveBeenNthCalledWith(
      2,
      'stay-1',
      expect.objectContaining({ endAt: '2099-01-16T10:00', overrideVaccineConflicts: false }),
    );
    expect(matDialog.open).toHaveBeenCalledTimes(2);
  });

  it('keeps a staff date draft when the server rejects an edit that requires administration', () => {
    authSessionService.hasRole.mockReturnValue(false);
    stayApiService.updateStay.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 403 })),
    );
    createComponent();
    component.onEndAtChange('2099-01-15T10:00');
    component.submit();
    fixture.detectChanges();

    expect(component.endAt()).toBe('2099-01-15T10:00');
    expect(component.saveDisabled()).toBe(false);
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain(
      component.text().stays.pricing.errors.adminRequired,
    );
  });

  it('uses the generic error path when the administrator update retry fails', () => {
    createComponent();
    stayApiService.updateStay
      .mockReturnValueOnce(
        throwError(
          () =>
            new HttpErrorResponse({
              error: vaccineConflict,
              status: 409,
            }),
        ),
      )
      .mockReturnValueOnce(
        throwError(
          () =>
            new HttpErrorResponse({
              error: 'Stay still conflicts',
              status: 409,
            }),
        ),
      )
      .mockReturnValueOnce(of(stay));

    component.startAt.set('2099-02-02T10:00');
    component.endAt.set('2099-02-09T10:00');

    component.submit();
    dialogClosed.next(true);

    expect(matDialog.open).toHaveBeenCalledTimes(1);
    expect(component.error()).toBe(component.text().stays.edit.errors.updateFailed);
    expect(component.submitting()).toBe(false);

    component.submit();

    expect(stayApiService.updateStay).toHaveBeenNthCalledWith(
      3,
      'stay-1',
      expect.objectContaining({ overrideVaccineConflicts: false }),
    );
  });

  it('shows a departure before actual arrival next to the departure input', () => {
    const invalidDates = new HttpErrorResponse({
      status: 400,
      error: { code: 'STAY_END_BEFORE_ACTUAL_ARRIVAL' },
    });
    stayApiService.updateStay.mockReturnValue(throwError(() => invalidDates));
    createComponent();
    component.submit();
    fixture.detectChanges();

    const departure = fixture.nativeElement.querySelector(
      'app-temporal-picker:has(input[name="endAt"]) [data-part=day]',
    );
    expect(departure.getAttribute('aria-describedby')).toBe('stay-departure-before-actual-arrival');
    expect(
      fixture.nativeElement.querySelector('#stay-departure-before-actual-arrival')?.textContent,
    ).toMatch(/actual arrival|ingreso real/i);
    expect(component.saveDisabled()).toBe(true);
  });

  it('clears a pricing-preview error and can retry the same draft after changing language', () => {
    stayApiService.previewQuote
      .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })))
      .mockReturnValueOnce(of({ total: '180000' }));
    createComponent();
    component.onEndAtChange('2099-01-15T10:00');
    const pricingPanel = (fixture.nativeElement as HTMLElement).querySelector('.pricing-panel')!;
    pricingPanel.querySelector('button')!.click();
    fixture.detectChanges();

    expect(pricingPanel.textContent).toContain(component.text().stays.pricing.errors.previewFailed);

    TestBed.inject(I18nService).toggleLanguage();
    fixture.detectChanges();

    expect(component.previewError()).toBeNull();
    pricingPanel.querySelector('button')!.click();
    fixture.detectChanges();
    expect(stayApiService.previewQuote).toHaveBeenLastCalledWith(
      expect.objectContaining({ endAt: '2099-01-15T10:00' }),
    );
    expect(pricingPanel.textContent).toContain(component.formatMoney('180000'));
  });

  it('shows a new suggestion without changing the existing agreement when dates change', () => {
    createComponent({ ...stay, agreedAmount: '170000' });
    stayApiService.previewQuote.mockReturnValue(of({ total: '180000' }));
    const updatedStay = { ...stay, endAt: '2099-01-15T10:00:00', agreedAmount: '170000' };
    stayApiService.updateStay.mockReturnValue(of(updatedStay));
    const saved = vi.fn();
    component.saved.subscribe(saved);

    component.onEndAtChange('2099-01-15T10:00');
    expect(stayApiService.previewQuote).not.toHaveBeenCalled();
    const pricingPanel = (fixture.nativeElement as HTMLElement).querySelector('.pricing-panel')!;
    pricingPanel.querySelector('button')!.click();
    fixture.detectChanges();

    expect(stayApiService.previewQuote).toHaveBeenCalledWith(
      expect.objectContaining({ endAt: '2099-01-15T10:00', catCount: 2 }),
    );
    expect(pricingPanel.textContent).toContain(component.formatMoney('170000'));
    expect(pricingPanel.textContent).toContain(component.formatMoney('180000'));
    expect(pricingPanel.textContent).toContain(component.bookingText().agreementKept);
    component.submit();
    expect(stayApiService.updateStay).toHaveBeenCalledWith('stay-1', {
      startAt: '2099-01-02T10:00',
      endAt: '2099-01-15T10:00',
      notes: 'needs quiet room',
      keepAgreedPrice: true,
      overrideVaccineConflicts: false,
    });
    expect(saved).toHaveBeenCalledWith(updatedStay);
  });

  it('shows only the current suggestion when a preview for an earlier draft arrives late', () => {
    const previousPreview = new Subject<{ total: string }>();
    stayApiService.previewQuote
      .mockReturnValueOnce(previousPreview)
      .mockReturnValueOnce(of({ total: '190000' }));
    createComponent({ ...stay, agreedAmount: '170000' });

    component.requestCurrentPricing();
    component.onEndAtChange('2099-01-15T10:00');
    previousPreview.next({ total: '180000' });
    fixture.detectChanges();

    const pricingPanel = (fixture.nativeElement as HTMLElement).querySelector('.pricing-panel')!;
    expect(pricingPanel.textContent).toContain(component.formatMoney('170000'));
    expect(pricingPanel.textContent).toContain(component.formatMoney('190000'));
    expect(pricingPanel.textContent).not.toContain(component.formatMoney('180000'));
  });
});
