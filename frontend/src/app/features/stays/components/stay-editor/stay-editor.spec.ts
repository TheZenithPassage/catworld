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
    editRevision: 'original-edit',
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
    getStayById: vi.fn(),
    updateStay: vi.fn(),
    previewQuote: vi.fn(),
  };

  const authSessionService = {
    hasRole: vi.fn(),
    sessionResumed: new Subject<void>(),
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

  it('keeps a transfer reselected with the same leg in the unsaved draft', () => {
    const saved = { ...stay, arrivalTransferRequired: true, transferWaived: false };
    stayApiService.updateStay.mockReturnValue(of(saved));
    createComponent(saved);
    expect(component.hasUnsavedChanges()).toBe(false);

    component.onTransferChange('arrival', false);
    component.onTransferChange('arrival', true);

    expect(component.hasUnsavedChanges()).toBe(true);
    component.submit();
    expect(stayApiService.updateStay).toHaveBeenCalledExactlyOnceWith(
      saved.stayId,
      expect.objectContaining({
        arrivalTransferRequired: true,
        restartTransferSelection: true,
        keepAgreedPrice: true,
      }),
    );
    expect(component.hasUnsavedChanges()).toBe(false);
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
      expectedEditRevision: 'original-edit',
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
      expectedEditRevision: 'original-edit',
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
      expectedEditRevision: 'original-edit',
      startAt: '2099-02-02T10:00',
      endAt: '2099-02-09T10:00',
      notes: 'updated notes',
      overrideVaccineConflicts: false,
      keepAgreedPrice: true,
    });
  });

  it('retries once with the captured update when an administrator continues', () => {
    createComponent({ ...stay, arrivalTransferRequired: true });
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
    component.onTransferChange('arrival', false);
    component.onTransferChange('arrival', true);

    component.submit();
    dialogClosed.next(true);

    expect(stayApiService.updateStay).toHaveBeenNthCalledWith(2, 'stay-1', {
      expectedEditRevision: 'original-edit',
      startAt: '2099-02-02T10:00',
      endAt: '2099-02-09T10:00',
      notes: 'updated notes',
      arrivalTransferRequired: true,
      restartTransferSelection: true,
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

  it('keeps the draft after a failed conflict read and applies the saved schedule before a new save', async () => {
    const latest = { ...stay, editRevision: 'new-edit', endAt: '2099-01-09T16:00:00' };
    stayApiService.updateStay.mockReturnValueOnce(staleUpdate()).mockReturnValueOnce(of(latest));
    stayApiService.getStayById
      .mockReturnValueOnce(throwError(() => new Error('Offline')))
      .mockReturnValueOnce(of(latest));
    createComponent();
    component.updateNotes('My separate draft');
    component.submit();
    await fixture.whenStable();

    const page = fixture.nativeElement as HTMLElement;
    const review = page.querySelector('app-edit-conflict-review')!;
    expect(review.contains(document.activeElement)).toBe(true);
    expect(component.saveDisabled()).toBe(true);
    expect(component.notes()).toBe('My separate draft');
    component.submit();
    expect(stayApiService.updateStay).toHaveBeenCalledTimes(1);

    review.querySelector('button')!.click();
    fixture.detectChanges();
    expect(review.textContent).toContain('16:00');
    expect(review.textContent).toContain('10:00');
    expect(review.querySelectorAll('mat-radio-button')).toHaveLength(0);
    review.querySelector('button')!.click();
    fixture.detectChanges();
    expect(component.endAt()).toBe('2099-01-09T16:00');
    expect(component.notes()).toBe('My separate draft');
    expect(stayApiService.updateStay).toHaveBeenCalledTimes(1);

    component.submit();
    expect(stayApiService.updateStay).toHaveBeenNthCalledWith(
      2,
      'stay-1',
      expect.objectContaining({
        expectedEditRevision: 'new-edit',
        endAt: '2099-01-09T16:00',
        notes: 'My separate draft',
        overrideVaccineConflicts: false,
      }),
    );
  });

  it('keeps matching edits to notes and both times until the operator gives up a value', () => {
    const matching = {
      ...stay,
      editRevision: 'matching-edit',
      startAt: '2099-01-02T11:00',
      endAt: '2099-01-09T11:00',
      notes: 'My notes',
    };
    const changed = {
      ...matching,
      editRevision: 'changed-edit',
      startAt: '2099-01-02T12:00',
      endAt: '2099-01-09T12:00',
      notes: 'Someone else’s notes',
    };
    const latest = { ...changed, editRevision: 'latest-edit', endAt: '2099-01-09T13:00' };
    stayApiService.updateStay
      .mockReturnValueOnce(staleUpdate())
      .mockReturnValueOnce(staleUpdate())
      .mockReturnValueOnce(staleUpdate())
      .mockReturnValueOnce(of(latest));
    stayApiService.getStayById
      .mockReturnValueOnce(of(matching))
      .mockReturnValueOnce(of(changed))
      .mockReturnValueOnce(of(latest));
    createComponent();
    component.onStartAtChange(matching.startAt);
    component.onEndAtChange(matching.endAt);
    component.updateNotes(matching.notes);

    const page = fixture.nativeElement as HTMLElement;
    const review = () => page.querySelector('app-edit-conflict-review')!;
    component.submit();
    fixture.detectChanges();
    expect(review().querySelectorAll('mat-radio-group')).toHaveLength(0);
    review().querySelector('button')!.click();
    fixture.detectChanges();

    component.submit();
    fixture.detectChanges();
    const groups = review().querySelectorAll('mat-radio-group');
    expect(review().textContent).toContain(matching.notes);
    expect(groups).toHaveLength(3);
    expect(review().querySelector('button')?.disabled).toBe(true);
    groups[0].querySelector<HTMLInputElement>('input[value=draft]')!.click();
    groups[1].querySelector<HTMLInputElement>('input[value=saved]')!.click();
    groups[2].querySelector<HTMLInputElement>('input[value=draft]')!.click();
    fixture.detectChanges();
    review().querySelector('button')!.click();
    fixture.detectChanges();

    component.submit();
    fixture.detectChanges();
    expect(review().querySelectorAll('mat-radio-group')).toHaveLength(0);
    review().querySelector('button')!.click();
    fixture.detectChanges();
    component.submit();
    expect(stayApiService.updateStay).toHaveBeenNthCalledWith(
      4,
      'stay-1',
      expect.objectContaining({
        expectedEditRevision: latest.editRevision,
        startAt: matching.startAt,
        endAt: latest.endAt,
        notes: matching.notes,
      }),
    );
  });

  it.each(['untouched', 'remove assistance', 'remove the last leg'] as const)(
    'distinguishes an untouched paid transfer from a new selection after %s',
    (action) => {
      const initial = { ...stay, arrivalTransferRequired: true, transferWaived: false };
      const latest = {
        ...initial,
        editRevision: 'waived-edit',
        endAt: '2099-01-09T15:00',
        transferWaived: true,
      };
      stayApiService.updateStay.mockReturnValueOnce(staleUpdate()).mockReturnValueOnce(of(latest));
      stayApiService.getStayById.mockReturnValue(of(latest));
      createComponent(initial);
      if (action === 'remove assistance') {
        component.onTransferAssistanceChange(false);
        component.onTransferAssistanceChange(true);
      } else if (action === 'remove the last leg') {
        component.onTransferChange('arrival', false);
      }
      const choseTransferAgain = action !== 'untouched';
      if (choseTransferAgain) component.onTransferChange('arrival', true);
      component.onEndAtChange('2099-01-09T11:00');
      component.onEndAtChange('2099-01-09T10:00');
      component.updateNotes('My separate draft');
      component.submit();
      fixture.detectChanges();

      expect(stayApiService.updateStay.mock.calls[0][1].restartTransferSelection).toBe(
        choseTransferAgain ? true : undefined,
      );
      const page = fixture.nativeElement as HTMLElement;
      const review = page.querySelector('app-edit-conflict-review')!;
      const apply = review.querySelector('button')!;
      expect(review.querySelectorAll('mat-radio-group')).toHaveLength(choseTransferAgain ? 1 : 0);
      expect(apply.disabled).toBe(choseTransferAgain);
      if (choseTransferAgain) {
        review.querySelector<HTMLInputElement>('input[value=draft]')!.click();
        fixture.detectChanges();
      }
      apply.click();
      fixture.detectChanges();
      component.submit();

      expect(stayApiService.updateStay).toHaveBeenNthCalledWith(
        2,
        'stay-1',
        expect.objectContaining({
          expectedEditRevision: latest.editRevision,
          endAt: latest.endAt,
          notes: 'My separate draft',
          arrivalTransferRequired: true,
          transferWaived: !choseTransferAgain,
        }),
      );
      expect(stayApiService.updateStay.mock.calls[1][1].restartTransferSelection).toBe(
        choseTransferAgain ? true : undefined,
      );
    },
  );

  it.each([true, false])(
    'keeps reselected transfer across reviews (initial waiver %s)',
    (initialWaiver) => {
      const matching = {
        ...stay,
        arrivalTransferRequired: true,
        transferWaived: false,
        editRevision: 'paid-edit',
      };
      const waivedAgain = { ...matching, transferWaived: true, editRevision: 'waived-edit' };
      stayApiService.updateStay
        .mockReturnValueOnce(staleUpdate())
        .mockReturnValueOnce(staleUpdate())
        .mockReturnValueOnce(of(waivedAgain));
      stayApiService.getStayById
        .mockReturnValueOnce(of(matching))
        .mockReturnValueOnce(of(waivedAgain));
      createComponent({ ...stay, arrivalTransferRequired: true, transferWaived: initialWaiver });
      component.onTransferAssistanceChange(false);
      component.onTransferAssistanceChange(true);
      component.onTransferChange('arrival', true);

      const page = fixture.nativeElement as HTMLElement;
      const review = () => page.querySelector('app-edit-conflict-review')!;
      component.submit();
      fixture.detectChanges();
      expect(review().querySelectorAll('mat-radio-group')).toHaveLength(0);
      review().querySelector('button')!.click();
      fixture.detectChanges();

      component.submit();
      fixture.detectChanges();
      expect(review().querySelectorAll('mat-radio-group')).toHaveLength(1);
      expect(review().querySelector('button')?.disabled).toBe(true);
      expect(component.transferWaived()).toBe(false);
      review().querySelector<HTMLInputElement>('input[value=draft]')!.click();
      fixture.detectChanges();
      review().querySelector('button')!.click();
      fixture.detectChanges();

      component.submit();
      expect(stayApiService.updateStay).toHaveBeenNthCalledWith(
        3,
        'stay-1',
        expect.objectContaining({
          expectedEditRevision: waivedAgain.editRevision,
          arrivalTransferRequired: true,
          transferWaived: false,
          restartTransferSelection: true,
        }),
      );
    },
  );

  it('follows later transfer updates after choosing the saved transfer', () => {
    const initial = { ...stay, arrivalTransferRequired: true, transferWaived: false };
    const waived = { ...initial, transferWaived: true, editRevision: 'waived-edit' };
    const latest = { ...waived, departureTransferRequired: true, editRevision: 'round-trip-edit' };
    stayApiService.updateStay.mockReturnValue(staleUpdate());
    stayApiService.getStayById.mockReturnValueOnce(of(waived)).mockReturnValueOnce(of(latest));
    createComponent(initial);
    component.onTransferAssistanceChange(false);
    component.onTransferAssistanceChange(true);
    component.onTransferChange('arrival', true);
    component.submit();
    fixture.detectChanges();

    const page = fixture.nativeElement as HTMLElement;
    const review = () => page.querySelector('app-edit-conflict-review')!;
    review().querySelector<HTMLInputElement>('input[value=saved]')!.click();
    fixture.detectChanges();
    review().querySelector('button')!.click();
    fixture.detectChanges();

    component.submit();
    fixture.detectChanges();
    expect(stayApiService.updateStay.mock.calls[1][1]).not.toHaveProperty(
      'restartTransferSelection',
    );
    expect(review().querySelectorAll('mat-radio-group')).toHaveLength(0);
    review().querySelector('button')!.click();
    expect(component.departureTransferRequired()).toBe(true);
    expect(component.transferWaived()).toBe(true);
  });

  it('resolves transfer choices together after a vaccine retry conflicts', () => {
    const latest = { ...stay, editRevision: 'new-edit' };
    stayApiService.updateStay
      .mockReturnValueOnce(
        throwError(() => new HttpErrorResponse({ status: 409, error: vaccineConflict })),
      )
      .mockReturnValueOnce(staleUpdate())
      .mockReturnValueOnce(of(latest));
    stayApiService.getStayById.mockReturnValue(of(latest));
    createComponent({ ...stay, arrivalTransferRequired: true, transferWaived: true });
    component.onEndAtChange('2099-01-10T10:00');
    component.onTransferChange('departure', true);
    component.submit();
    dialogClosed.next(true);
    fixture.detectChanges();

    expect(stayApiService.updateStay).toHaveBeenNthCalledWith(
      2,
      'stay-1',
      expect.objectContaining({
        expectedEditRevision: 'original-edit',
        overrideVaccineConflicts: true,
      }),
    );
    const page = fixture.nativeElement as HTMLElement;
    const review = page.querySelector('app-edit-conflict-review')!;
    const [saved, draft] = review.querySelectorAll<HTMLInputElement>('input[type=radio]');
    expect(saved).toBeDefined();
    expect(draft).toBeDefined();
    expect(review.querySelectorAll('mat-radio-group')).toHaveLength(1);
    expect(review.querySelector('button')?.disabled).toBe(true);
    saved.click();
    fixture.detectChanges();
    review.querySelector('button')!.click();
    fixture.detectChanges();

    expect(component.endAt()).toBe('2099-01-10T10:00');
    expect(component.transferAssistanceActive()).toBe(false);
    component.onTransferAssistanceChange(true);
    expect(component.arrivalTransferRequired()).toBe(false);
    expect(component.departureTransferRequired()).toBe(false);
    expect(component.transferWaived()).toBe(false);
    component.onTransferChange('arrival', true);
    component.submit();
    expect(stayApiService.updateStay).toHaveBeenNthCalledWith(
      3,
      'stay-1',
      expect.objectContaining({
        expectedEditRevision: 'new-edit',
        overrideVaccineConflicts: false,
        arrivalTransferRequired: true,
      }),
    );
  });

  it.each(['stale revision', 'closed stay'])(
    'keeps the draft when %s leads to a cancelled stay',
    async (rejection) => {
      const savedStay = new Subject<Stay>();
      stayApiService.updateStay.mockReturnValue(
        rejection === 'closed stay'
          ? throwError(
              () =>
                new HttpErrorResponse({ status: 409, error: 'Closed stays cannot be modified' }),
            )
          : staleUpdate(),
      );
      stayApiService.getStayById.mockReturnValue(savedStay);
      createComponent();
      component.onEndAtChange('2099-01-11T12:00');
      component.updateNotes('My draft notes');
      component.submit();
      await fixture.whenStable();

      const page = fixture.nativeElement as HTMLElement;
      expect(page.querySelector('app-edit-conflict-review')).not.toBeNull();
      savedStay.next({
        ...stay,
        status: 'CANCELLED',
        editRevision: rejection === 'closed stay' ? stay.editRevision : 'cancelled-edit',
      });
      await fixture.whenStable();

      const notice = page.querySelector('.read-only-stay');
      expect(notice?.textContent).toContain(component.text().stays.edit.closedReview);
      expect(document.activeElement).toBe(notice);
      expect(page.querySelector('app-edit-conflict-review, #update-stay-submit')).toBeNull();
      expect(page.querySelector<HTMLTextAreaElement>('textarea')?.value).toBe('My draft notes');
      expect(component.endAt()).toBe('2099-01-11T12:00');
      expect(page.querySelector<HTMLButtonElement>('.cancel-edit')?.disabled).toBe(false);
      component.submit();
      expect(stayApiService.updateStay).toHaveBeenCalledTimes(1);
    },
  );

  it('preserves the unmerged draft when scheduled status closes editing during comparison', () => {
    stayApiService.updateStay.mockReturnValue(staleUpdate());
    stayApiService.getStayById.mockReturnValue(
      of({ ...stay, endAt: '2099-01-09T16:00', editRevision: 'new-edit' }),
    );
    createComponent();
    component.updateNotes('My draft notes');
    component.submit();
    fixture.detectChanges();

    const page = fixture.nativeElement as HTMLElement;
    const apply = page.querySelector<HTMLButtonElement>('app-edit-conflict-review button')!;
    expect(apply.disabled).toBe(false);
    fixture.componentRef.setInput('editAllowed', false);
    apply.click();
    fixture.detectChanges();

    expect(page.querySelector('app-edit-conflict-review, #update-stay-submit')).toBeNull();
    expect(page.querySelector('.read-only-stay')?.textContent).toContain(
      component.text().stays.edit.closedReview,
    );
    expect(component.endAt()).toBe('2099-01-09T10:00');
    expect(component.notes()).toBe('My draft notes');
    expect(stayApiService.updateStay).toHaveBeenCalledTimes(1);
  });

  it('requires a new choice when the date or transfer draft changes after a choice was recorded', () => {
    stayApiService.updateStay.mockReturnValue(staleUpdate());
    stayApiService.getStayById.mockReturnValue(
      of({
        ...stay,
        endAt: '2099-01-09T16:00',
        departureTransferRequired: true,
        editRevision: 'new-edit',
      }),
    );
    createComponent();
    component.onEndAtChange('2099-01-09T18:00');
    component.onTransferAssistanceChange(true);
    component.onTransferChange('arrival', true);
    component.submit();
    fixture.detectChanges();

    const page = fixture.nativeElement as HTMLElement;
    const review = page.querySelector('app-edit-conflict-review')!;
    const [savedDate, draftDate, savedTransfer, draftTransfer] =
      review.querySelectorAll<HTMLInputElement>('input[type=radio]');
    savedDate.click();
    savedTransfer.click();
    fixture.detectChanges();
    const apply = review.querySelector('button')!;
    expect(apply.disabled).toBe(false);

    component.onEndAtChange('2099-01-09T10:00');
    draftDate.click();
    apply.click();
    component.onTransferChange('waived', true);
    fixture.detectChanges();
    expect(apply.disabled).toBe(true);
    expect(savedDate.checked).toBe(false);
    expect(savedTransfer.checked).toBe(false);
    draftDate.click();
    draftTransfer.click();
    fixture.detectChanges();
    apply.click();

    expect(component.endAt()).toBe('2099-01-09T10:00');
    expect(component.arrivalTransferRequired()).toBe(true);
    expect(component.departureTransferRequired()).toBe(false);
    expect(component.transferWaived()).toBe(true);
  });

  function staleUpdate() {
    return throwError(
      () => new HttpErrorResponse({ status: 409, error: { code: 'STAY_EDIT_STALE' } }),
    );
  }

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

  it('requires fresh vaccine approval when a transfer is reselected with the same final legs', () => {
    stayApiService.updateStay
      .mockReturnValueOnce(
        throwError(() => new HttpErrorResponse({ error: vaccineConflict, status: 409 })),
      )
      .mockReturnValueOnce(of(stay));
    createComponent({ ...stay, arrivalTransferRequired: true });
    component.onEndAtChange('2099-01-15T10:00');
    component.submit();
    expect(matDialog.open).toHaveBeenCalledOnce();

    component.onTransferChange('arrival', false);
    component.onTransferChange('arrival', true);
    dialogClosed.next(true);
    expect(stayApiService.updateStay).toHaveBeenCalledTimes(1);

    component.submit();
    expect(stayApiService.updateStay).toHaveBeenNthCalledWith(
      2,
      'stay-1',
      expect.objectContaining({
        arrivalTransferRequired: true,
        restartTransferSelection: true,
        overrideVaccineConflicts: false,
      }),
    );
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
      expectedEditRevision: 'original-edit',
      startAt: '2099-01-02T10:00',
      endAt: '2099-01-15T10:00',
      notes: 'needs quiet room',
      keepAgreedPrice: true,
      overrideVaccineConflicts: false,
    });
    expect(saved).toHaveBeenCalledWith(updatedStay);
  });

  it('quotes current pricing and keeps the saved transfer basis when a leg stays selected', () => {
    createComponent({ ...stay, arrivalTransferRequired: true, retainedTransferRate: '20' });
    stayApiService.previewQuote.mockReturnValue(of({ total: '150', transferRate: '50' }));
    stayApiService.updateStay.mockReturnValue(of(stay));

    component.requestCurrentPricing();
    expect(component.pricingPreview()?.transferRate).toBe('50');
    expect(stayApiService.previewQuote.mock.lastCall?.[0]).not.toHaveProperty(
      'restartTransferSelection',
    );

    component.onTransferChange('departure', true);
    component.onTransferChange('arrival', false);
    component.submit();
    expect(stayApiService.updateStay.mock.lastCall?.[1]).toMatchObject({
      arrivalTransferRequired: false,
      departureTransferRequired: true,
      keepAgreedPrice: true,
    });
    expect(stayApiService.updateStay.mock.lastCall?.[1]).not.toHaveProperty(
      'restartTransferSelection',
    );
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
