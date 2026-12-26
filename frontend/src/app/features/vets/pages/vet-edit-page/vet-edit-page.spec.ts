import { EDIT_CONFLICT_TRANSLATIONS } from '../../../../core/i18n/translations/edit-conflict.translations';
import { HttpErrorResponse } from '@angular/common/http';
import { NgModel } from '@angular/forms';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { Vet } from '../../models/vet.model';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { VetApiService } from '../../services/vet-api.service';
import { VetEditor } from '../../components/vet-editor/vet-editor';

describe('VetEditor', () => {
  let component: VetEditor;
  let fixture: ComponentFixture<VetEditor>;
  let routeParams: Record<string, string>;

  const vet: Vet = {
    id: 'vet-1',
    editVersion: 0,
    name: 'Dr. Whiskers',
    address: 'Clinic Street 1',
    phoneNumber: '555-3333',
    registrationNumber: 'REG-OLD',
    notes: null,
  };

  const vetApiService = {
    getVetById: vi.fn(),
    updateVet: vi.fn(),
  };

  const router = {
    navigate: vi.fn(),
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    router.navigate.mockResolvedValue(true);
    routeParams = { id: 'vet-1' };
    vetApiService.getVetById.mockReturnValue(of(vet));
    window.scrollTo = vi.fn();

    await TestBed.configureTestingModule({
      imports: [VetEditor],
      providers: [
        provideNoopAnimations(),
        {
          provide: VetApiService,
          useValue: vetApiService,
        },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              get paramMap() {
                return convertToParamMap(routeParams);
              },
            },
          },
        },
        {
          provide: Router,
          useValue: router,
        },
      ],
    }).compileComponents();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  function createComponent(): void {
    fixture = TestBed.createComponent(VetEditor);
    fixture.componentRef.setInput('entityId', routeParams['id'] ?? '');
    fixture.componentRef.setInput('routed', true);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  async function submitRenderedForm(): Promise<void> {
    fixture.nativeElement
      .querySelector('form')
      ?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function setInputValue(name: string, value: string): void {
    const inputDebugElement = fixture.debugElement.query(By.css(`input[name="${name}"]`));
    const input = inputDebugElement.nativeElement as HTMLInputElement;
    const ngModel = inputDebugElement.injector.get(NgModel);
    const formSignal = (component as unknown as Record<string, { set(value: string): void }>)[name];

    input.value = value;
    ngModel.control.setValue(value);
    ngModel.control.markAsTouched();
    ngModel.control.updateValueAndValidity();
    formSignal?.set(value);
    fixture.detectChanges();
  }

  function getMaterialErrorText(): string {
    return [...fixture.nativeElement.querySelectorAll('mat-error')]
      .map((error) => error.textContent?.trim())
      .join(' ');
  }

  it('loads the vet and renders Material edit fields and actions', async () => {
    createComponent();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;

    expect(vetApiService.getVetById).toHaveBeenCalledWith('vet-1');
    expect(compiled.querySelectorAll('mat-form-field')).toHaveLength(5);
    expect(compiled.querySelector('textarea[name="notes"]')).not.toBeNull();
    expect((compiled.querySelector('input[name="name"]') as HTMLInputElement).value).toBe(
      'Dr. Whiskers',
    );
    expect(compiled.querySelector('button[mat-flat-button]')).not.toBeNull();
    expect(compiled.querySelector('a[mat-stroked-button]')).not.toBeNull();
  });

  it('does not update when the name is blank', async () => {
    createComponent();
    fixture.detectChanges();
    setInputValue('name', '   ');
    await submitRenderedForm();

    expect(vetApiService.updateVet).not.toHaveBeenCalled();
    expect(component.fields.name.error()).toBe(component.text().vets.edit.errors.nameRequired);
    expect(getMaterialErrorText()).toContain(component.text().vets.edit.errors.nameRequired);
    expect(component.error()).toBeNull();
  });

  it('updates a vet with the current payload shape and emits the authoritative result', () => {
    createComponent();
    vetApiService.updateVet.mockReturnValue(of(vet));
    const saved = vi.fn();
    component.saved.subscribe(saved);

    component.name.set('  Dr. Whiskers  ');
    component.address.set('');
    component.phoneNumber.set(' 555-4444 ');
    component.registrationNumber.set('  REG-NEW  ');
    component.notes.set('  first line\n  second line  ');

    component.submit();

    expect(vetApiService.updateVet).toHaveBeenCalledWith('vet-1', {
      expectedEditVersion: 0,
      name: 'Dr. Whiskers',
      address: null,
      phoneNumber: '555-4444',
      registrationNumber: 'REG-NEW',
      notes: 'first line\n  second line',
    });
    expect(saved).toHaveBeenCalledWith(vet);
    expect(router.navigate).not.toHaveBeenCalled();
    expect(component.submitting()).toBe(false);
  });

  it('keeps a conflicting draft on a failed check and reviews a later change before retrying', async () => {
    const second = { ...vet, editVersion: 1, phoneNumber: null, address: 'New address' };
    const third = { ...second, editVersion: 2, phoneNumber: '555-7777' };
    const stale = new HttpErrorResponse({ status: 409, error: { code: 'CONTACT_EDIT_STALE' } });
    vetApiService.getVetById
      .mockReturnValueOnce(of(vet))
      .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 503 })))
      .mockReturnValueOnce(of(second))
      .mockReturnValueOnce(of(third));
    vetApiService.updateVet.mockReturnValue(throwError(() => stale));
    createComponent();
    component.address.set('My address');
    component.notes.set('Call in the morning');

    await submitRenderedForm();
    const root = fixture.nativeElement as HTMLElement;
    const panel = root.querySelector('app-edit-conflict-review')!;
    expect(panel.querySelector('[role="alert"]')).not.toBeNull();
    expect(component.notes()).toBe('Call in the morning');
    expect(component.saveDisabled()).toBe(true);

    panel.querySelector('button')!.click();
    fixture.detectChanges();
    expect(panel.querySelectorAll('mat-radio-group')).toHaveLength(1);
    const i18n = TestBed.inject(I18nService);
    i18n.language.set('en');
    fixture.detectChanges();
    expect(panel.textContent).toContain(EDIT_CONFLICT_TRANSLATIONS.en.compare);
    expect(panel.querySelector('dl')?.textContent).toContain(EDIT_CONFLICT_TRANSLATIONS.en.empty);
    i18n.language.set('es');
    fixture.detectChanges();
    expect(panel.textContent).toContain(EDIT_CONFLICT_TRANSLATIONS.es.compare);
    expect(panel.querySelector('dl')?.textContent).toContain(EDIT_CONFLICT_TRANSLATIONS.es.empty);
    panel.querySelector<HTMLInputElement>('input[value="draft"]')!.click();
    fixture.detectChanges();
    expect(panel.querySelector('button')?.disabled).toBe(false);

    setInputValue('phoneNumber', '555-4444');
    const groups = panel.querySelectorAll('mat-radio-group');
    expect(groups).toHaveLength(2);
    fixture.detectChanges();
    expect(panel.querySelector('button')?.disabled).toBe(true);
    groups[1].querySelector<HTMLInputElement>('input[value="saved"]')!.click();
    fixture.detectChanges();
    expect(panel.querySelector('button')?.disabled).toBe(false);

    setInputValue('phoneNumber', '555-5555');
    expect(panel.querySelector('button')?.disabled).toBe(true);
    expect(component.phoneNumber()).toBe('555-5555');
    groups[1].querySelector<HTMLInputElement>('input[value="saved"]')!.click();
    fixture.detectChanges();
    panel.querySelector('button')!.click();
    fixture.detectChanges();

    expect(component.phoneNumber()).toBe('');
    expect(component.address()).toBe('My address');
    await submitRenderedForm();
    expect(vetApiService.updateVet).toHaveBeenLastCalledWith(
      vet.id,
      expect.objectContaining({
        expectedEditVersion: 1,
        phoneNumber: null,
        address: 'My address',
        notes: 'Call in the morning',
      }),
    );
    expect(panel.textContent).toContain('555-7777');
    expect(panel.textContent).not.toContain('New address');
    expect(panel.querySelector('mat-radio-group')).toBeNull();
    expect(component.saveDisabled()).toBe(true);
    expect(component.notes()).toBe('Call in the morning');
  });

  it('shows a localized Material error and does not update for overlong notes', async () => {
    createComponent();
    component.notes.set('x'.repeat(10001));
    component.submit();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(vetApiService.updateVet).not.toHaveBeenCalled();
    expect(getMaterialErrorText()).toContain(component.text().vets.edit.errors.notesTooLong);
  });

  it('normalizes a cleared registration number to null in the update payload', () => {
    createComponent();
    vetApiService.updateVet.mockReturnValue(of({ ...vet, registrationNumber: null }));
    component.registrationNumber.set('   ');

    component.submit();

    expect(vetApiService.updateVet).toHaveBeenCalledWith(
      'vet-1',
      expect.objectContaining({ registrationNumber: null }),
    );
  });

  it('shows a localized Material error and does not update for an overlong registration number', async () => {
    createComponent();
    setInputValue('registrationNumber', 'R'.repeat(101));

    await submitRenderedForm();

    expect(vetApiService.updateVet).not.toHaveBeenCalled();
    expect(getMaterialErrorText()).toContain(
      component.text().vets.edit.errors.registrationNumberTooLong,
    );
  });

  it('updates registration feedback while editing and keeps unrelated field errors', async () => {
    createComponent();
    await fixture.whenStable();
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const registration = root.querySelector<HTMLInputElement>('input[name="registrationNumber"]')!;
    const notes = root.querySelector<HTMLTextAreaElement>('textarea[name="notes"]')!;
    const edit = (control: HTMLInputElement | HTMLTextAreaElement, value: string) => {
      control.value = value;
      control.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const copy = component.text().vets.edit.errors;
    edit(registration, 'R'.repeat(102));
    edit(notes, 'n'.repeat(10001));
    await submitRenderedForm();
    expect(getMaterialErrorText()).toContain(copy.registrationNumberTooLong);
    expect(getMaterialErrorText()).toContain(copy.notesTooLong);

    edit(registration, 'R'.repeat(101));
    expect(getMaterialErrorText()).toContain(copy.registrationNumberTooLong);
    edit(registration, 'R'.repeat(100));
    expect(getMaterialErrorText()).not.toContain(copy.registrationNumberTooLong);
    expect(getMaterialErrorText()).toContain(copy.notesTooLong);
    expect(vetApiService.updateVet).not.toHaveBeenCalled();

    vetApiService.updateVet.mockReturnValue(of(vet));
    edit(notes, 'day shift');
    await submitRenderedForm();
    expect(vetApiService.updateVet).toHaveBeenCalledWith(
      'vet-1',
      expect.objectContaining({ registrationNumber: 'R'.repeat(100), notes: 'day shift' }),
    );
  });

  it('shows load errors through shared Material error state', () => {
    vetApiService.getVetById.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 500,
          }),
      ),
    );

    createComponent();
    fixture.detectChanges();

    expect(component.vetLoaded()).toBe(false);
    expect(component.error()).toBe(component.text().vets.edit.errors.loadFailed);
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain(
      component.text().vets.edit.errors.loadFailed,
    );
  });

  it('distinguishes a long name from an unrecognized rejection of a populated name', () => {
    createComponent();
    vetApiService.updateVet.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            error: { name: 'raw backend validation text' },
            status: 400,
          }),
      ),
    );

    const { validation, vets } = component.text();
    component.name.set('S'.repeat(101));
    component.submit();
    fixture.detectChanges();
    expect(vetApiService.updateVet).not.toHaveBeenCalled();
    expect(getMaterialErrorText()).toBe(validation.maxLength(vets.form.name, 100));
    component.name.set('Dr. Whiskers');
    component.submit();
    fixture.detectChanges();

    expect(component.error()).toBeNull();
    expect(component.name()).toBe('Dr. Whiskers');
    expect(getMaterialErrorText()).toBe(validation.checkField(vets.form.name));
    const i18n = TestBed.inject(I18nService);
    i18n.toggleLanguage();
    fixture.detectChanges();
    expect(getMaterialErrorText()).toBe(
      component.text().validation.checkField(component.text().vets.form.name),
    );
    i18n.toggleLanguage();
    component.name.set('New name');
    fixture.detectChanges();
    expect(getMaterialErrorText()).toBe('');
  });
});
