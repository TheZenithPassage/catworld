import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, DebugElement, getDebugNode, signal } from '@angular/core';
import { Location } from '@angular/common';
import { provideLocationMocks, SpyLocation } from '@angular/common/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { By } from '@angular/platform-browser';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { EMPTY, filter, firstValueFrom, of, Subject, throwError } from 'rxjs';
import { vi } from 'vitest';
import { OwnerEditor } from '../../features/owners/components/owner-editor/owner-editor';
import { Owner } from '../../features/owners/models/owner.model';
import { OwnerApiService } from '../../features/owners/services/owner-api.service';
import { CatEditor } from '../../features/cats/components/cat-editor/cat-editor';
import { CatInformationalPhotoGallery } from '../../features/cats/components/cat-informational-photos/cat-informational-photo-gallery';
import { CatPhotoInput } from '../../features/cats/components/cat-photo-input/cat-photo-input';
import { Cat } from '../../features/cats/models/cat.model';
import { CatApiService } from '../../features/cats/services/cat-api.service';
import { VetEditor } from '../../features/vets/components/vet-editor/vet-editor';
import { Vet } from '../../features/vets/models/vet.model';
import { VetApiService } from '../../features/vets/services/vet-api.service';
import { StayApiService } from '../../features/stays/services/stay-api.service';
import { MatPaginatorIntl } from '@angular/material/paginator';
import { I18nService } from '../../core/i18n/i18n.service';
import { EntityDetailDialog } from './entity-detail-dialog';
import { EntityDetailDialogService } from './entity-detail-dialog.service';
import { OwnerDetailResponse } from './relationship.models';
import { Stay } from '../../features/stays/models/stay.model';
import { AuthSessionService } from '../../core/auth/auth-session.service';
import { NightlyReferenceRateApiService } from '../../features/nightly-rates/services/nightly-reference-rate-api.service';
import { StayEditor } from '../../features/stays/components/stay-editor/stay-editor';
import { StayDetail } from '../../features/stays/components/stay-detail/stay-detail';
import { StayCancellationDialog } from '../../features/stays/components/stay-cancellation-dialog/stay-cancellation-dialog';
import { PermanentDeletionConfirmationDialog } from '../permanent-deletion/permanent-deletion-confirmation-dialog';
import type { EntityDetailUpdate, EntityReference } from './entity-reference';
import { NavigationEnd, provideRouter, Router, withRouterConfig } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { confirmCatDraftNavigation } from '../../app.routes';
import { appPaginatorIntl } from '../pagination/app-paginator-intl';
import { PracticeAccess } from '../../core/practice/practice-access';
import { PracticeHistory } from '../../core/practice/practice-history';
import { PracticeJourney } from '../practice/practice-journey';

@Component({ template: '' })
class CatDraftTestRoute {}

describe('EntityDetailDialog', () => {
  const owner: Owner = {
    id: 'owner-1',
    editVersion: 0,
    fullName: 'Ada Lovelace',
    address: null,
    primaryPhone: '555-1111',
    secondaryPhone: null,
    secondaryPhoneName: null,
    instagram: null,
    facebook: null,
    notes: null,
  };
  const updated = { ...owner, fullName: 'Ada Byron' };
  const secondOwner = { ...owner, id: 'owner-2', fullName: 'Grace Hopper' };
  const cat: Cat = {
    id: 'cat-1',
    updatedAt: '2026-10-05T13:00:00Z',
    name: 'Milo',
    birthDate: '2020-01-01',
    sex: 'MALE',
    breed: null,
    coat: null,
    color: null,
    foodBrand: null,
    litterBrand: null,
    personality: null,
    notes: null,
    lastInternalDewormerName: null,
    lastInternalDewormingDate: null,
    lastExternalDewormerName: null,
    lastExternalDewormingDate: null,
    lastTripleFelineDate: null,
    lastRabiesDate: null,
    ownerId: 'owner-1',
    ownerName: 'Ada Lovelace',
    vetId: null,
    vetName: null,
    hasPhoto: false,
  };
  const updatedCat = { ...cat, name: 'Milo Updated' };
  const vet: Vet = {
    id: 'vet-1',
    editVersion: 0,
    name: 'Dr. Vet',
    phoneNumber: null,
    address: null,
    registrationNumber: null,
    notes: null,
  };
  const updatedVet = { ...vet, name: 'Dr. Vet Updated' };
  const detail = (value: Owner): OwnerDetailResponse => ({
    owner: value,
    cats: { totalElements: 0, items: [] },
    stays: { totalElements: 0, items: [] },
  });
  const api = {
    getOwnerDetail: vi.fn((id: string) =>
      of(
        detail(
          id === 'owner-2' ? secondOwner : api.updateOwner.mock.calls.length ? updated : owner,
        ),
      ),
    ),
    getOwners: vi.fn(() => of([owner])),
    getOwnerCats: vi.fn(),
    getOwnerStays: vi.fn(),
    updateOwner: vi.fn(() => of(updated)),
  };
  const catApi = {
    listInformationalPhotos: vi.fn(() => of([])),
    getCatDetail: vi.fn((id: string): any =>
      of({
        cat: { ...cat, id, hasPhoto: false },
        stays: { totalElements: 0, items: [] },
      }),
    ),
    getCatStays: vi.fn(),
    getCatPhoto: vi.fn(() => of(new Blob(['jpeg'], { type: 'image/jpeg' }))),
    getFramedCatPhoto: vi.fn(() => EMPTY),
    updateCat: vi.fn(() => of(updatedCat)),
  };
  const vetApi = {
    getVets: vi.fn(() => of([vet])),
    getVetCats: vi.fn(),
    getVetDetail: vi.fn((id: string) =>
      of({
        vet: { ...vet, id },
        cats: { totalElements: 0, items: [] },
      }),
    ),
    updateVet: vi.fn(() => of(updatedVet)),
  };
  const stayApi = {
    getStayDetail: vi.fn((_id?: string): any =>
      of({
        stayId: 'stay-1',
        status: 'RESERVED',
        canEdit: true,
        canCancel: true,
        startAt: '2030-01-01T10:00:00',
        endAt: '2030-01-03T10:00:00',
        numberOfNights: 2,
        notes: null,
        owner: { id: 'owner-1', fullName: 'Ada Lovelace' },
        cats: { totalElements: 0, items: [] },
      }),
    ),
    getStayCats: vi.fn(),
    getStayById: vi.fn(),
    previewDateChangePricing: vi.fn(),
    updateStay: vi.fn(),
    cancelStay: vi.fn(),
    deleteStay: vi.fn(),
  };
  const operationalStay: Stay = {
    editRevision: 'stay-edit-1',
    stayId: 'stay-1',
    startAt: '2030-01-01T10:00:00',
    endAt: '2030-01-03T10:00:00',
    numberOfNights: 2,
    cancelledAt: null,
    createdAt: '2029-01-01T10:00:00',
    updatedAt: '2029-01-01T10:00:00',
    notes: null,
    catIds: [],
    ownerId: 'owner-1',
    ownerName: 'Ada Lovelace',
    cats: [],
    retainedNightlyRate: null,
    suggestedAmount: null,
    agreedAmount: null,
    totalPaid: '0',
    remainingAmount: null,
    paymentCondition: 'NO_PAYMENT',
    payments: [],
  };
  const beforeClosed = new Subject<void>();
  const dialogRef = {
    disableClose: false,
    close: vi.fn(),
    updateSize: vi.fn(),
    beforeClosed: () => beforeClosed.asObservable(),
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [{ provide: MatPaginatorIntl, useFactory: appPaginatorIntl }],
    });
    vi.clearAllMocks();
    dialogRef.disableClose = false;
    stayApi.getStayById.mockReturnValue(of(operationalStay));
    stayApi.previewDateChangePricing.mockReturnValue(
      of({
        pricingDecisionRequired: false,
        currentNumberOfNights: 2,
        currentAgreedAmount: null,
        currentPricePending: false,
        numberOfNights: 2,
        retainedNightlyRate: null,
        suggestedAmount: null,
        confirmation: null,
      }),
    );
  });
  afterEach(() => TestBed.resetTestingModule());

  it('keeps edit and authoritative save inside the open route-free detail shell', async () => {
    await TestBed.configureTestingModule({
      imports: [EntityDetailDialog],
      providers: [
        provideNoopAnimations(),
        { provide: MAT_DIALOG_DATA, useValue: { entityType: 'owner', entityId: 'owner-1' } },
        { provide: OwnerApiService, useValue: api },
        { provide: CatApiService, useValue: catApi },
        { provide: VetApiService, useValue: vetApi },
        { provide: StayApiService, useValue: stayApi },
        { provide: MatDialogRef, useValue: dialogRef },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(EntityDetailDialog);
    const emitted = vi.fn();
    fixture.componentInstance.entityUpdated.subscribe(emitted);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Ada Lovelace');

    const root = fixture.nativeElement as HTMLElement;
    const edit = root.querySelector<HTMLButtonElement>('.header-edit-button')!;
    edit.focus();
    edit.click();
    fixture.detectChanges();
    expect(root.contains(document.activeElement)).toBe(true);
    const editor = fixture.debugElement.query(By.directive(OwnerEditor))
      .componentInstance as OwnerEditor;
    const headerSave = root.querySelector<HTMLButtonElement>('.header-save-button')!;
    const form = root.querySelector<HTMLFormElement>('app-owner-editor form')!;

    editor.fullName.set('  ');
    headerSave.click();
    fixture.detectChanges();
    expect(form.classList.contains('ng-submitted')).toBe(true);
    expect(form.querySelector('mat-error')?.textContent).toContain(
      editor.text().owners.edit.errors.fullNameRequired,
    );
    expect(api.updateOwner).not.toHaveBeenCalled();

    editor.fullName.set('Ada Byron');
    const pending = new Subject<Owner>();
    api.updateOwner.mockReturnValueOnce(pending);
    headerSave.focus();
    headerSave.click();
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(api.updateOwner).toHaveBeenCalledOnce();
    expect(headerSave.disabled).toBe(true);
    expect(form.querySelector<HTMLInputElement>('input[name="fullName"]')!.readOnly).toBe(true);
    expect(form.querySelector<HTMLInputElement>('mat-checkbox input')!.disabled).toBe(true);
    expect(form.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true);
    expect(root.querySelector<HTMLButtonElement>('.header-cancel-button')!.disabled).toBe(true);
    pending.next(updated);
    pending.complete();
    fixture.detectChanges();

    expect(api.updateOwner).toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('Ada Byron');
    expect(fixture.debugElement.query(By.directive(OwnerEditor))).toBeNull();
    expect(root.contains(document.activeElement)).toBe(true);
    expect(fixture.componentInstance.editing()).toBe(false);
    expect(emitted).toHaveBeenCalledWith({ entityType: 'owner', entityId: 'owner-1' });
  });

  it('offers owner intake sharing in the header and footer only to administrators', async () => {
    const open = vi.fn();
    await TestBed.configureTestingModule({
      imports: [EntityDetailDialog],
      providers: [
        provideNoopAnimations(),
        { provide: MAT_DIALOG_DATA, useValue: { entityType: 'owner', entityId: 'owner-1' } },
        { provide: OwnerApiService, useValue: api },
        { provide: CatApiService, useValue: catApi },
        { provide: VetApiService, useValue: vetApi },
        { provide: StayApiService, useValue: stayApi },
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: MatDialog, useValue: { open } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(EntityDetailDialog);
    const auth = TestBed.inject(AuthSessionService);
    const root = fixture.nativeElement as HTMLElement;
    const buttons = () =>
      Array.from(root.querySelectorAll<HTMLButtonElement>('button')).filter(
        (button) =>
          button.textContent?.trim() ===
          fixture.componentInstance.text().owners.detail.requestIntake,
      );

    auth.login({ accountId: 'operator', username: 'operator', role: 'STAFF' }, 'test-csrf');
    fixture.detectChanges();
    expect(buttons()).toHaveLength(0);

    auth.login({ accountId: 'operator', username: 'operator', role: 'ADMIN' }, 'test-csrf');
    fixture.detectChanges();
    expect(buttons()).toHaveLength(2);
    root.querySelector<HTMLButtonElement>('.header-intake-button')!.click();
    await vi.waitFor(() => expect(open).toHaveBeenCalledOnce());
    expect(open).toHaveBeenCalledWith(
      expect.any(Function),
      expect.objectContaining({ data: { ownerId: owner.id, ownerName: owner.fullName } }),
    );
    root.querySelector<HTMLButtonElement>('.header-edit-button')!.click();
    fixture.detectChanges();
    expect(buttons()).toHaveLength(0);
    const cancel = root.querySelector<HTMLButtonElement>('.header-cancel-button')!;
    cancel.focus();
    cancel.click();
    fixture.detectChanges();
    expect(buttons()).toHaveLength(2);
    expect(root.contains(document.activeElement)).toBe(true);
  });

  it('owns cancel and reference-change discard transitions and handles Stay explicitly', async () => {
    await TestBed.configureTestingModule({
      imports: [EntityDetailDialog],
      providers: [
        provideNoopAnimations(),
        { provide: MAT_DIALOG_DATA, useValue: { entityType: 'owner', entityId: 'owner-1' } },
        { provide: OwnerApiService, useValue: api },
        { provide: CatApiService, useValue: catApi },
        { provide: VetApiService, useValue: vetApi },
        { provide: StayApiService, useValue: stayApi },
        { provide: MatDialogRef, useValue: dialogRef },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(EntityDetailDialog);
    const emitted = vi.fn();
    fixture.componentInstance.entityUpdated.subscribe(emitted);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    (
      fixture.nativeElement.querySelector(
        'app-owner-detail button[mat-flat-button]',
      ) as HTMLButtonElement
    ).click();
    fixture.detectChanges();
    let editor = fixture.debugElement.query(By.directive(OwnerEditor))
      .componentInstance as OwnerEditor;
    editor.fullName.set('Unsaved draft');
    fixture.detectChanges();
    (
      fixture.nativeElement.querySelector(
        'app-owner-editor button[mat-stroked-button]',
      ) as HTMLButtonElement
    ).click();
    fixture.detectChanges();
    expect(api.updateOwner).not.toHaveBeenCalled();
    expect(emitted).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('Ada Lovelace');

    (
      fixture.nativeElement.querySelector(
        'app-owner-detail button[mat-flat-button]',
      ) as HTMLButtonElement
    ).click();
    fixture.detectChanges();
    editor = fixture.debugElement.query(By.directive(OwnerEditor)).componentInstance as OwnerEditor;
    expect(editor.fullName()).toBe('Ada Lovelace');
    api.updateOwner.mockReturnValueOnce(throwError(() => new Error('rejected update')));
    editor.fullName.set('Rejected draft');
    editor.submit();
    fixture.detectChanges();
    expect(emitted).not.toHaveBeenCalled();
    expect(editor.fullName()).toBe('Rejected draft');

    fixture.componentInstance.showReference({ entityType: 'owner', entityId: 'owner-2' });
    fixture.detectChanges();
    expect(fixture.debugElement.query(By.directive(OwnerEditor))).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Grace Hopper');
    expect(fixture.componentInstance.title()).toBe(
      fixture.componentInstance.text().owners.detail.title,
    );

    fixture.componentInstance.showReference({ entityType: 'stay', entityId: 'stay-1' });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Ada Lovelace');
    expect(fixture.componentInstance.title()).toBe(
      fixture.componentInstance.text().stays.detail.title,
    );
  });

  it.each([
    ['owner', 'owner-1', 'owners'],
    ['cat', 'cat-1', 'cats'],
    ['vet', 'vet-1', 'vets'],
    ['stay', 'stay-1', 'stays'],
  ] as const)(
    'names the close action when a %s detail opens directly',
    async (entityType, entityId, key) => {
      await TestBed.configureTestingModule({
        imports: [EntityDetailDialog],
        providers: [
          provideNoopAnimations(),
          { provide: MAT_DIALOG_DATA, useValue: { entityType, entityId } },
          { provide: OwnerApiService, useValue: api },
          { provide: CatApiService, useValue: catApi },
          { provide: VetApiService, useValue: vetApi },
          { provide: StayApiService, useValue: stayApi },
          { provide: MatDialogRef, useValue: dialogRef },
        ],
      }).compileComponents();
      const fixture = TestBed.createComponent(EntityDetailDialog);
      fixture.detectChanges();
      await fixture.whenStable();
      const close = fixture.nativeElement.querySelector('[data-practice="entity-close"]');
      for (const language of ['es', 'en'] as const) {
        TestBed.inject(I18nService).language.set(language);
        fixture.detectChanges();
        expect(close.getAttribute('aria-label')).toBe(
          fixture.componentInstance.text()[key].detail.close,
        );
      }
      fixture.componentInstance.showReference({ entityType: 'cat', entityId: 'cat-1' });
      fixture.detectChanges();
      expect(close.getAttribute('aria-label')).toBe(
        fixture.componentInstance.text().cats.detail.close,
      );
    },
  );

  it.each([
    ['owner', 'owner-1'],
    ['cat', 'cat-1'],
    ['vet', 'vet-1'],
  ] as const)(
    'emits the rendered %s reference only from saveCompleted',
    async (entityType, entityId) => {
      vetApi.getVetDetail.mockReturnValue(
        of({
          vet: {
            id: 'vet-1',
            editVersion: 0,
            name: 'Dr. Vet',
            phoneNumber: null,
            address: null,
            registrationNumber: null,
            notes: null,
          },
          cats: { totalElements: 0, items: [] },
        }),
      );
      await TestBed.configureTestingModule({
        imports: [EntityDetailDialog],
        providers: [
          provideNoopAnimations(),
          { provide: MAT_DIALOG_DATA, useValue: { entityType, entityId } },
          { provide: OwnerApiService, useValue: api },
          { provide: CatApiService, useValue: catApi },
          { provide: VetApiService, useValue: vetApi },
          { provide: StayApiService, useValue: stayApi },
          { provide: MatDialogRef, useValue: dialogRef },
        ],
      }).compileComponents();
      const fixture = TestBed.createComponent(EntityDetailDialog);
      const emitted = vi.fn();
      fixture.componentInstance.entityUpdated.subscribe(emitted);
      fixture.detectChanges();

      const detailComponent = fixture.debugElement.query(By.css(`app-${entityType}-detail`))
        .componentInstance as {
        saveCompleted: { emit(): void };
        cancelRequested: { emit(): void };
      };
      detailComponent.cancelRequested.emit();
      expect(emitted).not.toHaveBeenCalled();
      detailComponent.saveCompleted.emit();
      expect(emitted).toHaveBeenCalledWith({ entityType, entityId });
    },
  );

  it.each([
    ['owner', 'owner-1'],
    ['cat', 'cat-1'],
    ['vet', 'vet-1'],
  ] as const)(
    'locks rendered dialog exits throughout rejected and successful %s updates',
    async (entityType, entityId) => {
      api.getOwnerDetail.mockImplementation((id: string) =>
        of(
          detail(
            id === 'owner-2'
              ? secondOwner
              : api.updateOwner.mock.calls.length > 1
                ? updated
                : owner,
          ),
        ),
      );
      api.getOwners.mockReturnValue(of([owner]));
      catApi.getCatDetail.mockImplementation((id: string): any =>
        of({
          cat: {
            ...(catApi.updateCat.mock.calls.length > 1 ? updatedCat : cat),
            id,
          },
          stays: { totalElements: 0, items: [] },
        }),
      );
      vetApi.getVets.mockReturnValue(of([vet]));
      vetApi.getVetDetail.mockImplementation((id: string) =>
        of({
          vet: {
            ...(vetApi.updateVet.mock.calls.length > 1 ? updatedVet : vet),
            id,
          },
          cats: { totalElements: 0, items: [] },
        }),
      );
      const rejected = new Subject<Owner | Cat | Vet>();
      const succeeded = new Subject<Owner | Cat | Vet>();
      if (entityType === 'owner') {
        api.updateOwner.mockReturnValueOnce(rejected as Subject<Owner>);
        api.updateOwner.mockReturnValueOnce(succeeded as Subject<Owner>);
      } else if (entityType === 'cat') {
        catApi.updateCat.mockReturnValueOnce(rejected as Subject<Cat>);
        catApi.updateCat.mockReturnValueOnce(succeeded as Subject<Cat>);
      } else {
        vetApi.updateVet.mockReturnValueOnce(rejected as Subject<Vet>);
        vetApi.updateVet.mockReturnValueOnce(succeeded as Subject<Vet>);
      }
      await TestBed.configureTestingModule({
        imports: [EntityDetailDialog],
        providers: [
          provideNoopAnimations(),
          provideHttpClient(),
          { provide: MAT_DIALOG_DATA, useValue: { entityType: 'owner', entityId: 'owner-1' } },
          { provide: OwnerApiService, useValue: api },
          { provide: CatApiService, useValue: catApi },
          { provide: VetApiService, useValue: vetApi },
          { provide: StayApiService, useValue: stayApi },
          { provide: MatDialogRef, useValue: dialogRef },
        ],
      }).compileComponents();
      const fixture = TestBed.createComponent(EntityDetailDialog);
      const emitted = vi.fn();
      fixture.componentInstance.entityUpdated.subscribe(emitted);
      fixture.detectChanges();
      fixture.componentInstance.showReference({ entityType, entityId });
      fixture.detectChanges();

      const detailEditLabel =
        entityType === 'owner'
          ? fixture.componentInstance.text().owners.detail.edit
          : entityType === 'cat'
            ? fixture.componentInstance.text().cats.detail.edit
            : fixture.componentInstance.text().vets.detail.edit;
      buttonContaining(fixture, detailEditLabel).click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      const editorDebug = fixture.debugElement.query(By.css(`app-${entityType}-editor`));
      const editor = editorDebug.componentInstance as OwnerEditor | CatEditor | VetEditor;
      const form = editorDebug.query(By.css('form')).nativeElement as HTMLFormElement;
      const draft = `Rejected ${entityType} draft`;
      if (entityType === 'owner') (editor as OwnerEditor).fullName.set(draft);
      else if (entityType === 'cat') (editor as CatEditor).name.set(draft);
      else (editor as VetEditor).name.set(draft);
      fixture.detectChanges();

      const submit = () =>
        fixture.nativeElement.querySelector(
          `app-${entityType}-editor button[type="submit"]`,
        ) as HTMLButtonElement;
      const cancel = () =>
        fixture.nativeElement.querySelector(
          `app-${entityType}-editor button[mat-stroked-button]`,
        ) as HTMLButtonElement;
      const back = () =>
        fixture.nativeElement.querySelector('[data-dialog-focus]') as HTMLButtonElement;
      const close = () => fixture.nativeElement.querySelector('.close-button') as HTMLButtonElement;
      const headerSave = () =>
        fixture.nativeElement.querySelector('.header-save-button') as HTMLButtonElement;
      const headerCancel = () =>
        fixture.nativeElement.querySelector('.header-cancel-button') as HTMLButtonElement;

      submit().click();
      fixture.detectChanges();
      expect(submit().disabled).toBe(true);
      if (entityType === 'cat') expect(form.hasAttribute('inert')).toBe(true);
      expect(cancel().disabled).toBe(true);
      expect(headerSave().disabled).toBe(true);
      expect(headerCancel().disabled).toBe(true);
      expect(back().disabled).toBe(true);
      expect(close().disabled).toBe(true);
      expect(dialogRef.disableClose).toBe(true);

      cancel().click();
      back().click();
      close().click();
      fixture.detectChanges();
      expect(dialogRef.close).not.toHaveBeenCalled();
      expect(fixture.componentInstance.reference()).toEqual({ entityType, entityId });
      expect(fixture.componentInstance.editing()).toBe(true);
      expect(fixture.debugElement.query(By.css(`app-${entityType}-editor`))).not.toBeNull();

      rejected.error(new Error('rejected update'));
      fixture.detectChanges();
      expect(submit().disabled).toBe(false);
      if (entityType === 'cat') expect(form.hasAttribute('inert')).toBe(false);
      expect(cancel().disabled).toBe(false);
      expect(back().disabled).toBe(false);
      expect(close().disabled).toBe(false);
      expect(dialogRef.disableClose).toBe(false);
      expect(emitted).not.toHaveBeenCalled();
      expect(
        entityType === 'owner'
          ? (editor as OwnerEditor).fullName()
          : entityType === 'cat'
            ? (editor as CatEditor).name()
            : (editor as VetEditor).name(),
      ).toBe(draft);

      headerSave().click();
      fixture.detectChanges();
      if (entityType === 'cat') expect(form.hasAttribute('inert')).toBe(true);
      expect(dialogRef.disableClose).toBe(true);
      succeeded.next(
        entityType === 'owner' ? updated : entityType === 'cat' ? updatedCat : updatedVet,
      );
      succeeded.complete();
      fixture.detectChanges();

      expect(dialogRef.disableClose).toBe(false);
      expect(fixture.componentInstance.editing()).toBe(false);
      expect(fixture.debugElement.query(By.css(`app-${entityType}-editor`))).toBeNull();
      expect(emitted).toHaveBeenCalledTimes(1);
      expect(emitted).toHaveBeenCalledWith({ entityType, entityId });
      expect(fixture.nativeElement.textContent).toContain(
        entityType === 'owner'
          ? updated.fullName
          : entityType === 'cat'
            ? updatedCat.name
            : updatedVet.name,
      );
    },
  );

  it('ignores stale same-type successes and errors after a reference change', async () => {
    const first = new Subject<OwnerDetailResponse>();
    const second = new Subject<OwnerDetailResponse>();
    const third = new Subject<OwnerDetailResponse>();
    const fourth = new Subject<OwnerDetailResponse>();
    api.getOwnerDetail
      .mockImplementationOnce(() => first)
      .mockImplementationOnce(() => second)
      .mockImplementationOnce(() => third)
      .mockImplementationOnce(() => fourth);
    await TestBed.configureTestingModule({
      imports: [EntityDetailDialog],
      providers: [
        provideNoopAnimations(),
        { provide: MAT_DIALOG_DATA, useValue: { entityType: 'owner', entityId: 'owner-1' } },
        { provide: OwnerApiService, useValue: api },
        { provide: CatApiService, useValue: catApi },
        { provide: VetApiService, useValue: vetApi },
        { provide: StayApiService, useValue: stayApi },
        { provide: MatDialogRef, useValue: dialogRef },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(EntityDetailDialog);
    fixture.detectChanges();
    fixture.componentInstance.showReference({ entityType: 'owner', entityId: 'owner-2' });
    fixture.detectChanges();
    second.next(detail(secondOwner));
    fixture.detectChanges();
    first.next(detail(owner));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Grace Hopper');
    expect(fixture.nativeElement.textContent).not.toContain('Ada Lovelace');

    const thirdOwner = { ...owner, id: 'owner-3', fullName: 'Third Owner' };
    const fourthOwner = { ...owner, id: 'owner-4', fullName: 'Current Owner' };
    fixture.componentInstance.showReference({ entityType: 'owner', entityId: thirdOwner.id });
    fixture.detectChanges();
    fixture.componentInstance.showReference({ entityType: 'owner', entityId: fourthOwner.id });
    fixture.detectChanges();
    fourth.next(detail(fourthOwner));
    fixture.detectChanges();
    third.error(new Error('late failure'));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Current Owner');
    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeNull();
  });

  it('navigates detail to a paged list and child, then restores parent context and clamps the stored page', async () => {
    const initialPage = new Subject<any>();
    const requestedPage = new Subject<any>();
    const restoredInvalidPage = new Subject<any>();
    const clampedPage = new Subject<any>();
    api.getOwnerDetail.mockReturnValueOnce(
      of({ ...detail(owner), cats: { totalElements: 6, items: [] } }),
    );
    api.getOwnerCats
      .mockImplementationOnce(() => initialPage)
      .mockImplementationOnce(() => requestedPage)
      .mockImplementationOnce(() => restoredInvalidPage)
      .mockImplementationOnce(() => clampedPage);
    await TestBed.configureTestingModule({
      imports: [EntityDetailDialog],
      providers: [
        provideNoopAnimations(),
        { provide: MAT_DIALOG_DATA, useValue: { entityType: 'owner', entityId: 'owner-1' } },
        { provide: OwnerApiService, useValue: api },
        { provide: CatApiService, useValue: catApi },
        { provide: VetApiService, useValue: vetApi },
        { provide: StayApiService, useValue: stayApi },
        { provide: MatDialogRef, useValue: dialogRef },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(EntityDetailDialog);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const originalUrl = window.location.href;

    const associated = Array.from(fixture.nativeElement.querySelectorAll('button')).find(
      (button: any) => button.textContent.includes('6'),
    ) as HTMLButtonElement;
    associated.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.relationship-list')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('mat-progress-spinner')).not.toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain(
      fixture.componentInstance.text().entityDetail.loading,
    );
    initialPage.next({
      items: [catItem('cat-1')],
      page: 0,
      pageSize: 5,
      totalElements: 11,
      totalPages: 3,
    });
    fixture.detectChanges();
    fixture.componentInstance.pageChanged({
      pageIndex: 2,
      pageSize: 5,
      length: 11,
      previousPageIndex: 0,
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.relationship-list button')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('mat-progress-spinner')).not.toBeNull();
    requestedPage.next({
      items: [catItem('cat-6')],
      page: 2,
      pageSize: 5,
      totalElements: 11,
      totalPages: 3,
    });
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('.relationship-list button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.componentInstance.reference().entityType).toBe('cat');
    await fixture.whenStable();
    const focusSpy = vi.spyOn(HTMLElement.prototype, 'focus');
    vi.useFakeTimers();

    (fixture.nativeElement.querySelector('[data-dialog-focus]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.componentInstance.reference()).toEqual({
      entityType: 'owner',
      entityId: 'owner-1',
    });
    expect(fixture.componentInstance.title()).toBe(
      fixture.componentInstance.text().entityDetail.cats,
    );
    restoredInvalidPage.next({ items: [], page: 2, pageSize: 5, totalElements: 6, totalPages: 2 });
    fixture.detectChanges();
    clampedPage.next({
      items: [catItem('cat-6')],
      page: 1,
      pageSize: 5,
      totalElements: 6,
      totalPages: 2,
    });
    fixture.detectChanges();
    vi.runAllTimers();
    expect(api.getOwnerCats.mock.calls.map((call) => call[1])).toEqual([0, 2, 2, 1]);
    expect(fixture.componentInstance.relationshipPage()?.page).toBe(1);
    expect(focusSpy).toHaveBeenCalled();
    expect(focusSpy.mock.instances.at(-1)).toBe(
      fixture.nativeElement.querySelector('[data-dialog-focus]'),
    );
    vi.useRealTimers();
    expect(window.location.href).toBe(originalUrl);
  });

  it('protects list state from late responses and exposes empty, error, retry and bilingual paginator labels', async () => {
    const failed = new Subject<any>();
    const retried = new Subject<any>();
    const late = new Subject<any>();
    api.getOwnerCats
      .mockImplementationOnce(() => failed)
      .mockImplementationOnce(() => retried)
      .mockImplementationOnce(() => late);
    await TestBed.configureTestingModule({
      imports: [EntityDetailDialog],
      providers: [
        provideNoopAnimations(),
        { provide: MAT_DIALOG_DATA, useValue: { entityType: 'owner', entityId: 'owner-1' } },
        { provide: OwnerApiService, useValue: api },
        { provide: CatApiService, useValue: catApi },
        { provide: VetApiService, useValue: vetApi },
        { provide: StayApiService, useValue: stayApi },
        { provide: MatDialogRef, useValue: dialogRef },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(EntityDetailDialog);
    fixture.detectChanges();
    fixture.componentInstance.openCats({ entityType: 'owner', entityId: 'owner-1' });
    fixture.detectChanges();
    failed.error(new Error('failed'));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(
      fixture.componentInstance.text().entityDetail.loadFailed,
    );
    fixture.componentInstance.retryRelationship();
    retried.next({ items: [], page: 0, pageSize: 5, totalElements: 0, totalPages: 0 });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(
      fixture.componentInstance.text().entityDetail.empty,
    );

    fixture.componentInstance.retryRelationship();
    fixture.componentInstance.back();
    late.error(new Error('late'));
    fixture.detectChanges();
    expect(fixture.componentInstance.relationshipError()).toBe(false);

    const intl = fixture.debugElement.injector.get(MatPaginatorIntl);
    const i18n = TestBed.inject(I18nService);
    i18n.language.set('es');
    fixture.detectChanges();
    expect(intl.nextPageLabel).toBe('Página siguiente');
    i18n.language.set('en');
    fixture.detectChanges();
    expect(intl.nextPageLabel).toBe('Next page');
    expect(intl.getRangeLabel(1, 5, 6)).toBe('6–6 of 6');
  });

  it('navigates rendered direct Owner/Cat/Stay previews with localized labels and Back history', async () => {
    localStorage.setItem('catworld.language', 'en');
    const relationshipStay = {
      stayId: 'stay-1',
      startAt: '2030-01-01T10:00:00',
      endAt: '2030-01-03T10:00:00',
      status: 'RESERVED' as const,
    };
    api.getOwnerDetail.mockReturnValue(
      of({
        ...detail(owner),
        cats: { totalElements: 1, items: [catItem('cat-1')] },
        stays: { totalElements: 1, items: [relationshipStay] },
      }),
    );
    catApi.getCatDetail.mockReturnValue(
      of({
        cat: {
          id: 'cat-1',
          name: 'Milo',
          birthDate: '2020-01-01',
          sex: 'MALE',
          breed: null,
          coat: null,
          color: null,
          foodBrand: null,
          litterBrand: null,
          personality: null,
          notes: null,
          lastInternalDewormerName: null,
          lastInternalDewormingDate: null,
          lastExternalDewormerName: null,
          lastExternalDewormingDate: null,
          lastTripleFelineDate: null,
          lastRabiesDate: null,
          ownerId: 'owner-1',
          ownerName: 'Ada Lovelace',
          vetId: null,
          vetName: null,
        },
        stays: { totalElements: 1, items: [relationshipStay] },
      }),
    );
    stayApi.getStayDetail.mockReturnValue(
      of({
        stayId: 'stay-1',
        status: 'RESERVED',
        canEdit: true,
        canCancel: true,
        startAt: '2030-01-01T10:00:00',
        endAt: '2030-01-03T10:00:00',
        numberOfNights: 2,
        notes: null,
        owner: { id: 'owner-1', fullName: 'Ada Lovelace' },
        cats: { totalElements: 1, items: [catItem('cat-1')] },
      }),
    );
    await TestBed.configureTestingModule({
      imports: [EntityDetailDialog],
      providers: [
        provideNoopAnimations(),
        { provide: MAT_DIALOG_DATA, useValue: { entityType: 'owner', entityId: 'owner-1' } },
        { provide: OwnerApiService, useValue: api },
        { provide: CatApiService, useValue: catApi },
        { provide: VetApiService, useValue: vetApi },
        { provide: StayApiService, useValue: stayApi },
        { provide: MatDialogRef, useValue: dialogRef },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(EntityDetailDialog);
    fixture.detectChanges();

    const localizedStayLabel = buttonContaining(fixture, 'Reserved');
    expect(localizedStayLabel.textContent).toContain('1 Jan 2030, 10:00');
    localizedStayLabel.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.reference()).toEqual({
      entityType: 'stay',
      entityId: 'stay-1',
    });
    expect(stayApi.getStayDetail).toHaveBeenCalledWith('stay-1', false);

    buttonContaining(fixture, 'Ada Lovelace').click();
    fixture.detectChanges();
    expect(fixture.componentInstance.reference().entityType).toBe('owner');
    buttonContaining(fixture, fixture.componentInstance.text().entityDetail.back).click();
    fixture.detectChanges();
    expect(fixture.componentInstance.reference().entityType).toBe('stay');

    buttonContaining(fixture, 'Milo — Ada Lovelace').click();
    fixture.detectChanges();
    expect(fixture.componentInstance.reference()).toEqual({ entityType: 'cat', entityId: 'cat-1' });
    expect(catApi.getCatDetail).toHaveBeenCalledWith('cat-1');
    const catElement = (fixture.nativeElement as HTMLElement).querySelector('app-cat-detail')!;
    const identity = catElement.querySelector('.detail-identity');
    expect(identity?.querySelector('h3')?.textContent?.trim()).toBe('Milo');
    expect(identity?.querySelector('p')?.textContent?.trim()).toBe('No profile photo');
    expect(identity?.querySelector('button')).toBeNull();
    const sections = Array.from(catElement.children);
    expect(
      sections.map((section) =>
        section.classList.contains('profile-group')
          ? section.querySelector('h4')?.textContent?.trim()
          : section.className,
      ),
    ).toEqual([
      'detail-identity',
      'detail-fields',
      'Care',
      'Health',
      'Cat details',
      'detail-fields',
      'detail-gallery',
      'relationship-group',
      'detail-actions',
    ]);
    const catStay = buttonContaining(fixture, 'Reserved');
    catStay.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.reference().entityType).toBe('stay');
    buttonContaining(fixture, fixture.componentInstance.text().entityDetail.back).click();
    fixture.detectChanges();
    expect(fixture.componentInstance.reference().entityType).toBe('cat');
    expect(fixture.nativeElement.textContent).toContain('Milo');

    const root: HTMLElement = fixture.nativeElement;
    const content = root.querySelector('mat-dialog-content')!;
    const headerEdit = root.querySelector<HTMLButtonElement>('.header-edit-button')!;
    expect(headerEdit.nextElementSibling?.classList.contains('close-button')).toBe(true);
    content.scrollTop = 120;
    headerEdit.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(root.querySelector('app-cat-editor')).not.toBeNull();
    expect(content.scrollTop).toBe(0);
    expect(root.querySelector('.header-edit-button')).toBeNull();
  });

  it('drives rendered associated Stay/Cat lists through paginator, child and restored Back state', async () => {
    localStorage.setItem('catworld.language', 'en');
    const stayPage = {
      items: [
        {
          stayId: 'stay-1',
          startAt: '2030-01-01T10:00:00',
          endAt: '2030-01-03T10:00:00',
          status: 'RESERVED',
        },
      ],
      page: 0,
      pageSize: 5,
      totalElements: 6,
      totalPages: 2,
    };
    api.getOwnerDetail.mockReturnValue(
      of({
        ...detail(owner),
        cats: { totalElements: 1, items: [catItem('cat-1')] },
        stays: { totalElements: 6, items: [] },
      }),
    );
    api.getOwnerStays.mockImplementation((_id: string, page: number) =>
      of({ ...stayPage, page, items: [{ ...stayPage.items[0], stayId: `stay-${page + 1}` }] }),
    );
    catApi.getCatDetail.mockReturnValue(
      of({
        cat: {
          id: 'cat-1',
          name: 'Milo',
          birthDate: '2020-01-01',
          sex: 'MALE',
          breed: null,
          coat: null,
          color: null,
          foodBrand: null,
          litterBrand: null,
          personality: null,
          notes: null,
          lastInternalDewormerName: null,
          lastInternalDewormingDate: null,
          lastExternalDewormerName: null,
          lastExternalDewormingDate: null,
          lastTripleFelineDate: null,
          lastRabiesDate: null,
          ownerId: 'owner-1',
          ownerName: 'Ada Lovelace',
          vetId: null,
          vetName: null,
        },
        stays: { totalElements: 6, items: [] },
      }),
    );
    catApi.getCatStays.mockReturnValue(of(stayPage));
    stayApi.getStayDetail.mockImplementation((id?: string) =>
      of({
        stayId: id!,
        status: 'RESERVED',
        canEdit: true,
        canCancel: true,
        startAt: '2030-01-01T10:00:00',
        endAt: '2030-01-03T10:00:00',
        numberOfNights: 2,
        notes: null,
        owner: { id: 'owner-1', fullName: 'Ada Lovelace' },
        cats: { totalElements: 6, items: [] },
      }),
    );
    stayApi.getStayCats.mockReturnValue(
      of({ items: [catItem('cat-1')], page: 0, pageSize: 5, totalElements: 6, totalPages: 2 }),
    );
    await TestBed.configureTestingModule({
      imports: [EntityDetailDialog],
      providers: [
        provideNoopAnimations(),
        { provide: MAT_DIALOG_DATA, useValue: { entityType: 'owner', entityId: 'owner-1' } },
        { provide: OwnerApiService, useValue: api },
        { provide: CatApiService, useValue: catApi },
        { provide: VetApiService, useValue: vetApi },
        { provide: StayApiService, useValue: stayApi },
        { provide: MatDialogRef, useValue: dialogRef },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(EntityDetailDialog);
    fixture.detectChanges();

    buttonContaining(fixture, '6').click();
    fixture.detectChanges();
    expect(api.getOwnerStays).toHaveBeenCalledWith('owner-1', 0);
    expect(fixture.nativeElement.textContent).toContain('Reserved');
    (
      fixture.nativeElement.querySelector('.mat-mdc-paginator-navigation-next') as HTMLButtonElement
    ).click();
    fixture.detectChanges();
    expect(api.getOwnerStays).toHaveBeenCalledWith('owner-1', 1);
    buttonContaining(fixture, 'Reserved').click();
    fixture.detectChanges();
    expect(fixture.componentInstance.reference().entityId).toBe('stay-2');
    buttonContaining(fixture, fixture.componentInstance.text().entityDetail.back).click();
    fixture.detectChanges();
    expect(fixture.componentInstance.relationshipPage()?.page).toBe(1);
    expect(api.getOwnerStays).toHaveBeenLastCalledWith('owner-1', 1);

    buttonContaining(fixture, fixture.componentInstance.text().entityDetail.back).click();
    fixture.detectChanges();
    buttonContaining(fixture, 'Milo — Ada Lovelace').click();
    fixture.detectChanges();
    buttonContaining(fixture, '6').click();
    fixture.detectChanges();
    expect(catApi.getCatStays).toHaveBeenCalledWith('cat-1', 0);
    buttonContaining(fixture, 'Reserved').click();
    fixture.detectChanges();
    buttonContaining(fixture, '6').click();
    fixture.detectChanges();
    expect(stayApi.getStayCats).toHaveBeenCalledWith('stay-1', 0);
    buttonContaining(fixture, 'Milo — Ada Lovelace').click();
    fixture.detectChanges();
    expect(fixture.componentInstance.reference().entityType).toBe('cat');
    buttonContaining(fixture, fixture.componentInstance.text().entityDetail.back).click();
    fixture.detectChanges();
    expect(fixture.componentInstance.relationshipPage()?.page).toBe(0);
    expect(stayApi.getStayCats).toHaveBeenLastCalledWith('stay-1', 0);
  });

  it('lets the reactive dialog title provide the accessible name', () => {
    const entityUpdated = new Subject<{ entityType: 'owner'; entityId: string } | Stay>();
    const closed = new Subject<void>();
    const dialog = {
      open: vi.fn(() => ({
        componentInstance: { entityUpdated },
        afterClosed: () => closed.asObservable(),
      })),
    };
    TestBed.configureTestingModule({
      providers: [EntityDetailDialogService, { provide: MatDialog, useValue: dialog }],
    });
    const received: EntityDetailUpdate[] = [];
    const completed = vi.fn();
    TestBed.inject(EntityDetailDialogService)
      .open({ entityType: 'owner', entityId: 'owner-1' })
      .subscribe({ next: (update) => received.push(update), complete: completed });
    expect(dialog.open).toHaveBeenCalledWith(
      EntityDetailDialog,
      expect.not.objectContaining({ ariaLabel: expect.anything() }),
    );
    entityUpdated.next({ entityType: 'owner', entityId: 'owner-1' });
    entityUpdated.next(operationalStay);
    expect(received).toEqual([{ entityType: 'owner', entityId: 'owner-1' }, operationalStay]);
    expect(completed).not.toHaveBeenCalled();
    closed.next();
    expect(completed).toHaveBeenCalledOnce();
  });

  it('keeps a practice stay open on implicit dismissal and closes it from the exercise or its button', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        provideLocationMocks(),
        { provide: CatApiService, useValue: catApi },
        { provide: OwnerApiService, useValue: api },
        { provide: VetApiService, useValue: vetApi },
        { provide: StayApiService, useValue: stayApi },
      ],
    });
    const dialogs = TestBed.inject(MatDialog);
    const service = TestBed.inject(EntityDetailDialogService);
    const reference = { entityType: 'stay', entityId: operationalStay.stayId } as const;
    const completed = vi.fn();
    service.open(reference, true).subscribe({ complete: completed });
    TestBed.tick();
    const [practiceRef] = dialogs.openDialogs;
    const shell = practiceRef.componentInstance as EntityDetailDialog;
    shell.submissionChanged(true);
    shell.submissionChanged(false);
    TestBed.tick();

    const root = document.querySelector('[data-practice-stay-dialog="stay-1"]')!;
    expect(root.closest('mat-dialog-container')).not.toBeNull();
    const duration = root.querySelector('[data-practice-duration]')!;
    expect(duration.querySelectorAll('time')).toHaveLength(2);
    expect(duration.textContent).toContain(String(operationalStay.numberOfNights));

    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true });
    Object.defineProperty(escape, 'keyCode', { value: 27 });
    document.body.dispatchEvent(escape);
    document.querySelector<HTMLElement>('.cdk-overlay-backdrop')!.click();
    (TestBed.inject(Location) as SpyLocation).simulateUrlPop('/calendar');
    TestBed.tick();
    expect(dialogs.openDialogs).toEqual([practiceRef]);
    expect(completed).not.toHaveBeenCalled();

    const explicitlyClosed = firstValueFrom(practiceRef.afterClosed());
    root.querySelector<HTMLButtonElement>('[data-practice-close]')!.click();
    await explicitlyClosed;
    expect(completed).toHaveBeenCalledOnce();

    service.open({ entityType: 'owner', entityId: owner.id });
    service.open(reference, true);
    const [liveRef, secondPracticeRef] = dialogs.openDialogs;
    const exitClosed = firstValueFrom(secondPracticeRef.afterClosed());
    service.closePracticeDialogs();
    await exitClosed;
    expect(dialogs.openDialogs).toEqual([liveRef]);
  });

  it('closes a modified sample cat before leaving practice and keeps ordinary drafts protected', async () => {
    const active = signal(false);
    const returnToLanding = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const release = vi.fn().mockResolvedValue(undefined);
    const finish = vi.fn();
    const history = { pause: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideNoopAnimations(),
        provideRouter([]),
        { provide: CatApiService, useValue: catApi },
        { provide: OwnerApiService, useValue: api },
        { provide: VetApiService, useValue: vetApi },
        { provide: StayApiService, useValue: stayApi },
        { provide: PracticeHistory, useValue: history },
        {
          provide: PracticeAccess,
          useValue: {
            active,
            allow: vi.fn(),
            interrupted: () => false,
            mutations: EMPTY,
            returnToLanding,
            release,
            finish,
          },
        },
      ],
    }).overrideComponent(PracticeJourney, { set: { template: '' } });
    TestBed.inject(AuthSessionService).loginDemo(
      { accountId: 'practice-account', username: 'operator', role: 'STAFF' },
      'generation',
    );
    const service = TestBed.inject(EntityDetailDialogService);
    const dialogs = TestBed.inject(MatDialog);
    const openDraft = (name: string) => {
      service.open({ entityType: 'cat', entityId: cat.id });
      TestBed.tick();
      const ref = dialogs.openDialogs.at(-1)!;
      const shell = ref.componentInstance as EntityDetailDialog;
      shell.enterEdit();
      TestBed.tick();
      const editorNode = document.getElementById(ref.id)!.querySelector('app-cat-editor')!;
      (getDebugNode(editorNode) as DebugElement).componentInstance.name.set(name);
      expect(shell.hasCatDraft()).toBe(true);
      return ref;
    };
    const ordinary = openDraft('Ordinary draft');
    active.set(true);
    openDraft('Sample draft');
    const fixture = TestBed.createComponent(PracticeJourney);
    fixture.componentRef.setInput('start', { scope: 'cats', date: '2026-12-20' });
    release.mockImplementation(async () => expect(dialogs.openDialogs).toEqual([ordinary]));

    await fixture.componentInstance.leave('exit');
    expect(dialogs.openDialogs).toEqual([ordinary]);
    expect(document.querySelector('app-discard-changes-dialog')).toBeNull();
    expect(release).not.toHaveBeenCalled();
    expect(history.pause).not.toHaveBeenCalled();

    await fixture.componentInstance.leave('exit');
    expect(release).toHaveBeenCalledOnce();
    expect(finish).toHaveBeenCalledOnce();
    ordinary.close();
    TestBed.tick();
    expect(document.querySelector('app-discard-changes-dialog')).not.toBeNull();
  });

  it('closes the detail dialog and releases an enlarged informational photo on session loss', async () => {
    const getInformationalPhoto = vi.fn(() => of(new Blob(['jpeg'], { type: 'image/jpeg' })));
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        { provide: CatApiService, useValue: { ...catApi, getInformationalPhoto } },
        { provide: OwnerApiService, useValue: api },
        { provide: VetApiService, useValue: vetApi },
        { provide: StayApiService, useValue: stayApi },
        { provide: Router, useValue: { events: EMPTY, url: '/', navigate: vi.fn() } },
      ],
    });
    const createUrl = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValue('blob:private-gallery-photo');
    const revokeUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    try {
      const auth = TestBed.inject(AuthSessionService);
      auth.login({ accountId: 'admin', username: 'admin', role: 'ADMIN' }, 'test-csrf');
      TestBed.inject(EntityDetailDialogService).open({ entityType: 'cat', entityId: cat.id });
      const dialog = TestBed.inject(MatDialog);
      const ref = dialog.openDialogs[0];
      const detail = ref.componentInstance as EntityDetailDialog;
      const closed = firstValueFrom(ref.afterClosed());
      detail.openCatPhoto({
        catId: cat.id,
        catName: cat.name,
        ownerName: cat.ownerName,
        informationalPhotoId: 'photo-1',
      });
      TestBed.tick();
      const image = document.querySelector<HTMLImageElement>(
        'img[src="blob:private-gallery-photo"]',
      );
      expect(image).not.toBeNull();
      image!.dispatchEvent(new Event('load'));
      expect(detail.photoState()).toBe('success');
      expect(getInformationalPhoto).toHaveBeenCalledWith(cat.id, 'photo-1');
      expect(revokeUrl).not.toHaveBeenCalled();

      auth.logout();
      TestBed.tick();

      expect(revokeUrl).toHaveBeenCalledExactlyOnceWith('blob:private-gallery-photo');
      await closed;
      expect(dialog.openDialogs).toHaveLength(0);
      expect(document.body.contains(image)).toBe(false);
    } finally {
      createUrl.mockRestore();
      revokeUrl.mockRestore();
    }
  });

  it('keeps an effective cat draft through photo preview, a refused catalog warning, a failed save and a refused cancel', async () => {
    const savedBreed = 'Saved breed';
    catApi.getCatDetail.mockReturnValueOnce(
      of({
        cat: {
          ...cat,
          breed: savedBreed,
          catalogOptionIds: { breed: 'saved-breed-id' },
          hasPhoto: true,
        },
        stays: { totalElements: 0, items: [] },
      }),
    );
    const catalogText = { breed: 'Unlisted breed', foodBrand: 'Unlisted food brand' };
    catApi.updateCat
      .mockReturnValueOnce(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 409,
              error: { code: 'CAT_CATALOG_TEXT_CONFIRMATION_REQUIRED', fields: catalogText },
            }),
        ),
      )
      .mockReturnValueOnce(throwError(() => new Error('save rejected')));
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        { provide: CatApiService, useValue: catApi },
        { provide: OwnerApiService, useValue: api },
        { provide: VetApiService, useValue: vetApi },
        { provide: StayApiService, useValue: stayApi },
      ],
    });
    const dialog = TestBed.inject(MatDialog);
    TestBed.inject(EntityDetailDialogService).open({ entityType: 'cat', entityId: cat.id });
    TestBed.tick();
    document.querySelector<HTMLButtonElement>('.header-edit-button')!.click();
    TestBed.tick();
    const editorNode = () =>
      getDebugNode(document.querySelector('app-cat-editor')!) as DebugElement;
    const editor = editorNode().componentInstance as CatEditor;
    const gallery = editorNode().query(By.directive(CatInformationalPhotoGallery))
      .componentInstance as CatInformationalPhotoGallery;
    const portrait = editorNode().query(By.directive(CatPhotoInput))
      .componentInstance as CatPhotoInput;
    const indicator = () => document.querySelector('.cat-draft-indicator');
    const beforeUnload = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(indicator()).toBeNull();
    expect(beforeUnload()).toBe(false);

    editor.name.set('Draft name');
    TestBed.tick();
    expect(indicator()).not.toBeNull();
    expect(beforeUnload()).toBe(true);
    editor.name.set(cat.name);
    editor.breed.set('Another breed');
    editor.setCatalogSelection('breed', 'another-breed-id');
    TestBed.tick();
    expect(indicator()).not.toBeNull();
    editor.breed.set(savedBreed);
    editor.setCatalogSelection('breed', 'saved-breed-id');
    TestBed.tick();
    expect(indicator()).toBeNull();
    expect(beforeUnload()).toBe(false);
    portrait.markSavedPhotoForRemoval();
    TestBed.tick();
    expect(indicator()).not.toBeNull();
    portrait.undoRemoval();
    TestBed.tick();
    expect(indicator()).toBeNull();

    const picture = new File(['jpeg'], 'record.jpg', { type: 'image/jpeg' });
    gallery.stage(picture);
    TestBed.tick();
    gallery.showDraft(gallery.drafts()[0]);
    const preview = dialog.openDialogs[1];
    const previewClosed = firstValueFrom(preview.afterClosed());
    preview.close();
    await previewClosed;
    expect(gallery.files()).toEqual([picture]);

    editor.breed.set(catalogText.breed);
    editor.setCatalogSelection('breed');
    editor.changeFoodBrand(catalogText.foodBrand);
    editor.submit();
    TestBed.tick();
    expect(dialog.openDialogs).toHaveLength(2);
    expect(editor.submitting()).toBe(true);
    expect(indicator()).not.toBeNull();
    const warningRef = dialog.openDialogs[1];
    const warning = document.getElementById(warningRef.id)!;
    expect(warning.textContent).toContain(catalogText.breed);
    expect(warning.textContent).toContain(catalogText.foodBrand);
    const reviewed = firstValueFrom(warningRef.afterClosed());
    warning.querySelector<HTMLButtonElement>('mat-dialog-actions button:first-child')!.click();
    await reviewed;
    TestBed.tick();
    expect(catApi.updateCat).toHaveBeenCalledTimes(1);
    expect(editor.submitting()).toBe(false);
    expect(editor.breed()).toBe(catalogText.breed);
    expect(editor.foodBrand()).toBe(catalogText.foodBrand);
    expect(gallery.files()).toEqual([picture]);
    expect(indicator()).not.toBeNull();
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(
        editorNode().nativeElement.querySelector('input[name="breed"]'),
      ),
    );

    editor.submit();
    TestBed.tick();
    expect(indicator()).not.toBeNull();
    document
      .querySelector<HTMLButtonElement>('app-cat-editor .form-actions button[type=button]')!
      .click();
    TestBed.tick();
    const confirmation = dialog.openDialogs[1];
    const kept = firstValueFrom(confirmation.afterClosed());
    expect(document.querySelector('app-discard-changes-dialog h2')?.textContent?.trim()).toBe(
      TestBed.inject(I18nService).text().entityDetail.discardChanges.title,
    );
    const keepButton = document.querySelector<HTMLButtonElement>('.keep-editing')!;
    await vi.waitFor(() => expect(document.activeElement).toBe(keepButton));
    keepButton.click();
    await kept;
    expect(gallery.files()).toEqual([picture]);
    expect(editorNode().componentInstance).toBe(editor);

    document.querySelector<HTMLButtonElement>('.header-cancel-button')!.click();
    TestBed.tick();
    const discarded = firstValueFrom(dialog.openDialogs[1].afterClosed());
    document.querySelector<HTMLButtonElement>('.discard-changes')!.click();
    await discarded;
    TestBed.tick();
    expect(dialog.openDialogs).toHaveLength(1);
    expect(document.querySelector('app-cat-editor')).toBeNull();
    expect(indicator()).toBeNull();
  });

  it('protects a partial rabies date from Escape until the segments are cleared', async () => {
    catApi.getCatDetail.mockReturnValueOnce(of({ cat, stays: { totalElements: 0, items: [] } }));
    TestBed.configureTestingModule({
      providers: [provideNoopAnimations(), { provide: CatApiService, useValue: catApi }],
    });
    const auth = TestBed.inject(AuthSessionService);
    auth.login({ accountId: 'admin', username: 'admin', role: 'ADMIN' }, 'test-csrf');
    TestBed.inject(EntityDetailDialogService).open({ entityType: 'cat', entityId: cat.id });
    const dialog = TestBed.inject(MatDialog);
    const ref = dialog.openDialogs[0];
    TestBed.tick();
    document.querySelector<HTMLButtonElement>('.header-edit-button')!.click();
    TestBed.tick();
    const day = document.querySelector<HTMLInputElement>(
      '[data-practice="cat-rabies-date"] [data-part="day"]',
    )!;
    const indicator = () => document.querySelector('.cat-draft-indicator');
    const enterDay = (value: string) => {
      day.value = value;
      day.dispatchEvent(new Event('input', { bubbles: true }));
      TestBed.tick();
    };
    const escape = () => {
      day.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }),
      );
      TestBed.tick();
    };

    expect(indicator()).toBeNull();
    day.focus();
    enterDay('12');
    expect(indicator()).not.toBeNull();
    escape();
    expect(dialog.openDialogs).toHaveLength(2);
    const kept = firstValueFrom(dialog.openDialogs[1].afterClosed());
    document.querySelector<HTMLButtonElement>('.keep-editing')!.click();
    await kept;
    expect(day.value).toBe('12');

    enterDay('');
    expect(indicator()).toBeNull();
    const closed = firstValueFrom(ref.afterClosed());
    escape();
    await closed;
    expect(dialog.openDialogs).toHaveLength(0);
  });

  it('protects dirty cat edits across Material dismissal and preserves the internal Back destination', async () => {
    catApi.getCatDetail.mockReturnValueOnce(of({ cat, stays: { totalElements: 0, items: [] } }));
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        { provide: CatApiService, useValue: catApi },
        { provide: OwnerApiService, useValue: api },
        { provide: VetApiService, useValue: vetApi },
        { provide: StayApiService, useValue: stayApi },
      ],
    });
    const auth = TestBed.inject(AuthSessionService);
    auth.login({ accountId: 'admin', username: 'admin', role: 'ADMIN' }, 'test-csrf');
    TestBed.inject(EntityDetailDialogService).open({ entityType: 'owner', entityId: owner.id });
    const dialog = TestBed.inject(MatDialog);
    const ref = dialog.openDialogs[0];
    const shell = ref.componentInstance as EntityDetailDialog;
    shell.showReference({ entityType: 'cat', entityId: cat.id });
    TestBed.tick();
    document.querySelector<HTMLButtonElement>('.header-edit-button')!.click();
    TestBed.tick();
    const editor = (getDebugNode(document.querySelector('app-cat-editor')!) as DebugElement)
      .componentInstance as CatEditor;
    editor.name.set('Draft name');
    TestBed.tick();

    const dismissals = [
      () => document.querySelector<HTMLButtonElement>('.close-button')!.click(),
      () => document.querySelector<HTMLElement>('.cdk-overlay-backdrop')!.click(),
      () => {
        const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true });
        Object.defineProperty(escape, 'keyCode', { value: 27 });
        document.body.dispatchEvent(escape);
      },
    ];
    for (const dismiss of dismissals) {
      dismiss();
      TestBed.tick();
      expect(dialog.openDialogs).toHaveLength(2);
      const kept = firstValueFrom(dialog.openDialogs[1].afterClosed());
      document.querySelector<HTMLButtonElement>('.keep-editing')!.click();
      await kept;
      expect(editor.name()).toBe('Draft name');
      expect(shell.reference().entityType).toBe('cat');
    }

    document.querySelector<HTMLButtonElement>('.back-button')!.click();
    TestBed.tick();
    const discarded = firstValueFrom(dialog.openDialogs[1].afterClosed());
    shell.allowClose();
    expect(dialog.openDialogs).toHaveLength(2);
    document.querySelector<HTMLButtonElement>('.discard-changes')!.click();
    await discarded;
    TestBed.tick();
    expect(dialog.openDialogs).toEqual([ref]);
    expect(shell.reference().entityType).toBe('owner');

    shell.showReference({ entityType: 'cat', entityId: cat.id });
    TestBed.tick();
    document.querySelector<HTMLButtonElement>('.header-edit-button')!.click();
    TestBed.tick();
    const changedEditor = (getDebugNode(document.querySelector('app-cat-editor')!) as DebugElement)
      .componentInstance as CatEditor;
    changedEditor.name.set('Second draft');
    const portrait = (getDebugNode(document.querySelector('app-cat-photo-input')!) as DebugElement)
      .componentInstance as CatPhotoInput;
    portrait.restore(new File(['jpeg'], 'portrait.jpg', { type: 'image/jpeg' }));
    const portraitUrl = portrait.previewUrl();
    const revoke = vi.spyOn(URL, 'revokeObjectURL');
    try {
      const closed = firstValueFrom(ref.afterClosed());
      document.querySelector<HTMLButtonElement>('.close-button')!.click();
      TestBed.tick();
      expect(dialog.openDialogs).toHaveLength(2);
      auth.logout();
      TestBed.tick();
      expect(revoke).toHaveBeenCalledWith(portraitUrl);
      await closed;
      await vi.waitFor(() => expect(dialog.openDialogs).toHaveLength(0));
    } finally {
      revoke.mockRestore();
    }
  });

  it.each([
    { scenario: 'restores history and discards on Back', superseded: false },
    { scenario: 'retains the first decision when Back is repeated', superseded: true },
    { scenario: 'only closes a saved photo over a clean editor', preview: 'saved' },
    { scenario: 'only closes a staged photo over a changed editor', preview: 'staged' },
  ])(
    'preserves the current action and route history when navigating Back from a cat detail dialog: $scenario',
    async ({ superseded, preview }) => {
      catApi.getCatDetail.mockReturnValueOnce(of({ cat, stays: { totalElements: 0, items: [] } }));
      TestBed.configureTestingModule({
        providers: [
          provideNoopAnimations(),
          provideLocationMocks(),
          provideRouter(
            [
              { path: 'previous', component: CatDraftTestRoute },
              {
                path: 'cats',
                component: CatDraftTestRoute,
                canDeactivate: [confirmCatDraftNavigation],
              },
            ],
            withRouterConfig({ canceledNavigationResolution: 'computed' }),
          ),
          {
            provide: CatApiService,
            useValue: {
              ...catApi,
              getInformationalPhoto: () => of(new Blob(['jpeg'], { type: 'image/jpeg' })),
            },
          },
          { provide: OwnerApiService, useValue: api },
          { provide: VetApiService, useValue: vetApi },
          { provide: StayApiService, useValue: stayApi },
        ],
      });
      const router = TestBed.inject(Router);
      const location = TestBed.inject(Location);
      router.setUpLocationChangeListener();
      const previous = '/previous?filter=kept#results';
      const harness = await RouterTestingHarness.create('/previous?filter=older');
      await harness.navigateByUrl(previous);
      await harness.navigateByUrl('/cats');
      const auth = TestBed.inject(AuthSessionService);
      auth.login({ accountId: 'admin', username: 'admin', role: 'ADMIN' }, 'test-csrf');
      const dialog = TestBed.inject(MatDialog);
      TestBed.inject(EntityDetailDialogService).open({ entityType: 'cat', entityId: cat.id });
      TestBed.tick();
      document.querySelector<HTMLButtonElement>('.header-edit-button')!.click();
      TestBed.tick();
      const editorNode = getDebugNode(document.querySelector('app-cat-editor')!) as DebugElement;
      const editor = editorNode.componentInstance as CatEditor;
      if (preview) {
        const gallery = editorNode.query(By.directive(CatInformationalPhotoGallery))
          .componentInstance as CatInformationalPhotoGallery;
        const stagedPhoto = new File(['jpeg'], 'staged.jpg', { type: 'image/jpeg' });
        if (preview === 'staged') {
          editor.name.set('Draft name');
          gallery.stage(stagedPhoto);
          TestBed.tick();
          gallery.showDraft(gallery.drafts()[0]);
        } else {
          gallery.showSaved('photo-1');
        }

        expect(dialog.openDialogs).toHaveLength(2);
        const closed = firstValueFrom(dialog.openDialogs[1].afterClosed());
        location.back();
        await closed;
        await vi.waitFor(() => {
          expect(location.path()).toBe('/cats');
          expect(dialog.openDialogs).toHaveLength(1);
        });
        expect(router.url).toBe('/cats');
        expect(document.querySelector('app-cat-editor')).not.toBeNull();
        expect(document.querySelector('.keep-editing')).toBeNull();
        if (preview === 'staged') {
          expect(editor.name()).toBe('Draft name');
          expect(gallery.files()).toEqual([stagedPhoto]);
        }
        return;
      }

      editor.name.set('Draft name');
      TestBed.tick();

      const goBack = async () => {
        location.back();
        await vi.waitFor(() => {
          TestBed.tick();
          expect(document.querySelector('.keep-editing')).not.toBeNull();
        });
        expect(router.url).toBe('/cats');
        expect(dialog.openDialogs).toHaveLength(2);
      };

      await goBack();
      document.querySelector<HTMLButtonElement>('.keep-editing')!.click();
      await vi.waitFor(() => {
        expect(dialog.openDialogs).toHaveLength(1);
        expect(location.path()).toBe('/cats');
      });
      expect(editor.name()).toBe('Draft name');

      await goBack();
      if (superseded) {
        location.back();
        await vi.waitFor(() => expect(location.path()).toBe('/cats'));
        expect(dialog.openDialogs).toHaveLength(2);
      }
      const navigated = firstValueFrom(
        router.events.pipe(filter((e) => e instanceof NavigationEnd)),
      );
      document.querySelector<HTMLButtonElement>('.discard-changes')!.click();
      await navigated;
      expect(router.url).toBe(previous);
      await vi.waitFor(() => expect(dialog.openDialogs).toHaveLength(0));

      if (!superseded) {
        const forwarded = firstValueFrom(
          router.events.pipe(filter((e) => e instanceof NavigationEnd)),
        );
        location.forward();
        await forwarded;
        expect(router.url).toBe('/cats');
      }
    },
  );

  it('keeps the operational edit load failure separate and retries the operational GET', async () => {
    const pricingGate = new Subject<Stay>();
    const failed = new Subject<Stay>();
    const retried = new Subject<Stay>();
    stayApi.getStayById
      .mockImplementationOnce(() => pricingGate)
      .mockImplementationOnce(() => failed)
      .mockImplementationOnce(() => retried);
    await TestBed.configureTestingModule({
      imports: [StayDetail],
      providers: [
        provideNoopAnimations(),
        { provide: StayApiService, useValue: stayApi },
        { provide: AuthSessionService, useValue: { hasRole: () => true, sessionResumed: EMPTY } },
        { provide: NightlyReferenceRateApiService, useValue: { getCurrentRates: () => of([]) } },
        { provide: MatDialog, useValue: { open: vi.fn() } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(StayDetail);
    fixture.componentRef.setInput('entityId', 'stay-1');
    fixture.componentRef.setInput('editing', false);
    fixture.detectChanges();
    fixture.componentRef.setInput('editing', true);
    fixture.detectChanges();

    failed.error(new Error('operational load failed'));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(
      fixture.componentInstance.text().stays.detail.operationalLoadFailed,
    );
    expect(fixture.componentInstance.error()).toBe(false);

    fixture.componentInstance.loadOperational();
    retried.next(operationalStay);
    fixture.detectChanges();
    expect(stayApi.getStayById).toHaveBeenCalledTimes(3);
    expect(fixture.componentInstance.operationalLoading()).toBe(false);
    expect(fixture.debugElement.query(By.directive(StayEditor))).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.cancel-edit')).not.toBeNull();
  });

  it('never exposes late operational success or error under a newer Stay reference', async () => {
    const first = new Subject<Stay>();
    const second = new Subject<Stay>();
    const third = new Subject<Stay>();
    const fourth = new Subject<Stay>();
    let request = 0;
    stayApi.getStayById.mockImplementation(() => {
      const current = request++;
      if (current % 2 === 0) return of(operationalStay);
      return [first, second, third, fourth][Math.floor(current / 2)];
    });
    await TestBed.configureTestingModule({
      imports: [StayDetail],
      providers: [
        provideNoopAnimations(),
        { provide: StayApiService, useValue: stayApi },
        { provide: AuthSessionService, useValue: { hasRole: () => true, sessionResumed: EMPTY } },
        { provide: NightlyReferenceRateApiService, useValue: { getCurrentRates: () => of([]) } },
        { provide: MatDialog, useValue: { open: vi.fn() } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(StayDetail);
    fixture.componentRef.setInput('entityId', 'stay-1');
    fixture.componentRef.setInput('editing', true);
    fixture.detectChanges();
    fixture.componentRef.setInput('entityId', 'stay-2');
    fixture.detectChanges();
    second.next({ ...operationalStay, stayId: 'stay-2' });
    first.next(operationalStay);
    fixture.detectChanges();
    expect(fixture.componentInstance.operationalStay()?.stayId).toBe('stay-2');

    fixture.componentRef.setInput('entityId', 'stay-3');
    fixture.detectChanges();
    fixture.componentRef.setInput('entityId', 'stay-4');
    fixture.detectChanges();
    fourth.next({ ...operationalStay, stayId: 'stay-4' });
    third.error(new Error('late error'));
    fixture.detectChanges();
    expect(fixture.componentInstance.operationalStay()?.stayId).toBe('stay-4');
    expect(fixture.componentInstance.operationalError()).toBe(false);
  });

  it('marks deceased tutors and cats in the lightweight Stay detail', async () => {
    const detail = stayDetailResponse('stay-1');
    stayApi.getStayDetail.mockReturnValue(
      of({
        ...detail,
        owner: { ...detail.owner, deceased: true },
        cats: {
          totalElements: 2,
          items: [
            { ...catItem('cat-1'), deceased: true, ownerDeceased: true },
            {
              id: 'cat-2',
              name: 'Luna',
              ownerId: 'owner-2',
              ownerName: 'Grace Hopper',
              deceased: false,
              ownerDeceased: false,
            },
          ],
        },
      }),
    );
    stayApi.getStayById.mockReturnValue(of(operationalStay));
    await TestBed.configureTestingModule({
      imports: [StayDetail],
      providers: [provideNoopAnimations(), { provide: StayApiService, useValue: stayApi }],
    }).compileComponents();
    const fixture = TestBed.createComponent(StayDetail);
    fixture.componentRef.setInput('entityId', 'stay-1');
    fixture.componentRef.setInput('editing', false);
    fixture.detectChanges();
    const deceased = fixture.componentInstance.text().entityDetail.deceased;
    const markers = (name: string) =>
      [...buttonContaining(fixture, name).querySelectorAll('[role="img"]')].map((marker) =>
        marker.getAttribute('aria-label'),
      );

    expect(markers('Ada Lovelace')).toEqual([deceased]);
    expect(markers('Milo')).toEqual([deceased, deceased]);
    expect(markers('Luna')).toEqual([]);
    expect(buttonContaining(fixture, 'Milo').textContent).toMatch(
      /Milo\s*♥\s*—\s*Ada Lovelace\s*♥/,
    );
  });

  it.each([
    ['known', '100', true],
    ['null', null, false],
  ] as const)(
    'shows pricing in the header only after the full Stay proves a %s agreement',
    async (_label, agreedAmount, visible) => {
      stayApi.getStayDetail.mockReturnValue(of(stayDetailResponse('stay-1')));
      stayApi.getStayById.mockReturnValue(of({ ...operationalStay, agreedAmount }));
      await TestBed.configureTestingModule({
        imports: [EntityDetailDialog],
        providers: [
          provideNoopAnimations(),
          { provide: MAT_DIALOG_DATA, useValue: { entityType: 'stay', entityId: 'stay-1' } },
          { provide: OwnerApiService, useValue: api },
          { provide: CatApiService, useValue: catApi },
          { provide: VetApiService, useValue: vetApi },
          { provide: StayApiService, useValue: stayApi },
          { provide: MatDialogRef, useValue: dialogRef },
        ],
      }).compileComponents();
      const fixture = TestBed.createComponent(EntityDetailDialog);
      fixture.detectChanges();
      const header = (fixture.nativeElement as HTMLElement).querySelector('header')!;
      const buttons = [...header.querySelectorAll('button')].map((button) =>
        button.textContent?.trim(),
      );
      expect(buttons.includes(fixture.componentInstance.text().stays.detail.pricing)).toBe(visible);
      expect(buttons).toContain(fixture.componentInstance.text().stays.detail.edit);
    },
  );

  it('keeps lightweight detail usable and pricing hidden when the supplementary gate fails', async () => {
    stayApi.getStayDetail.mockReturnValue(of(stayDetailResponse('stay-1')));
    stayApi.getStayById.mockReturnValue(throwError(() => new Error('gate failed')));
    await TestBed.configureTestingModule({
      imports: [StayDetail],
      providers: [provideNoopAnimations(), { provide: StayApiService, useValue: stayApi }],
    }).compileComponents();
    const fixture = TestBed.createComponent(StayDetail);
    fixture.componentRef.setInput('entityId', 'stay-1');
    fixture.componentRef.setInput('editing', false);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Ada Lovelace');
    expect(fixture.componentInstance.error()).toBe(false);
    expect(fixture.componentInstance.pricingStay()).toBeNull();
  });

  it('ignores late pricing-gate responses and errors after the Stay reference changes', async () => {
    const first = new Subject<Stay>();
    const second = new Subject<Stay>();
    stayApi.getStayDetail.mockImplementation((id?: string) => of(stayDetailResponse(id ?? '')));
    stayApi.getStayById.mockReturnValueOnce(first).mockReturnValueOnce(second);
    await TestBed.configureTestingModule({
      imports: [StayDetail],
      providers: [provideNoopAnimations(), { provide: StayApiService, useValue: stayApi }],
    }).compileComponents();
    const fixture = TestBed.createComponent(StayDetail);
    fixture.componentRef.setInput('entityId', 'stay-1');
    fixture.componentRef.setInput('editing', false);
    fixture.detectChanges();
    fixture.componentRef.setInput('entityId', 'stay-2');
    fixture.detectChanges();
    first.next({ ...operationalStay, agreedAmount: '100' });
    expect(fixture.componentInstance.pricingStay()).toBeNull();
    second.next({ ...operationalStay, stayId: 'stay-2', agreedAmount: '100' });
    expect(fixture.componentInstance.pricingStay()?.stayId).toBe('stay-2');
    first.error(new Error('late gate failure'));
    expect(fixture.componentInstance.pricingStay()?.stayId).toBe('stay-2');
  });

  it.each([
    { selector: 'header', returnUrl: undefined },
    { selector: '.detail-actions-end', returnUrl: undefined },
    {
      selector: 'header',
      currentUrl: '/calendar',
      returnUrl: '/calendar?selectedDate=2026-12-10&expanded=true',
    },
    {
      selector: 'header',
      currentUrl: '/stays?page=1&statusFilter=RESERVED',
      returnUrl: '/stays?page=1&statusFilter=RESERVED#stay-stay-1',
    },
  ])(
    'navigates to pricing from $selector with the exact origin $returnUrl',
    async ({ selector, returnUrl, currentUrl }) => {
      const router = {
        events: EMPTY,
        url: currentUrl ?? '/stays?selectedStayId=stay-1&owner=Ada%20Lovelace',
        navigate: vi.fn().mockResolvedValue(true),
      };
      const location = { path: () => router.url, replaceState: vi.fn(), getState: () => null };
      stayApi.getStayDetail.mockReturnValue(of(stayDetailResponse('stay-1')));
      stayApi.getStayById.mockReturnValue(
        of({
          ...operationalStay,
          agreedAmount: '100',
          catIds: ['cat-1'],
          cats: [{ catId: 'cat-1', name: 'Milo' }],
        }),
      );
      await TestBed.configureTestingModule({
        imports: [EntityDetailDialog],
        providers: [
          provideNoopAnimations(),
          {
            provide: MAT_DIALOG_DATA,
            useValue: returnUrl
              ? { entityType: 'owner', entityId: 'owner-1', returnUrl }
              : { entityType: 'stay', entityId: 'stay-1' },
          },
          { provide: Location, useValue: location },
          { provide: OwnerApiService, useValue: api },
          { provide: CatApiService, useValue: catApi },
          { provide: VetApiService, useValue: vetApi },
          { provide: StayApiService, useValue: stayApi },
          { provide: MatDialogRef, useValue: dialogRef },
          { provide: Router, useValue: router },
        ],
      }).compileComponents();
      const fixture = TestBed.createComponent(EntityDetailDialog);
      fixture.detectChanges();
      if (returnUrl) {
        fixture.componentInstance.showReference({ entityType: 'cat', entityId: 'cat-1' });
        fixture.detectChanges();
        fixture.componentInstance.showReference({ entityType: 'stay', entityId: 'stay-1' });
        fixture.detectChanges();
      }
      const actions = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(selector)!;
      buttonContaining(
        { nativeElement: actions },
        fixture.componentInstance.text().stays.detail.pricing,
      ).click();
      expect(dialogRef.close).toHaveBeenCalledOnce();
      expect(router.navigate).toHaveBeenCalledWith(['/stays', 'stay-1', 'pricing'], {
        state: { stayPricingOrigin: returnUrl ?? router.url },
      });
      if (returnUrl) expect(location.replaceState).toHaveBeenCalledWith(returnUrl, '', null);
    },
  );

  it('drives rendered Stay cancel, rejected draft retention and authoritative locked save', async () => {
    localStorage.setItem('catworld.language', 'en');
    const relationshipStay = {
      stayId: 'stay-1',
      startAt: '2030-01-01T10:00:00',
      endAt: '2030-01-03T10:00:00',
      status: 'RESERVED' as const,
    };
    const authoritative = { ...operationalStay, notes: 'authoritative update' };
    const pending = new Subject<Stay>();
    const discard = vi
      .fn()
      .mockReturnValueOnce({ afterClosed: () => of(false) })
      .mockReturnValueOnce({ afterClosed: () => of(true) });
    api.getOwnerDetail.mockReturnValue(
      of({ ...detail(owner), stays: { totalElements: 1, items: [relationshipStay] } }),
    );
    stayApi.getStayDetail.mockImplementation(() =>
      of({
        stayId: 'stay-1',
        status: 'RESERVED',
        canEdit: true,
        canCancel: true,
        startAt: '2030-01-01T10:00:00',
        endAt: '2030-01-03T10:00:00',
        numberOfNights: 2,
        notes: stayApi.updateStay.mock.calls.length > 1 ? authoritative.notes : null,
        owner: { id: 'owner-1', fullName: 'Ada Lovelace' },
        cats: { totalElements: 0, items: [] },
      }),
    );
    stayApi.updateStay
      .mockReturnValueOnce(throwError(() => new Error('rejected update')))
      .mockReturnValueOnce(pending);
    await TestBed.configureTestingModule({
      imports: [EntityDetailDialog],
      providers: [
        provideNoopAnimations(),
        { provide: MAT_DIALOG_DATA, useValue: { entityType: 'owner', entityId: 'owner-1' } },
        { provide: OwnerApiService, useValue: api },
        { provide: CatApiService, useValue: catApi },
        { provide: VetApiService, useValue: vetApi },
        { provide: StayApiService, useValue: stayApi },
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: AuthSessionService, useValue: { hasRole: () => true, sessionResumed: EMPTY } },
        { provide: NightlyReferenceRateApiService, useValue: { getCurrentRates: () => of([]) } },
        { provide: MatDialog, useValue: { open: discard } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(EntityDetailDialog);
    fixture.detectChanges();
    const emitted = vi.fn();
    fixture.componentInstance.entityUpdated.subscribe(emitted);

    expect(fixture.debugElement.query(By.directive(StayEditor))).toBeNull();
    buttonContaining(fixture, 'Reserved').click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.header-cancel-button, .header-save-button')).toBeNull();
    const edit = root.querySelector<HTMLButtonElement>('.stay-header-buttons button')!;
    expect(edit.textContent?.trim()).toBe(fixture.componentInstance.text().stays.detail.edit);
    edit.click();
    fixture.detectChanges();
    let editor = fixture.debugElement.query(By.directive(StayEditor))
      .componentInstance as StayEditor;
    editor.notes.set('discard me');
    root.querySelector<HTMLButtonElement>('.header-cancel-button')!.click();
    fixture.detectChanges();
    expect(editor.notes()).toBe('discard me');
    expect(fixture.debugElement.query(By.directive(StayEditor))).not.toBeNull();

    root.querySelector<HTMLButtonElement>('.cancel-edit')!.click();
    fixture.detectChanges();
    expect(fixture.debugElement.query(By.directive(StayEditor))).toBeNull();

    buttonContaining(fixture, fixture.componentInstance.text().stays.detail.edit).click();
    fixture.detectChanges();
    editor = fixture.debugElement.query(By.directive(StayEditor)).componentInstance as StayEditor;
    expect(editor.notes()).toBe('');
    editor.notes.set('retained rejected draft');
    root.querySelector<HTMLButtonElement>('.header-save-button')!.click();
    fixture.detectChanges();
    expect(fixture.debugElement.query(By.directive(StayEditor))).not.toBeNull();
    expect(editor.notes()).toBe('retained rejected draft');

    buttonContaining(fixture, fixture.componentInstance.text().stays.edit.submit).click();
    fixture.detectChanges();
    expect(root.querySelector<HTMLButtonElement>('.header-save-button')!.disabled).toBe(true);
    expect(dialogRef.disableClose).toBe(true);
    expect(
      (fixture.nativeElement.querySelector('.close-button') as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (fixture.nativeElement.querySelector('[data-dialog-focus]') as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (fixture.nativeElement.querySelector('.cancel-edit') as HTMLButtonElement).disabled,
    ).toBe(true);

    pending.next(authoritative);
    pending.complete();
    fixture.detectChanges();
    expect(dialogRef.disableClose).toBe(false);
    expect(emitted).toHaveBeenCalledWith(authoritative);
    expect(fixture.componentInstance.editing()).toBe(false);
    expect(fixture.debugElement.query(By.directive(StayEditor))).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('authoritative update');
    expect(stayApi.getStayDetail).toHaveBeenCalledTimes(2);
    expect(discard).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['RESERVED', true],
    ['RESERVED', false],
    ['CHECKED_IN', true],
    ['CHECKED_OUT', false],
    ['CANCELLED', false],
  ] as const)('renders backend status %s with edit visibility %s', async (status, editable) => {
    stayApi.getStayDetail.mockReturnValue(
      of({
        stayId: 'stay-1',
        status,
        canEdit: editable,
        canCancel: status === 'RESERVED',
        startAt: '2030-01-01T10:00:00',
        endAt: '2030-01-03T10:00:00',
        numberOfNights: 2,
        notes: null,
        owner: { id: 'owner-1', fullName: 'Ada Lovelace' },
        cats: { totalElements: 0, items: [] },
      }),
    );
    await TestBed.configureTestingModule({
      imports: [EntityDetailDialog],
      providers: [
        provideNoopAnimations(),
        { provide: MAT_DIALOG_DATA, useValue: { entityType: 'stay', entityId: 'stay-1' } },
        { provide: OwnerApiService, useValue: api },
        { provide: CatApiService, useValue: catApi },
        { provide: VetApiService, useValue: vetApi },
        { provide: StayApiService, useValue: stayApi },
        { provide: MatDialogRef, useValue: dialogRef },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(EntityDetailDialog);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    for (const selector of ['header', '.detail-actions-end']) {
      const buttons = root.querySelectorAll(selector + ' button');
      const edit = [...buttons].find(
        (button) =>
          button.textContent?.trim() === fixture.componentInstance.text().stays.detail.edit,
      );
      expect(edit !== undefined).toBe(editable);
    }
    expect(fixture.nativeElement.textContent).toContain(
      fixture.componentInstance.text().stays.status[
        status === 'RESERVED'
          ? 'reserved'
          : status === 'CHECKED_IN'
            ? 'checked-in'
            : status === 'CHECKED_OUT'
              ? 'checked-out'
              : 'cancelled'
      ],
    );
  });

  it('keeps pricing alongside eligible cancellation and after authoritative cancellation', async () => {
    const afterClosed = new Subject<boolean>();
    const completeStay = {
      ...operationalStay,
      agreedAmount: '100',
      catIds: ['cat-1', 'cat-2', 'cat-3', 'cat-4'],
      cats: [
        { catId: 'cat-1', name: 'Milo' },
        { catId: 'cat-2', name: 'Nina' },
        { catId: 'cat-3', name: 'Luna' },
        { catId: 'cat-4', name: 'Leo' },
      ],
    };
    const delayedCompleteStay = new Subject<Stay>();
    const materialDialog = {
      open: vi.fn(() => ({ afterClosed: () => afterClosed.asObservable() })),
    };
    stayApi.getStayDetail
      .mockReturnValueOnce(
        of({
          stayId: 'stay-1',
          status: 'RESERVED',
          canEdit: true,
          canCancel: true,
          startAt: '2030-01-01T10:00:00',
          endAt: '2030-01-03T10:00:00',
          numberOfNights: 2,
          notes: null,
          owner: { id: 'owner-1', fullName: 'Ada Lovelace' },
          cats: { totalElements: 4, items: [] },
        }),
      )
      .mockReturnValueOnce(
        of({
          stayId: 'stay-1',
          status: 'CANCELLED',
          startAt: '2030-01-01T10:00:00',
          endAt: '2030-01-03T10:00:00',
          numberOfNights: 2,
          notes: null,
          owner: { id: 'owner-1', fullName: 'Ada Lovelace' },
          cats: { totalElements: 0, items: [] },
        }),
      );
    stayApi.getStayById
      .mockReturnValueOnce(delayedCompleteStay.asObservable())
      .mockReturnValueOnce(delayedCompleteStay.asObservable())
      .mockReturnValue(of(completeStay));
    await TestBed.configureTestingModule({
      imports: [EntityDetailDialog],
      providers: [
        provideNoopAnimations(),
        { provide: MAT_DIALOG_DATA, useValue: { entityType: 'stay', entityId: 'stay-1' } },
        { provide: OwnerApiService, useValue: api },
        { provide: CatApiService, useValue: catApi },
        { provide: VetApiService, useValue: vetApi },
        { provide: StayApiService, useValue: stayApi },
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: MatDialog, useValue: materialDialog },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(EntityDetailDialog);
    const emitted = vi.fn();
    fixture.componentInstance.entityUpdated.subscribe(emitted);
    fixture.detectChanges();

    const cancelButton = buttonContaining(
      fixture,
      fixture.componentInstance.text().stays.cancellation.action,
    );
    cancelButton.click();
    fixture.detectChanges();

    expect(materialDialog.open).not.toHaveBeenCalled();
    expect(cancelButton.disabled).toBe(true);
    expect(stayApi.getStayById).toHaveBeenCalledTimes(2);

    delayedCompleteStay.next(completeStay);
    fixture.detectChanges();

    expect(materialDialog.open).toHaveBeenCalledWith(
      StayCancellationDialog,
      expect.objectContaining({
        data: expect.objectContaining({
          stayId: 'stay-1',
          catNames: ['Milo', 'Nina', 'Luna', 'Leo'],
          ownerName: 'Ada Lovelace',
        }),
      }),
    );
    expect(stayApi.getStayDetail).toHaveBeenCalledTimes(1);

    afterClosed.next(true);
    fixture.detectChanges();

    expect(stayApi.getStayDetail).toHaveBeenCalledTimes(2);
    expect(emitted).toHaveBeenCalledWith({ entityType: 'stay', entityId: 'stay-1' });
    expect(fixture.nativeElement.textContent).toContain(
      fixture.componentInstance.text().stays.status.cancelled,
    );
    expect(fixture.nativeElement.textContent).toContain(
      fixture.componentInstance.text().stays.detail.pricing,
    );
    expect(
      [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].some(
        (button) =>
          button.textContent?.trim() === fixture.componentInstance.text().stays.cancellation.action,
      ),
    ).toBe(false);
  });

  it('blocks permanent deletion while independently loaded cancellation context is pending', async () => {
    const pricingGate = new Subject<Stay>();
    const cancellationContext = new Subject<Stay>();
    const cancellationClosed = new Subject<boolean>();
    const deletionClosed = new Subject<boolean>();
    const materialDialog = {
      open: vi.fn((component: unknown) => ({
        afterClosed: () =>
          component === StayCancellationDialog ? cancellationClosed : deletionClosed,
      })),
    };
    const deletableStay = { ...operationalStay, canDelete: true };
    stayApi.getStayDetail.mockReturnValue(of(stayDetailResponse('stay-1')));
    stayApi.getStayById
      .mockReturnValueOnce(pricingGate.asObservable())
      .mockReturnValueOnce(cancellationContext.asObservable());
    await TestBed.configureTestingModule({
      imports: [StayDetail],
      providers: [
        provideNoopAnimations(),
        { provide: StayApiService, useValue: stayApi },
        { provide: MatDialog, useValue: materialDialog },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(StayDetail);
    fixture.componentRef.setInput('entityId', 'stay-1');
    fixture.componentRef.setInput('editing', false);
    fixture.detectChanges();

    buttonContaining(fixture, fixture.componentInstance.text().stays.cancellation.action).click();
    fixture.detectChanges();
    expect(stayApi.getStayById).toHaveBeenCalledTimes(2);
    expect(fixture.componentInstance.cancellationContextLoading()).toBe(true);

    pricingGate.next(deletableStay);
    fixture.detectChanges();
    const deleteButton = buttonContaining(
      fixture,
      fixture.componentInstance.text().deletion.actions.deletePermanently,
    );
    expect(deleteButton.disabled).toBe(true);
    fixture.componentInstance.confirmPermanentDeletion(fixture.componentInstance.detail()!);
    expect(materialDialog.open).not.toHaveBeenCalled();
    expect(stayApi.deleteStay).not.toHaveBeenCalled();

    cancellationContext.next(deletableStay);
    fixture.detectChanges();
    expect(materialDialog.open).toHaveBeenCalledWith(
      StayCancellationDialog,
      expect.objectContaining({ data: expect.objectContaining({ stayId: 'stay-1' }) }),
    );
    expect(fixture.componentInstance.cancellationContextLoading()).toBe(false);

    cancellationClosed.next(false);
    cancellationClosed.complete();
    fixture.componentInstance.confirmPermanentDeletion(fixture.componentInstance.detail()!);
    expect(materialDialog.open).toHaveBeenLastCalledWith(
      PermanentDeletionConfirmationDialog,
      expect.any(Object),
    );
  });

  it('renders deletion only for exact eligibility and supplies a human Stay subject without deleting on dismissal', async () => {
    const afterClosed = new Subject<boolean>();
    const materialDialog = {
      open: vi.fn(() => ({ afterClosed: () => afterClosed.asObservable() })),
    };
    stayApi.getStayDetail.mockReturnValue(of(stayDetailResponse('stay-1')));
    stayApi.getStayById.mockReturnValue(
      of({
        ...operationalStay,
        canDelete: true,
        agreedAmount: '100',
        ownerName: 'Ada Lovelace',
        cats: [
          { catId: 'cat-1', name: 'Milo' },
          { catId: 'cat-2', name: 'Nina' },
        ],
      }),
    );
    await TestBed.configureTestingModule({
      imports: [StayDetail],
      providers: [
        provideNoopAnimations(),
        { provide: StayApiService, useValue: stayApi },
        { provide: MatDialog, useValue: materialDialog },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(StayDetail);
    fixture.componentRef.setInput('entityId', 'stay-1');
    fixture.componentRef.setInput('editing', false);
    fixture.detectChanges();

    expect(
      [
        ...(fixture.nativeElement as HTMLElement).querySelectorAll('.detail-actions-start button'),
      ].map((button) => button.textContent?.trim()),
    ).toEqual([
      fixture.componentInstance.text().stays.cancellation.action,
      fixture.componentInstance.text().deletion.actions.deletePermanently,
    ]);

    buttonContaining(
      fixture,
      fixture.componentInstance.text().deletion.actions.deletePermanently,
    ).click();
    expect(materialDialog.open).toHaveBeenCalledWith(
      PermanentDeletionConfirmationDialog,
      expect.objectContaining({
        data: expect.objectContaining({
          subject: expect.stringMatching(/Milo, Nina.*Ada Lovelace.*2030/),
        }),
      }),
    );
    afterClosed.next(false);
    expect(stayApi.deleteStay).not.toHaveBeenCalled();

    fixture.componentInstance.pricingStay.set({ ...operationalStay, canDelete: false });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain(
      fixture.componentInstance.text().deletion.actions.deletePermanently,
    );
  });

  it.each([
    ['204', null],
    ['404', new HttpErrorResponse({ status: 404 })],
  ] as const)('locks one root deletion request and completes on %s', async (_label, failure) => {
    const confirmation = new Subject<boolean>();
    const deletion = new Subject<void>();
    stayApi.getStayDetail.mockReturnValue(
      of({
        ...stayDetailResponse('stay-1'),
        cats: {
          totalElements: 2,
          items: [catItem('cat-1'), catItem('cat-2')],
        },
      }),
    );
    stayApi.getStayById.mockReturnValue(of({ ...operationalStay, canDelete: true }));
    stayApi.deleteStay.mockReturnValue(deletion);
    await TestBed.configureTestingModule({
      imports: [EntityDetailDialog],
      providers: [
        provideNoopAnimations(),
        { provide: MAT_DIALOG_DATA, useValue: { entityType: 'stay', entityId: 'stay-1' } },
        { provide: OwnerApiService, useValue: api },
        { provide: CatApiService, useValue: catApi },
        { provide: VetApiService, useValue: vetApi },
        { provide: StayApiService, useValue: stayApi },
        { provide: MatDialogRef, useValue: dialogRef },
        {
          provide: MatDialog,
          useValue: { open: vi.fn(() => ({ afterClosed: () => confirmation.asObservable() })) },
        },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(EntityDetailDialog);
    const emitted = vi.fn();
    fixture.componentInstance.entityUpdated.subscribe(emitted);
    fixture.detectChanges();
    buttonContaining(
      fixture,
      fixture.componentInstance.text().deletion.actions.deletePermanently,
    ).click();
    confirmation.next(true);
    fixture.detectChanges();

    expect(stayApi.deleteStay).toHaveBeenCalledOnce();
    expect(dialogRef.disableClose).toBe(true);
    expect(fixture.nativeElement.textContent).toContain(
      fixture.componentInstance.text().deletion.actions.deleting,
    );
    const referenceBeforeNavigation = fixture.componentInstance.reference();
    const historyBeforeNavigation = fixture.componentInstance.history();
    const relatedButtons = Array.from(
      fixture.nativeElement.querySelectorAll('.detail-field dd button, .relationship-group button'),
    ) as HTMLButtonElement[];
    expect(relatedButtons).toHaveLength(3);
    expect(relatedButtons.every((button) => button.disabled)).toBe(true);
    fixture.componentInstance.showReference({ entityType: 'owner', entityId: 'owner-1' });
    fixture.componentInstance.openCats({ entityType: 'stay', entityId: 'stay-1' });
    fixture.componentInstance.openStays({ entityType: 'owner', entityId: 'owner-1' });
    fixture.componentInstance.openCatPhoto({
      catId: 'cat-1',
      catName: 'Milo',
      ownerName: 'Ada Lovelace',
    });
    fixture.componentInstance.openStayPricing();
    fixture.componentInstance.back();
    expect(fixture.componentInstance.reference()).toBe(referenceBeforeNavigation);
    expect(fixture.componentInstance.history()).toBe(historyBeforeNavigation);
    expect(dialogRef.close).not.toHaveBeenCalled();
    const stayDetail = fixture.debugElement.query(By.directive(StayDetail))
      .componentInstance as StayDetail;
    stayDetail.detail.set({
      ...stayDetailResponse('stay-1'),
      cats: { totalElements: 4, items: [] },
    });
    fixture.detectChanges();
    expect(
      buttonContaining(fixture, fixture.componentInstance.text().entityDetail.associatedRecords(4))
        .disabled,
    ).toBe(true);
    buttonContaining(fixture, fixture.componentInstance.text().deletion.actions.deleting).click();
    expect(stayApi.deleteStay).toHaveBeenCalledOnce();

    if (failure) deletion.error(failure);
    else deletion.next();
    fixture.detectChanges();
    expect(emitted).toHaveBeenCalledWith({ entityType: 'stay', entityId: 'stay-1' });
    expect(dialogRef.close).toHaveBeenCalledOnce();
    expect(dialogRef.disableClose).toBe(false);
  });

  it.each([
    [403, 'forbidden'],
    [409, 'conflict'],
    [500, 'generic'],
  ] as const)('retains Stay detail with shared %s deletion feedback', async (status, kind) => {
    const confirmation = new Subject<boolean>();
    stayApi.getStayDetail.mockReturnValue(of(stayDetailResponse('stay-1')));
    stayApi.getStayById.mockReturnValue(of({ ...operationalStay, canDelete: true }));
    stayApi.deleteStay.mockReturnValue(throwError(() => new HttpErrorResponse({ status })));
    await TestBed.configureTestingModule({
      imports: [StayDetail],
      providers: [
        provideNoopAnimations(),
        { provide: StayApiService, useValue: stayApi },
        {
          provide: MatDialog,
          useValue: { open: vi.fn(() => ({ afterClosed: () => confirmation.asObservable() })) },
        },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(StayDetail);
    fixture.componentRef.setInput('entityId', 'stay-1');
    fixture.componentRef.setInput('editing', false);
    fixture.detectChanges();
    buttonContaining(
      fixture,
      fixture.componentInstance.text().deletion.actions.deletePermanently,
    ).click();
    confirmation.next(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(
      fixture.componentInstance.text().deletion.errors[kind],
    );
    expect(fixture.nativeElement.textContent).toContain('Ada Lovelace');
  });

  it('returns nested deletion through Back and reloads the immediately previous detail', async () => {
    await TestBed.configureTestingModule({
      imports: [EntityDetailDialog],
      providers: [
        provideNoopAnimations(),
        { provide: MAT_DIALOG_DATA, useValue: { entityType: 'owner', entityId: 'owner-1' } },
        { provide: OwnerApiService, useValue: api },
        { provide: CatApiService, useValue: catApi },
        { provide: VetApiService, useValue: vetApi },
        { provide: StayApiService, useValue: stayApi },
        { provide: MatDialogRef, useValue: dialogRef },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(EntityDetailDialog);
    const emitted = vi.fn();
    fixture.componentInstance.entityUpdated.subscribe(emitted);
    fixture.detectChanges();
    fixture.componentInstance.showReference({ entityType: 'stay', entityId: 'stay-1' });
    fixture.detectChanges();
    const ownerLoads = api.getOwnerDetail.mock.calls.length;
    const stay = fixture.debugElement.query(By.directive(StayDetail))
      .componentInstance as StayDetail;
    stay.deletionCompleted.emit({ entityType: 'stay', entityId: 'stay-1' });
    fixture.detectChanges();
    expect(fixture.componentInstance.reference()).toEqual({
      entityType: 'owner',
      entityId: 'owner-1',
    });
    expect(api.getOwnerDetail.mock.calls.length).toBeGreaterThan(ownerLoads);
    expect(emitted).not.toHaveBeenCalled();
    expect(dialogRef.close).not.toHaveBeenCalled();
  });

  it('reloads and clamps the immediately previous relationship page after nested deletion', async () => {
    const page = (pageNumber: number, totalPages: number) => ({
      items: [],
      page: pageNumber,
      pageSize: 5,
      totalElements: totalPages * 5,
      totalPages,
    });
    api.getOwnerStays
      .mockReturnValueOnce(of(page(0, 3)))
      .mockReturnValueOnce(of(page(2, 3)))
      .mockReturnValueOnce(of(page(2, 2)))
      .mockReturnValueOnce(of(page(1, 2)));
    await TestBed.configureTestingModule({
      imports: [EntityDetailDialog],
      providers: [
        provideNoopAnimations(),
        { provide: MAT_DIALOG_DATA, useValue: { entityType: 'owner', entityId: 'owner-1' } },
        { provide: OwnerApiService, useValue: api },
        { provide: CatApiService, useValue: catApi },
        { provide: VetApiService, useValue: vetApi },
        { provide: StayApiService, useValue: stayApi },
        { provide: MatDialogRef, useValue: dialogRef },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(EntityDetailDialog);
    fixture.detectChanges();
    fixture.componentInstance.openStays({ entityType: 'owner', entityId: 'owner-1' });
    fixture.componentInstance.pageChanged({ pageIndex: 2 } as any);
    fixture.componentInstance.showReference({ entityType: 'stay', entityId: 'stay-1' });
    fixture.detectChanges();
    const stay = fixture.debugElement.query(By.directive(StayDetail))
      .componentInstance as StayDetail;
    stay.deletionCompleted.emit({ entityType: 'stay', entityId: 'stay-1' });
    fixture.detectChanges();
    expect(api.getOwnerStays).toHaveBeenLastCalledWith('owner-1', 1);
    expect(fixture.componentInstance.relationshipPage()?.page).toBe(1);
    expect(fixture.componentInstance.entry()).toMatchObject({ kind: 'list', page: 1 });
  });

  function catItem(id: string) {
    return { id, name: 'Milo', ownerId: 'owner-1', ownerName: 'Ada Lovelace' };
  }

  function stayDetailResponse(stayId: string) {
    return {
      stayId,
      status: 'RESERVED' as const,
      canEdit: true,
      canCancel: true,
      startAt: '2030-01-01T10:00:00',
      endAt: '2030-01-03T10:00:00',
      numberOfNights: 2,
      notes: null,
      owner: { id: 'owner-1', fullName: 'Ada Lovelace' },
      cats: { totalElements: 0, items: [] },
    };
  }

  function buttonContaining(
    fixture: { nativeElement: HTMLElement },
    text: string,
  ): HTMLButtonElement {
    const button = [...fixture.nativeElement.querySelectorAll('button')].find((candidate) =>
      candidate.textContent?.includes(text),
    );
    expect(button).toBeDefined();
    return button!;
  }
});

describe('EntityDetailDialog cat photo destination', () => {
  afterEach(() => vi.restoreAllMocks());

  it('owns private loading, success, missing, error, back, and URL cleanup states', async () => {
    const photo = new Subject<Blob>();
    const beforeClosed = new Subject<void>();
    const catApi = {
      listInformationalPhotos: vi.fn(() => of([])),
      getCatDetail: vi.fn(() =>
        of({
          cat: {
            id: 'cat-1',
            name: 'Milo',
            birthDate: '2020-01-01',
            sex: 'MALE',
            breed: null,
            coat: null,
            color: null,
            foodBrand: null,
            litterBrand: null,
            personality: null,
            notes: null,
            lastInternalDewormerName: null,
            lastInternalDewormingDate: null,
            lastExternalDewormerName: null,
            lastExternalDewormingDate: null,
            lastTripleFelineDate: null,
            lastRabiesDate: null,
            ownerId: 'owner-1',
            ownerName: 'Ada',
            vetId: null,
            vetName: null,
            hasPhoto: true,
          },
          stays: { totalElements: 0, items: [] },
        }),
      ),
      getFramedCatPhoto: vi.fn(() =>
        of({
          blob: new Blob(['thumbnail'], { type: 'image/jpeg' }),
          frame: { frameX: 50, frameY: 50, frameZoom: 100 },
        }),
      ),
      getCatPhoto: vi.fn(() => photo.asObservable()),
    };
    const createUrl = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValueOnce('blob:profile-thumbnail')
      .mockReturnValueOnce('blob:cat-photo')
      .mockReturnValueOnce('blob:portrait-photo')
      .mockReturnValueOnce('blob:broken-photo')
      .mockReturnValueOnce('blob:close-photo');
    const revokeUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    await TestBed.configureTestingModule({
      imports: [EntityDetailDialog],
      providers: [
        provideNoopAnimations(),
        { provide: MAT_DIALOG_DATA, useValue: { entityType: 'cat', entityId: 'cat-1' } },
        { provide: CatApiService, useValue: catApi },
        { provide: OwnerApiService, useValue: {} },
        { provide: VetApiService, useValue: {} },
        { provide: StayApiService, useValue: {} },
        {
          provide: MatDialogRef,
          useValue: {
            disableClose: false,
            close: vi.fn(),
            updateSize: vi.fn(),
            beforeClosed: () => beforeClosed.asObservable(),
          },
        },
        { provide: Router, useValue: { events: EMPTY, url: '/', navigate: vi.fn() } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(EntityDetailDialog);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const viewPhoto = root.querySelector<HTMLButtonElement>('.detail-identity button')!;
    expect(viewPhoto?.getAttribute('aria-label')).toBe(
      fixture.componentInstance.text().cats.detail.viewPhoto,
    );
    expect(viewPhoto.querySelector('img')?.getAttribute('src')).toBe('blob:profile-thumbnail');
    expect(catApi.getFramedCatPhoto).toHaveBeenCalledExactlyOnceWith('cat-1');
    viewPhoto.click();
    fixture.detectChanges();
    expect(catApi.getCatPhoto).toHaveBeenCalledExactlyOnceWith('cat-1');
    expect(revokeUrl).toHaveBeenCalledExactlyOnceWith('blob:profile-thumbnail');
    expect(fixture.componentInstance.photoState()).toBe('loading');
    expect(fixture.componentInstance.title()).toBe(
      `${fixture.componentInstance.text().cats.detail.photo} — Milo (Ada)`,
    );

    photo.next(new Blob(['jpeg'], { type: 'image/jpeg' }));
    fixture.detectChanges();
    expect(createUrl).toHaveBeenCalledTimes(2);
    expect((fixture.nativeElement as HTMLElement).querySelector('img')?.getAttribute('src')).toBe(
      'blob:cat-photo',
    );
    expect(fixture.componentInstance.photoState()).toBe('loading');
    const settle = vi.spyOn(fixture.componentInstance, 'destinationSettled');
    const firstImage = (fixture.nativeElement as HTMLElement).querySelector('img')!;
    Object.defineProperties(firstImage, {
      naturalWidth: { configurable: true, value: 1600 },
      naturalHeight: { configurable: true, value: 900 },
    });
    firstImage.dispatchEvent(new Event('load'));
    expect(fixture.componentInstance.photoState()).toBe('success');
    expect(settle).toHaveBeenCalledTimes(1);
    const photoDialogRef = TestBed.inject(MatDialogRef);
    expect(photoDialogRef.updateSize).toHaveBeenCalled();
    expect(fixture.componentInstance.photoWidth()).toBeGreaterThan(
      fixture.componentInstance.photoHeight()!,
    );
    // Dismissing an enlarged photo returns to the cat instead of closing both layers.
    expect(fixture.componentInstance.allowClose()).toBe(false);
    expect(photoDialogRef.updateSize).toHaveBeenLastCalledWith(
      'min(52rem, calc(100vw - 2rem))',
      '',
    );
    expect(revokeUrl).toHaveBeenLastCalledWith('blob:cat-photo');
    expect(fixture.componentInstance.entry().kind).toBe('detail');
    firstImage.dispatchEvent(new Event('error'));
    expect(revokeUrl).toHaveBeenCalledTimes(2);

    catApi.getCatPhoto.mockReturnValueOnce(of(new Blob(['portrait'], { type: 'image/jpeg' })));
    fixture.componentInstance.openCatPhoto({
      catId: 'cat-1',
      catName: 'Milo with a long display name',
      ownerName: 'Ada with a long display name',
    });
    fixture.detectChanges();
    const portraitImage = (fixture.nativeElement as HTMLElement).querySelector('img')!;
    Object.defineProperties(portraitImage, {
      naturalWidth: { configurable: true, value: 600 },
      naturalHeight: { configurable: true, value: 1200 },
    });
    portraitImage.dispatchEvent(new Event('load'));
    expect(fixture.componentInstance.photoWidth()).toBeLessThan(
      fixture.componentInstance.photoHeight()!,
    );
    fixture.componentInstance.back();
    expect(revokeUrl).toHaveBeenCalledWith('blob:portrait-photo');

    catApi.getCatPhoto.mockReturnValueOnce(
      throwError(() => new HttpErrorResponse({ status: 404 })),
    );
    fixture.componentInstance.openCatPhoto({ catId: 'cat-1', catName: 'Milo', ownerName: 'Ada' });
    expect(fixture.componentInstance.photoState()).toBe('missing');
    fixture.componentInstance.back();
    catApi.getCatPhoto.mockReturnValueOnce(
      throwError(() => new HttpErrorResponse({ status: 500 })),
    );
    fixture.componentInstance.openCatPhoto({ catId: 'cat-1', catName: 'Milo', ownerName: 'Ada' });
    expect(fixture.componentInstance.photoState()).toBe('error');

    const broken = new Subject<Blob>();
    catApi.getCatPhoto.mockReturnValueOnce(broken.asObservable());
    fixture.componentInstance.back();
    fixture.componentInstance.openCatPhoto({ catId: 'cat-1', catName: 'Milo', ownerName: 'Ada' });
    broken.next(new Blob(['broken'], { type: 'image/jpeg' }));
    fixture.detectChanges();
    const brokenImage = (fixture.nativeElement as HTMLElement).querySelector('img')!;
    brokenImage.dispatchEvent(new Event('error'));
    expect(fixture.componentInstance.photoState()).toBe('error');
    expect(revokeUrl).toHaveBeenCalledWith('blob:broken-photo');
    brokenImage.dispatchEvent(new Event('load'));
    expect(fixture.componentInstance.photoState()).toBe('error');

    const closePhoto = new Subject<Blob>();
    catApi.getCatPhoto.mockReturnValueOnce(closePhoto.asObservable());
    fixture.componentInstance.back();
    fixture.componentInstance.openCatPhoto({ catId: 'cat-1', catName: 'Milo', ownerName: 'Ada' });
    expect(closePhoto.observers).toHaveLength(1);
    beforeClosed.next();
    expect(closePhoto.observers).toHaveLength(0);
    closePhoto.next(new Blob(['late'], { type: 'image/jpeg' }));
    expect(createUrl).toHaveBeenCalledTimes(4);

    const loadedBeforeClose = new Subject<Blob>();
    catApi.getCatPhoto.mockReturnValueOnce(loadedBeforeClose.asObservable());
    fixture.componentInstance.openCatPhoto({ catId: 'cat-1', catName: 'Milo', ownerName: 'Ada' });
    loadedBeforeClose.next(new Blob(['jpeg'], { type: 'image/jpeg' }));
    fixture.detectChanges();
    (fixture.nativeElement as HTMLElement).querySelector('img')!.dispatchEvent(new Event('load'));
    expect(fixture.componentInstance.photoState()).toBe('success');
    beforeClosed.next();
    expect(revokeUrl).toHaveBeenCalledWith('blob:close-photo');
    const revokeCount = revokeUrl.mock.calls.length;
    fixture.destroy();
    expect(revokeUrl).toHaveBeenCalledTimes(revokeCount);
  });
});
