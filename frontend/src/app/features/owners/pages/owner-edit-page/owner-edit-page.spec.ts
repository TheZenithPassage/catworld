import { HttpErrorResponse } from '@angular/common/http';
import { NgModel } from '@angular/forms';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { Owner } from '../../models/owner.model';
import { OwnerApiService } from '../../services/owner-api.service';
import { OwnerEditor } from '../../components/owner-editor/owner-editor';

describe('OwnerEditor', () => {
  let component: OwnerEditor;
  let fixture: ComponentFixture<OwnerEditor>;
  let routeParams: Record<string, string>;

  const owner: Owner = {
    id: 'owner-1',
    editVersion: 0,
    fullName: 'Ada Lovelace',
    address: 'Main Street 1',
    primaryPhone: '555-1111',
    secondaryPhone: null,
    secondaryPhoneName: null,
    instagram: null,
    facebook: 'catworld',
    notes: null,
  };

  const ownerApiService = {
    getOwnerById: vi.fn(),
    updateOwner: vi.fn(),
  };

  const router = {
    navigate: vi.fn(),
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    router.navigate.mockResolvedValue(true);
    routeParams = { id: 'owner-1' };
    ownerApiService.getOwnerById.mockReturnValue(of(owner));
    window.scrollTo = vi.fn();

    await TestBed.configureTestingModule({
      imports: [OwnerEditor],
      providers: [
        provideNoopAnimations(),
        {
          provide: OwnerApiService,
          useValue: ownerApiService,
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
    fixture = TestBed.createComponent(OwnerEditor);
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

  it('loads the owner and renders Material edit fields and actions', async () => {
    createComponent();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;

    expect(ownerApiService.getOwnerById).toHaveBeenCalledWith('owner-1');
    expect(compiled.querySelectorAll('mat-form-field')).toHaveLength(8);
    expect(compiled.querySelector('textarea[name="notes"]')).not.toBeNull();
    expect((compiled.querySelector('input[name="fullName"]') as HTMLInputElement).value).toBe(
      'Ada Lovelace',
    );
    expect(compiled.querySelector('button[mat-flat-button]')).not.toBeNull();
    expect(compiled.querySelector('a[mat-stroked-button]')).not.toBeNull();
  });

  it('does not update when the full name is blank', async () => {
    createComponent();
    fixture.detectChanges();
    setInputValue('fullName', '   ');
    setInputValue('primaryPhone', '555-1111');
    await submitRenderedForm();

    expect(ownerApiService.updateOwner).not.toHaveBeenCalled();
    expect(component.fields.fullName.error()).toBe(
      component.text().owners.edit.errors.fullNameRequired,
    );
    expect(getMaterialErrorText()).toContain(component.text().owners.edit.errors.fullNameRequired);
    expect(component.error()).toBeNull();
  });

  it('does not update when the primary phone is blank', async () => {
    createComponent();
    fixture.detectChanges();
    setInputValue('fullName', 'Ada Lovelace');
    setInputValue('primaryPhone', '   ');
    await submitRenderedForm();

    expect(ownerApiService.updateOwner).not.toHaveBeenCalled();
    expect(component.fields.primaryPhone.error()).toBe(
      component.text().owners.edit.errors.primaryPhoneRequired,
    );
    expect(getMaterialErrorText()).toContain(
      component.text().owners.edit.errors.primaryPhoneRequired,
    );
    expect(component.error()).toBeNull();
  });

  it('marks an owner as deceased and emits the authoritative result', () => {
    createComponent();
    ownerApiService.updateOwner.mockReturnValue(of(owner));
    const saved = vi.fn();
    component.saved.subscribe(saved);

    component.fullName.set('  Ada Lovelace  ');
    component.primaryPhone.set(' 555-1111 ');
    component.address.set('');
    component.secondaryPhone.set('555-2222');
    component.secondaryPhoneName.set('  ');
    component.instagram.set(' catworld ');
    component.facebook.set('');
    component.notes.set('  first line\n  second line  ');

    (
      fixture.nativeElement.querySelector('mat-checkbox[name="deceased"] input') as HTMLInputElement
    ).click();
    component.submit();

    expect(ownerApiService.updateOwner).toHaveBeenCalledWith('owner-1', {
      expectedEditVersion: 0,
      deceased: true,
      fullName: 'Ada Lovelace',
      address: null,
      primaryPhone: '555-1111',
      secondaryPhone: '555-2222',
      secondaryPhoneName: null,
      instagram: 'catworld',
      facebook: null,
      notes: 'first line\n  second line',
    });
    expect(saved).toHaveBeenCalledWith(owner);
    expect(router.navigate).not.toHaveBeenCalled();
    expect(component.submitting()).toBe(false);
  });

  it('reviews a newer phone as an informational change and applies it before saving the notes', async () => {
    const updated = { ...owner, editVersion: 1, primaryPhone: '555-2222' };
    const stale = new HttpErrorResponse({ status: 409, error: { code: 'CONTACT_EDIT_STALE' } });
    ownerApiService.getOwnerById.mockReturnValueOnce(of(owner)).mockReturnValueOnce(of(updated));
    ownerApiService.updateOwner
      .mockReturnValueOnce(throwError(() => stale))
      .mockReturnValueOnce(of({ ...updated, notes: 'Call after lunch', editVersion: 2 }));
    createComponent();
    component.notes.set('Call after lunch');

    await submitRenderedForm();

    const review = fixture.nativeElement.querySelector('app-edit-conflict-review') as HTMLElement;
    expect(review.textContent).toContain('555-1111');
    expect(review.textContent).toContain('555-2222');
    expect(review.querySelector('mat-radio-group')).toBeNull();
    expect(review.querySelector('button')?.disabled).toBe(false);
    expect(document.activeElement).toBe(review.querySelector('h3'));
    expect(component.primaryPhone()).toBe('555-1111');
    expect(component.notes()).toBe('Call after lunch');
    expect(component.saveDisabled()).toBe(true);
    component.submit();
    expect(ownerApiService.updateOwner).toHaveBeenCalledTimes(1);

    review.querySelector('button')!.click();
    fixture.detectChanges();

    expect(ownerApiService.updateOwner).toHaveBeenCalledTimes(1);
    expect(component.primaryPhone()).toBe('555-2222');
    expect(component.notes()).toBe('Call after lunch');
    expect(component.saveDisabled()).toBe(false);
    await submitRenderedForm();
    expect(ownerApiService.updateOwner).toHaveBeenLastCalledWith(
      owner.id,
      expect.objectContaining({
        expectedEditVersion: 1,
        primaryPhone: '555-2222',
        notes: 'Call after lunch',
      }),
    );
  });

  it('keeps a deliberate phone edit after an intervening save happens to match it', async () => {
    const samePhone = { ...owner, editVersion: 1, primaryPhone: '555-2222' };
    const differentPhone = { ...owner, editVersion: 2, primaryPhone: '555-3333' };
    const stale = new HttpErrorResponse({ status: 409, error: { code: 'CONTACT_EDIT_STALE' } });
    ownerApiService.getOwnerById
      .mockReturnValueOnce(of(owner))
      .mockReturnValueOnce(of(samePhone))
      .mockReturnValueOnce(of(differentPhone));
    ownerApiService.updateOwner
      .mockReturnValueOnce(throwError(() => stale))
      .mockReturnValueOnce(throwError(() => stale))
      .mockReturnValueOnce(of({ ...samePhone, editVersion: 3 }));
    createComponent();
    component.primaryPhone.set('555-2222');

    await submitRenderedForm();
    expect(component.primaryPhone()).toBe('555-2222');
    expect(component.saveDisabled()).toBe(false);
    await submitRenderedForm();

    const review = fixture.nativeElement.querySelector('app-edit-conflict-review') as HTMLElement;
    expect(review.textContent).toContain('555-3333');
    expect(review.querySelector('button')?.disabled).toBe(true);
    review.querySelector<HTMLInputElement>('input[value="draft"]')!.click();
    fixture.detectChanges();
    review.querySelector('button')!.click();
    await submitRenderedForm();

    expect(ownerApiService.updateOwner).toHaveBeenLastCalledWith(
      owner.id,
      expect.objectContaining({ expectedEditVersion: 2, primaryPhone: '555-2222' }),
    );
  });

  it('shows a localized Material error and does not update for overlong notes', async () => {
    createComponent();
    component.notes.set('x'.repeat(10001));
    component.submit();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(ownerApiService.updateOwner).not.toHaveBeenCalled();
    expect(getMaterialErrorText()).toContain(component.text().owners.edit.errors.notesTooLong);
  });

  it('applies profile limits on edit and removes only the corrected server rejection', () => {
    createComponent();
    const { validation, owners } = component.text();
    const phone = validation.maxLength(owners.form.primaryPhone, 20);
    component.primaryPhone.set('1'.repeat(21));
    component.submit();
    fixture.detectChanges();
    expect(ownerApiService.updateOwner).not.toHaveBeenCalled();
    expect(getMaterialErrorText()).toBe(phone);
    component.primaryPhone.set('1'.repeat(20));
    ownerApiService.updateOwner.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 400,
            error: { primaryPhone: 'unrecognized', address: 'invalid' },
          }),
      ),
    );
    component.submit();
    fixture.detectChanges();
    expect(getMaterialErrorText()).toContain(validation.checkField(owners.form.primaryPhone));
    expect(component.error()).toBeNull();
    component.primaryPhone.set('');
    component.submit();
    fixture.detectChanges();
    expect(ownerApiService.updateOwner).toHaveBeenCalledOnce();
    expect(getMaterialErrorText()).toContain(owners.edit.errors.primaryPhoneRequired);
    expect(getMaterialErrorText()).toContain(validation.checkField(owners.form.address));
    component.primaryPhone.set('555-123');
    fixture.detectChanges();
    expect(getMaterialErrorText()).toBe(validation.checkField(owners.form.address));
    component.address.set('New Street');
    fixture.detectChanges();
    expect(getMaterialErrorText()).toBe('');
  });

  it('shows load errors through shared Material error state', () => {
    ownerApiService.getOwnerById.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 500,
          }),
      ),
    );

    createComponent();
    fixture.detectChanges();

    expect(component.ownerLoaded()).toBe(false);
    expect(component.error()).toBe(component.text().owners.edit.errors.loadFailed);
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain(
      component.text().owners.edit.errors.loadFailed,
    );
  });

  it('keeps the previous save failure until a corrected draft can be sent', () => {
    createComponent();
    ownerApiService.updateOwner
      .mockReturnValueOnce(
        throwError(() => new HttpErrorResponse({ status: 500, error: { fullName: 'internal' } })),
      )
      .mockReturnValueOnce(of(owner));
    component.submit();
    fixture.detectChanges();
    const copy = component.text().owners.edit.errors;
    expect(component.error()).toBe(copy.updateFailed);
    component.fullName.set(' ');
    component.submit();
    fixture.detectChanges();
    expect(ownerApiService.updateOwner).toHaveBeenCalledOnce();
    expect(getMaterialErrorText()).toBe(copy.fullNameRequired);
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain(
      copy.updateFailed,
    );
    component.fullName.set('Ada');
    component.submit();
    fixture.detectChanges();
    expect(ownerApiService.updateOwner).toHaveBeenCalledTimes(2);
    expect(component.error()).toBeNull();
    expect(getMaterialErrorText()).toBe('');
  });

  it('shows update errors through shared Material error state', () => {
    createComponent();
    ownerApiService.updateOwner.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            error: 'Owner could not be updated',
            status: 400,
          }),
      ),
    );

    component.fullName.set('Ada Lovelace');
    component.primaryPhone.set('555-1111');

    component.submit();
    fixture.detectChanges();

    expect(component.error()).toBe(component.text().owners.edit.errors.updateFailed);
    expect(component.fullName()).toBe('Ada Lovelace');
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain(
      component.text().owners.edit.errors.updateFailed,
    );
  });
});
