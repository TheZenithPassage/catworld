import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';
import { vi } from 'vitest';

import { AuthSessionService } from '../../../../core/auth/auth-session.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { NightlyReferenceRateApiService } from '../../services/nightly-reference-rate-api.service';
import { LitterRateApiService } from '../../services/litter-rate-api.service';
import { TransferRateApiService } from '../../services/transfer-rate-api.service';
import { INITIAL_NIGHTLY_RATE_PERIOD } from '../../models/nightly-reference-rate.model';
import { NightlyRateManagementPage } from './nightly-rate-management-page';

const currentRates = [
  { key: 'ONE_CAT', nightlyRate: '45' },
  { key: 'ONE_CAT_7_TO_14', nightlyRate: null },
  { key: 'ONE_CAT_15_TO_29', nightlyRate: '40' },
  { key: 'ONE_CAT_30_PLUS', nightlyRate: null },
  { key: 'TWO_CATS', nightlyRate: '70' },
  { key: 'THREE_PLUS_CATS', nightlyRate: '90' },
] as const;
const currentPeriod = {
  effectiveFrom: INITIAL_NIGHTLY_RATE_PERIOD,
  current: true,
  rates: currentRates,
};

describe('NightlyRateManagementPage', () => {
  let fixture: ComponentFixture<NightlyRateManagementPage>;
  let component: NightlyRateManagementPage;
  let api: {
    getPeriods: ReturnType<typeof vi.fn>;
    createPeriod: ReturnType<typeof vi.fn>;
    configureRate: ReturnType<typeof vi.fn>;
    clearRate: ReturnType<typeof vi.fn>;
  };
  let auth: AuthSessionService;
  let litterApi: {
    getCurrentRate: ReturnType<typeof vi.fn>;
    configureRate: ReturnType<typeof vi.fn>;
    clearRate: ReturnType<typeof vi.fn>;
  };
  let transferApi: {
    getCurrentRate: ReturnType<typeof vi.fn>;
    configureRate: ReturnType<typeof vi.fn>;
    clearRate: ReturnType<typeof vi.fn>;
  };

  async function create(
    role: 'ADMIN' | 'STAFF' = 'ADMIN',
    rates: unknown = currentRates,
  ): Promise<void> {
    localStorage.setItem('catworld.language', 'en');
    api = {
      getPeriods: vi.fn().mockReturnValue(of([{ ...currentPeriod, rates }])),
      createPeriod: vi.fn(),
      configureRate: vi.fn().mockReturnValue(of(currentRates[0])),
      clearRate: vi.fn().mockReturnValue(of(undefined)),
    };
    transferApi = {
      getCurrentRate: vi.fn().mockReturnValue(of({ transferRate: null })),
      configureRate: vi.fn().mockReturnValue(of({ transferRate: '25' })),
      clearRate: vi.fn().mockReturnValue(of(undefined)),
    };
    litterApi = {
      getCurrentRate: vi.fn().mockReturnValue(of({ litterRatePerKg: null })),
      configureRate: vi
        .fn()
        .mockImplementation((litterRatePerKg: string) => of({ litterRatePerKg })),
      clearRate: vi.fn().mockReturnValue(of(undefined)),
    };
    await TestBed.configureTestingModule({
      imports: [NightlyRateManagementPage],
      providers: [
        provideNoopAnimations(),
        { provide: NightlyReferenceRateApiService, useValue: api },
        { provide: TransferRateApiService, useValue: transferApi },
        { provide: LitterRateApiService, useValue: litterApi },
      ],
    }).compileComponents();
    auth = TestBed.inject(AuthSessionService);
    auth.login({ accountId: role, username: role.toLowerCase(), role }, 'test-csrf');
    fixture = TestBed.createComponent(NightlyRateManagementPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  afterEach(() => TestBed.resetTestingModule());

  it('renders exact categories, configured values, unavailable state, and whole-stay meaning', async () => {
    await create('STAFF');
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('One cat — under 7 nights');
    expect(text).toContain('One cat — 7–14 nights');
    expect(text).toContain('One cat — 15–29 nights');
    expect(text).toContain('One cat — 30+ nights');
    expect(text).toContain('Two cats');
    expect(text).toContain('Three or more cats');
    expect(text).not.toContain('Exactly three cats');
    expect(text).toContain('45');
    expect(text).toContain('Temporarily unavailable');
    expect(text).toContain('covers all cats on the same stay');
    expect(text).not.toContain('Amount for each arrival or departure leg.');
  });

  it('keeps STAFF read-only while preserving all categories', async () => {
    await create('STAFF');
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelectorAll('mat-card').length).toBe(8);
    expect(root.textContent).toContain('Transfers');
    expect(root.textContent).toContain('CatWorld litter');
    expect(root.textContent).toContain('Price per leg');
    expect(root.textContent).toContain('Price per kg');
    expect(root.querySelector('input')).toBeNull();
    expect(root.querySelector('.rate-actions')).toBeNull();
  });

  it('shows ADMIN mutation controls for configured and unavailable categories', async () => {
    await create();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelectorAll('mat-card').length).toBe(8);
    expect(root.querySelectorAll('input[id^="nightly-rate-"]').length).toBe(6);
    expect(root.querySelector('#nightly-rate-ONE_CAT_15_TO_29')).not.toBeNull();
    expect(root.textContent).toContain('Transfers');
    expect(root.textContent).toContain('Change');
    expect(root.textContent).toContain('Configure');
    expect(root.textContent).toContain('Clear rate');
  });

  it('returns to the first invalid field when a new period cannot be saved', async () => {
    await create();
    component.startPeriod();
    fixture.detectChanges();
    component.savePeriod();
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    expect(document.activeElement?.getAttribute('data-part')).toBe('day');
    expect(document.activeElement?.getAttribute('aria-describedby')).toBe('period-error');

    component.setEffectiveFrom('2027-01-01');
    component.setNewPeriodRate('ONE_CAT', 'bad');
    component.savePeriod();
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    expect(document.activeElement?.id).toBe('newRate-ONE_CAT');
    expect(api.createPeriod).not.toHaveBeenCalled();
  });

  it('creates a future period with the edited rates and selects it on refresh', async () => {
    await create();
    const effectiveFrom = '2027-01-01';
    const newRates = currentRates.map((rate) =>
      rate.key === 'ONE_CAT' ? { ...rate, nightlyRate: '55' } : rate,
    );
    const period = { effectiveFrom, current: false, rates: newRates };
    api.getPeriods.mockReturnValueOnce(of([period, currentPeriod]));
    api.createPeriod.mockReturnValueOnce(of(period));

    component.startPeriod();
    component.setEffectiveFrom(effectiveFrom);
    component.setNewPeriodRate('ONE_CAT', '55');
    component.savePeriod();
    fixture.detectChanges();

    expect(api.createPeriod).toHaveBeenCalledWith(effectiveFrom, {
      ONE_CAT: '55',
      ONE_CAT_7_TO_14: null,
      ONE_CAT_15_TO_29: '40',
      ONE_CAT_30_PLUS: null,
      TWO_CATS: '70',
      THREE_PLUS_CATS: '90',
    });
    expect(component.selectedPeriod()).toBe(effectiveFrom);
    expect(component.rate('ONE_CAT')).toBe('55');
    const page = fixture.nativeElement as HTMLElement;
    const twoCats = page.querySelector('[data-practice="rate-summary-TWO_CATS"]')!;
    const extraScope = () =>
      Array.from(page.querySelectorAll('[data-practice="rate-extras"] .rate-scope'), (node) =>
        node.textContent?.trim(),
      );
    expect(twoCats.textContent).toContain(component.selectedPeriodLabel());
    expect(extraScope()).toEqual(['All periods', 'All periods']);
    component.selectPeriod(INITIAL_NIGHTLY_RATE_PERIOD);
    fixture.detectChanges();
    expect(component.rate('ONE_CAT')).toBe('45');
    expect(twoCats.querySelector('.rate-scope')).toBeNull();
    expect(extraScope()).toEqual(['All periods', 'All periods']);
  });

  it('keeps the diagnostics with the invalid period fields while correcting its draft', async () => {
    await create();
    const effectiveFrom = '2027-01-01';
    const root = fixture.nativeElement as HTMLElement;
    component.startPeriod();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const editor = root.querySelector<HTMLFormElement>('.period-editor')!;
    const editRate = (key: string, value: string) => {
      const input = editor.querySelector<HTMLInputElement>('#newRate-' + key)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    editRate('ONE_CAT', '-1');
    editor.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();
    const periodCopy = component.text().nightlyRates.periods;
    const rateCopy = component.text().nightlyRates.form.errors;
    expect(editor.querySelector('.field-error')?.textContent).toContain(periodCopy.invalidDate);
    expect(editor.querySelector('.new-rate-error')?.textContent).toContain(rateCopy.positiveWhole);
    editRate('TWO_CATS', '75');
    expect(editor.querySelector('.field-error')?.textContent).toContain(periodCopy.invalidDate);
    editRate('ONE_CAT', '1.5');
    expect(editor.querySelector('.new-rate-error')?.textContent).toContain(rateCopy.positiveWhole);
    editRate('ONE_CAT', '55');
    expect(editor.querySelector('.new-rate-error')).toBeNull();
    expect(api.createPeriod).not.toHaveBeenCalled();

    api.createPeriod.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 409 })));
    component.setEffectiveFrom(effectiveFrom);
    component.savePeriod();
    fixture.detectChanges();
    expect(editor.querySelector('.field-error')?.textContent).toContain(periodCopy.duplicateDate);
    editRate('ONE_CAT', '60');
    expect(editor.querySelector('.field-error')?.textContent).toContain(periodCopy.duplicateDate);
    component.setEffectiveFrom('2027-01-02');
    fixture.detectChanges();
    expect(editor.querySelector('.field-error')).toBeNull();
  });

  it('lets an administrator configure and clear an exact whole-peso litter rate', async () => {
    await create();
    const root = fixture.nativeElement as HTMLElement;
    const input = root.querySelector<HTMLInputElement>('#litter-rate')!;
    const card = input.closest('mat-card')!;
    const set = (value: string) => {
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    set('9.5');
    card.querySelector('button')!.click();
    expect(litterApi.configureRate).not.toHaveBeenCalled();
    set('9999999999999999999');
    card.querySelector('button')!.click();
    fixture.detectChanges();
    expect(litterApi.configureRate).toHaveBeenCalledWith('9999999999999999999');
    expect(card.querySelector('.current-rate')?.textContent?.trim()).toBe(
      '$9,999,999,999,999,999,999',
    );
    card.querySelectorAll('button')[1].click();
    fixture.detectChanges();
    expect(litterApi.clearRate).toHaveBeenCalledTimes(1);
    expect(card.querySelector('.current-rate')?.textContent?.trim()).toBe('Unavailable');
    TestBed.inject(I18nService).language.set('es');
    fixture.detectChanges();
    expect(card.textContent).toContain('Piedritas de CatWorld');
  });

  it.each([
    ['an incomplete response', currentRates.slice(0, -1)],
    ['a response with duplicate keys', [...currentRates, currentRates[0]]],
  ])('rejects %s', async (_description, rates) => {
    await create('STAFF', rates);
    const root = fixture.nativeElement as HTMLElement;
    expect(root.textContent).toContain('The current nightly rates could not be loaded.');
    expect(root.querySelector('.rate-grid')).toBeNull();
  });

  it.each(['', '0', '-1', '1.5', 'letters', '12345678901234567890'])(
    'blocks invalid entry %s without an API call',
    async (value) => {
      await create();
      component.setEntry('ONE_CAT', value);
      component.save('ONE_CAT');
      fixture.detectChanges();
      expect(api.configureRate).not.toHaveBeenCalled();
      expect((fixture.nativeElement as HTMLElement).querySelector('.field-error')).not.toBeNull();
    },
  );

  it('preserves and submits a 19-digit entry unchanged', async () => {
    await create();
    component.setEntry('ONE_CAT_15_TO_29', '9999999999999999999');
    component.save('ONE_CAT_15_TO_29');
    expect(api.configureRate).toHaveBeenCalledWith(
      INITIAL_NIGHTLY_RATE_PERIOD,
      'ONE_CAT_15_TO_29',
      '9999999999999999999',
    );
    expect(api.getPeriods).toHaveBeenCalledTimes(2);
  });

  it('updates an active field-validation error when the language changes', async () => {
    await create();
    component.setEntry('ONE_CAT', '0');
    component.save('ONE_CAT');
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'The amount must be a positive whole number without decimals.',
    );

    TestBed.inject(I18nService).toggleLanguage();
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'El monto debe ser un número entero positivo sin decimales.',
    );
  });

  it('clears one category and reloads the complete set', async () => {
    await create();
    component.clear('ONE_CAT');
    expect(api.clearRate).toHaveBeenCalledWith(INITIAL_NIGHTLY_RATE_PERIOD, 'ONE_CAT');
    expect(api.getPeriods).toHaveBeenCalledTimes(2);
  });

  it('prevents duplicate mutation while one request is pending', async () => {
    await create();
    const response = new BehaviorSubject(currentRates[0]);
    api.configureRate.mockReturnValue(response);
    component.setEntry('ONE_CAT', '50');
    component.save('ONE_CAT');
    component.save('ONE_CAT');
    expect(api.configureRate).toHaveBeenCalledTimes(1);
  });

  it.each([
    [403, 'no longer have permission'],
    [409, 'changed while you were editing'],
    [500, 'The change could not be saved'],
  ])('shows backend status %i visibly and preserves the entered value', async (status, message) => {
    await create();
    api.configureRate.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: Number(status) })),
    );
    component.setEntry('TWO_CATS', '75');
    component.save('TWO_CATS');
    fixture.detectChanges();
    const alert = () =>
      fixture.nativeElement.querySelector('#nightly-rate-action-error[role="alert"]');
    expect(alert()?.textContent).toContain(message);
    expect(component.entry('TWO_CATS')).toBe('75');
    component.setEntry('TWO_CATS', '76');
    component.setEntry('ONE_CAT', '51');
    fixture.detectChanges();
    expect(alert()?.textContent).toContain(message);
  });

  it('ties a rejected nightly amount to its field and preserves other feedback while editing', async () => {
    await create();
    await fixture.whenStable();
    const copy = component.text().nightlyRates;
    const root = fixture.nativeElement as HTMLElement;
    const first = root.querySelector<HTMLInputElement>('#nightly-rate-ONE_CAT')!;
    const other = root.querySelector<HTMLInputElement>('#nightly-rate-TWO_CATS')!;
    const message = (id: string) => root.querySelector('#' + id)?.textContent;
    const edit = (input: HTMLInputElement, value: string) => {
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    api.configureRate.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 400 })));
    edit(first, '50000');
    component.save('ONE_CAT');
    fixture.detectChanges();
    expect(message('nightly-rate-error-ONE_CAT')).toContain(copy.errors.validation);
    expect(message('nightly-rate-action-error')).toBeUndefined();
    expect(first.value).toBe('50000');

    edit(other, '-5');
    component.save('TWO_CATS');
    fixture.detectChanges();
    expect(message('nightly-rate-error-ONE_CAT')).toContain(copy.errors.validation);
    expect(message('nightly-rate-error-TWO_CATS')).toContain(copy.form.errors.positiveWhole);
    transferApi.configureRate.mockReturnValueOnce(
      throwError(() => new HttpErrorResponse({ status: 500 })),
    );
    component.transferEntry.set('7000');
    component.saveTransferRate();
    fixture.detectChanges();
    expect(message('nightly-rate-action-error')).toContain(copy.errors.mutation);
    expect(message('nightly-rate-error-ONE_CAT')).toContain(copy.errors.validation);

    edit(first, '51000');
    expect(message('nightly-rate-error-ONE_CAT')).toBeUndefined();
    expect(message('nightly-rate-error-TWO_CATS')).toContain(copy.form.errors.positiveWhole);
    expect(message('nightly-rate-action-error')).toContain(copy.errors.mutation);
    component.save('ONE_CAT');
    expect(api.configureRate).toHaveBeenLastCalledWith(
      INITIAL_NIGHTLY_RATE_PERIOD,
      'ONE_CAT',
      '51000',
    );
  });

  it.each(['transfer', 'litter'] as const)(
    'shows a rejected %s amount beside its field',
    async (kind) => {
      await create();
      await fixture.whenStable();
      const api = kind === 'transfer' ? transferApi : litterApi;
      const save = () =>
        kind === 'transfer' ? component.saveTransferRate() : component.saveLitterRate();
      const entry = kind === 'transfer' ? component.transferEntry : component.litterEntry;
      api.configureRate.mockReturnValueOnce(
        throwError(() => new HttpErrorResponse({ status: 400 })),
      );
      entry.set('1000');
      save();
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;
      const message = () => root.querySelector('#' + kind + '-rate-error')?.textContent;
      expect(message()).toContain(component.text().nightlyRates.errors.validation);
      component.setEntry('ONE_CAT', '55000');
      fixture.detectChanges();
      expect(message()).toContain(component.text().nightlyRates.errors.validation);
      entry.set('1001');
      fixture.detectChanges();
      expect(message()).toBeUndefined();
    },
  );

  it('prevents editing the submitted field while awaiting a rejection and keeps other fields editable', async () => {
    await create();
    await fixture.whenStable();
    const response = new Subject();
    api.configureRate.mockReturnValueOnce(response);
    component.setEntry('ONE_CAT', '50000');
    component.save('ONE_CAT');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const first = root.querySelector<HTMLInputElement>('#nightly-rate-ONE_CAT')!;
    const transfer = root.querySelector<HTMLInputElement>('#transfer-rate')!;
    expect(first.disabled).toBe(true);
    expect(transfer.disabled).toBe(false);
    transfer.focus();
    transfer.value = '7000';
    transfer.dispatchEvent(new Event('input'));
    response.error(new HttpErrorResponse({ status: 400 }));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(first.disabled).toBe(false);
    expect(component.transferEntry()).toBe('7000');
    expect(root.querySelector('#nightly-rate-error-ONE_CAT')?.textContent).toContain(
      component.text().nightlyRates.errors.validation,
    );
    await new Promise<void>((resolve) => setTimeout(resolve));
    expect(document.activeElement).toBe(transfer);
  });

  it('renders load failure and retries', async () => {
    await create();
    api.getPeriods.mockReturnValueOnce(throwError(() => new Error('offline')));
    component.loadRates();
    fixture.detectChanges();
    const retry = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('button'),
    ).find((button) => button.textContent?.includes('Retry'));
    expect(retry).toBeDefined();
    api.getPeriods.mockReturnValueOnce(of([currentPeriod]));
    retry?.click();
    expect(api.getPeriods).toHaveBeenCalledTimes(3);
  });
});
