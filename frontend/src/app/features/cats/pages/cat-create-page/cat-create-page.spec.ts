import { HttpErrorResponse } from '@angular/common/http';
import { NgModel } from '@angular/forms';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatAutocompleteHarness } from '@angular/material/autocomplete/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import {
  ActivatedRoute,
  convertToParamMap,
  DefaultUrlSerializer,
  NavigationStart,
  Router,
} from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { vi } from 'vitest';

import { Owner } from '../../../owners/models/owner.model';
import { OwnerApiService } from '../../../owners/services/owner-api.service';
import { Vet } from '../../../vets/models/vet.model';
import { VetApiService } from '../../../vets/services/vet-api.service';
import { Cat } from '../../models/cat.model';
import { CatApiService } from '../../services/cat-api.service';
import { CatCreatePage } from './cat-create-page';
import { CatPhotoInput } from '../../components/cat-photo-input/cat-photo-input';
import { CatProfileOptionsService } from '../../../../shared/cat-profile-options/cat-profile-options.service';
import { RemoteEntitySelector } from '../../../../shared/entity-lookup/remote-entity-selector';
import { OwnerLookup } from '../../../owners/models/owner.model';
import { VetLookup } from '../../../vets/models/vet.model';
import type { CatCreationDraft } from '../../../../core/creation-flow/creation-flow.models';
import { AuthSessionService } from '../../../../core/auth/auth-session.service';
import { BusinessTimeService } from '../../../../core/time/business-time.service';
import { CreationFlowService } from '../../../../core/creation-flow/creation-flow.service';

describe('CatCreatePage', () => {
  let component: CatCreatePage;
  let fixture: ComponentFixture<CatCreatePage>;
  let queryParams: Record<string, string>;

  const owners: Owner[] = [
    {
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
    },
  ];

  const vets: Vet[] = [
    {
      id: 'vet-1',
      editVersion: 0,
      name: 'Dr. Vet',
      address: null,
      phoneNumber: null,
      registrationNumber: null,
      notes: null,
    },
  ];

  const createdCat: Cat = {
    id: 'cat-1',
    updatedAt: '2026-10-05T13:00:00Z',
    name: 'Milo',
    birthDate: '2020-01-02',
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
    vetId: 'vet-1',
    vetName: 'Dr. Vet',
    hasPhoto: false,
  };

  const catApiService = {
    createCat: vi.fn(),
  };

  const profileOptions = {
    load: vi.fn(),
    loadVarieties: vi.fn(),
    refreshOptions: vi.fn(),
    refreshVarieties: vi.fn(),
    publish: vi.fn(),
    varieties: signal([
      { id: 'variety-royal-kitten', brandId: 'brand-1', name: 'Kitten' },
      { id: 'variety-other-kitten', brandId: 'brand-2', name: 'Kitten Other' },
    ]),
    catalog: signal({
      breed: [],
      coat: [],
      color: [],
      foodBrand: [{ id: 'brand-1', name: 'Royal Canin' }],
      litterDetail: [{ id: 'pine', name: 'Pine pellets' }],
      lastInternalDewormerName: [],
      lastExternalDewormerName: [],
    }),
  };

  const ownerApiService = {
    getOwners: vi.fn(),
    searchOwners: vi.fn(),
    getOwnerLookup: vi.fn(),
  };

  const vetApiService = {
    getVets: vi.fn(),
    searchVets: vi.fn(),
    getVetById: vi.fn(),
  };

  const routerEvents = new Subject<NavigationStart>();
  const router = {
    navigate: vi.fn(),
    events: routerEvents,
    parseUrl: (url: string) => new DefaultUrlSerializer().parse(url),
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    router.navigate.mockResolvedValue(true);
    queryParams = {};
    ownerApiService.getOwners.mockReturnValue(of(owners));
    vetApiService.getVets.mockReturnValue(of(vets));
    ownerApiService.getOwnerLookup.mockReturnValue(
      of({ id: 'owner-1', fullName: 'Ada Lovelace', currentCats: [] }),
    );
    vetApiService.getVetById.mockReturnValue(of(vets[0]));

    await TestBed.configureTestingModule({
      imports: [CatCreatePage],
      providers: [
        provideNoopAnimations(),
        { provide: CatProfileOptionsService, useValue: profileOptions },
        {
          provide: CatApiService,
          useValue: catApiService,
        },
        {
          provide: OwnerApiService,
          useValue: ownerApiService,
        },
        {
          provide: VetApiService,
          useValue: vetApiService,
        },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              get queryParamMap() {
                return convertToParamMap(queryParams);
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
    fixture = TestBed.createComponent(CatCreatePage);
    component = fixture.componentInstance;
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

  it('keeps the draft and explains an unconfirmed create without resending', () => {
    createComponent();
    fixture.detectChanges();
    catApiService.createCat.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    component.name.set('Milo');
    component.birthDate.set('2020-01-02');
    component.sex.set('MALE');
    component.ownerId.set('owner-1');
    component.submit();
    fixture.detectChanges();
    expect(component.error()).toBe(component.text().cats.create.errors.createUnconfirmed);
    expect(fixture.nativeElement.textContent).toContain(component.error());
    expect(component.name()).toBe('Milo');
    expect(catApiService.createCat).toHaveBeenCalledOnce();
    const link = fixture.nativeElement.querySelector('a[target="_blank"]') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/cats');
    expect(link.getAttribute('rel')).toContain('noopener');
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('queues informational photos for the same create request as the portrait', async () => {
    createComponent();
    fixture.detectChanges();
    catApiService.createCat.mockReturnValue(of(createdCat));
    component.name.set('Milo');
    component.birthDate.set('2020-01-02');
    component.sex.set('MALE');
    component.ownerId.set('owner-1');
    const portrait = new File(['portrait'], 'profile.jpg', { type: 'image/jpeg' });
    const attachments = [
      new File(['first'], 'first.jpg', { type: 'image/jpeg' }),
      new File(['second'], 'second.jpg', { type: 'image/jpeg' }),
    ];
    const stage = (selector: string, file: File) => {
      const input = fixture.nativeElement.querySelector(selector) as HTMLInputElement;
      Object.defineProperty(input, 'files', { configurable: true, value: [file] });
      input.dispatchEvent(new Event('change'));
      fixture.detectChanges();
    };
    stage('app-cat-photo-input input[type=file]', portrait);
    for (const attachment of attachments) {
      stage('app-cat-informational-photo-gallery input[type=file]', attachment);
    }

    expect(catApiService.createCat).not.toHaveBeenCalled();
    await submitRenderedForm();
    expect(catApiService.createCat).toHaveBeenCalledOnce();
    expect(catApiService.createCat).toHaveBeenCalledWith(expect.anything(), portrait, attachments);
  });

  it('explains the combined upload limit and keeps the queued images', async () => {
    createComponent();
    fixture.detectChanges();
    component.name.set('Milo');
    component.birthDate.set('2020-01-02');
    component.sex.set('MALE');
    component.ownerId.set('owner-1');
    const gallery = fixture.nativeElement.querySelector('app-cat-informational-photo-gallery');
    const input = gallery.querySelector('input[type=file]') as HTMLInputElement;
    for (const name of ['first.jpg', 'second.jpg']) {
      const file = new File(['record'], name, { type: 'image/jpeg' });
      Object.defineProperty(file, 'size', { value: 20 * 1024 * 1024 });
      Object.defineProperty(input, 'files', { configurable: true, value: [file] });
      input.dispatchEvent(new Event('change'));
      fixture.detectChanges();
    }

    await submitRenderedForm();
    expect(catApiService.createCat).not.toHaveBeenCalled();
    expect(component.error()).toContain('33 MiB');
    expect(gallery.querySelectorAll('li')).toHaveLength(2);
  });

  it('submits a brand and only its selected variety with the shared litter choice', async () => {
    createComponent();
    fixture.detectChanges();
    catApiService.createCat.mockReturnValue(of(createdCat));
    component.name.set('Milo');
    component.birthDate.set('2020-01-02');
    component.sex.set('MALE');
    component.ownerId.set('owner-1');

    const loader = TestbedHarnessEnvironment.loader(fixture);
    const food = await loader.getHarness(
      MatAutocompleteHarness.with({ selector: '[name=foodBrand]' }),
    );
    await food.enterText('royal');
    await food.selectOption({ text: 'Royal Canin' });
    const variety = await loader.getHarness(
      MatAutocompleteHarness.with({ selector: '[name=foodDetail]' }),
    );
    await variety.enterText('Kit');
    const options = await variety.getOptions();
    expect(await Promise.all(options.map((option) => option.getText()))).toEqual(['Kitten']);
    await variety.selectOption({ text: 'Kitten' });
    const litter = (fixture.nativeElement as HTMLElement).querySelector<HTMLSelectElement>(
      '[name=litterChoice]',
    )!;
    litter.value = 'shared';
    litter.dispatchEvent(new Event('change', { bubbles: true }));
    await fixture.whenStable();
    component.submit();

    expect(catApiService.createCat).toHaveBeenCalledWith(
      expect.objectContaining({
        foodBrand: 'Royal Canin',
        foodBrandId: 'brand-1',
        foodDetail: 'Kitten',
        foodVarietyId: 'variety-royal-kitten',
        foodVarietyBrandId: 'brand-1',
        litterBrand: 'Usa las de CatWorld',
      }),
      null,
      [],
    );
  });

  it.each(['restored', 'replacement'])(
    'requires a fresh variety choice after choosing the %s brand with the original name',
    async (change) => {
      const catalog = profileOptions.catalog();
      const varieties = profileOptions.varieties();
      const originalBrand = catalog.foodBrand[0]!;
      const newBrand = {
        ...originalBrand,
        id: change === 'restored' ? originalBrand.id : 'replacement-brand',
      };
      try {
        createComponent();
        component.name.set('Milo');
        component.birthDate.set('2020-01-02');
        component.sex.set('MALE');
        component.ownerId.set('owner-1');
        catApiService.createCat.mockReturnValue(of(createdCat));
        const loader = TestbedHarnessEnvironment.loader(fixture);
        const food = await loader.getHarness(
          MatAutocompleteHarness.with({ selector: '[name=foodBrand]' }),
        );
        const variety = await loader.getHarness(
          MatAutocompleteHarness.with({ selector: '[name=foodDetail]' }),
        );
        await food.enterText('Royal');
        await food.selectOption({ text: originalBrand.name });
        await variety.enterText('Kit');
        await variety.selectOption({ text: 'Kitten' });

        profileOptions.catalog.set({ ...catalog, foodBrand: [] });
        profileOptions.varieties.set([]);
        await fixture.whenStable();
        expect(component.foodBrand()).toBe(originalBrand.name);
        expect(component.foodDetail()).toBe('Kitten');
        const root = fixture.nativeElement as HTMLElement;
        const fields = root.querySelectorAll(
          'app-cat-profile-option-field[field^=food] .selection-unavailable',
        );
        expect(fields).toHaveLength(2);
        expect(
          root.querySelectorAll('app-cat-profile-option-field[field^=food] .lookup-success'),
        ).toHaveLength(0);

        profileOptions.catalog.set({ ...catalog, foodBrand: [newBrand] });
        profileOptions.varieties.set([
          { ...varieties[0]!, id: 'offered-variety', brandId: newBrand.id },
        ]);
        await fixture.whenStable();
        expect(
          root.querySelectorAll('app-cat-profile-option-field[field^=food] .lookup-success'),
        ).toHaveLength(0);
        await (await food.host()).focus();
        await food.selectOption({ text: newBrand.name });
        expect(component.foodDetail()).toBe('');
        await submitRenderedForm();
        const request = catApiService.createCat.mock.lastCall?.[0];
        expect(request).toMatchObject({ foodBrand: newBrand.name, foodBrandId: newBrand.id });
        expect(request).not.toHaveProperty('foodVarietyId');
        expect(request).not.toHaveProperty('unavailableCatalogFields');
      } finally {
        profileOptions.catalog.set(catalog);
        profileOptions.varieties.set(varieties);
      }
    },
  );

  it('links an explicitly selected own-litter option when creating a cat', async () => {
    createComponent();
    fixture.detectChanges();
    catApiService.createCat.mockReturnValue(of(createdCat));
    component.name.set('Milo');
    component.birthDate.set('2020-01-02');
    component.sex.set('MALE');
    component.ownerId.set('owner-1');

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('[name=litterBrand]')).toBeNull();
    const choice = root.querySelector<HTMLSelectElement>('[name=litterChoice]')!;
    choice.value = 'own';
    choice.dispatchEvent(new Event('change', { bubbles: true }));
    const loader = TestbedHarnessEnvironment.loader(fixture);
    const litter = await loader.getHarness(
      MatAutocompleteHarness.with({ selector: '[name=litterBrand]' }),
    );
    await litter.enterText('pine');
    await litter.selectOption({ text: 'Pine pellets' });
    component.submit();

    expect(catApiService.createCat).toHaveBeenCalledWith(
      expect.objectContaining({
        litterPreference: 'OWN',
        litterDetail: 'Pine pellets',
        catalogOptionIds: { litterDetail: 'pine' },
      }),
      null,
      [],
    );
  });

  it.each(['shared', ''])(
    'does not restore a discarded litter option after selecting "%s"',
    async (other) => {
      createComponent();
      fixture.detectChanges();
      catApiService.createCat.mockReturnValue(of(createdCat));
      component.name.set('Milo');
      component.birthDate.set('2020-01-02');
      component.sex.set('MALE');
      component.ownerId.set('owner-1');
      const root = fixture.nativeElement as HTMLElement;
      const select = root.querySelector<HTMLSelectElement>('[name=litterChoice]')!;
      const choose = (value: string) => {
        select.value = value;
        select.dispatchEvent(new Event('change', { bubbles: true }));
        fixture.detectChanges();
      };
      choose('own');
      const litter = await TestbedHarnessEnvironment.loader(fixture).getHarness(
        MatAutocompleteHarness.with({ selector: '[name=litterBrand]' }),
      );
      await litter.enterText('pine');
      await litter.selectOption({ text: 'Pine pellets' });
      expect(component.catalogSelection().litterDetail).toBe('pine');
      choose(other);
      choose('own');
      await fixture.whenStable();
      expect(root.querySelector<HTMLInputElement>('[name=litterBrand]')!.value).toBe('');
      component.submit();
      const request = catApiService.createCat.mock.lastCall?.[0];
      expect(request).toMatchObject({ litterPreference: 'OWN', litterDetail: null });
      expect(request?.catalogOptionIds?.litterDetail).toBeUndefined();
    },
  );

  it('marks an explicitly selected catalog value and clears its text and ID together', async () => {
    createComponent();
    fixture.detectChanges();
    const loader = TestbedHarnessEnvironment.loader(fixture);
    const food = await loader.getHarness(
      MatAutocompleteHarness.with({ selector: '[name=foodBrand]' }),
    );
    const root = fixture.nativeElement as HTMLElement;
    const control = root.querySelector('app-cat-profile-option-field[field=foodBrand]')!;
    const input = control.querySelector('input')!;
    expect(input.placeholder).toBe('');
    input.dispatchEvent(new Event('focus'));
    fixture.detectChanges();
    expect(input.placeholder).toContain('Royal Canin');

    await food.enterText('Royal Canin');
    expect(control.querySelector('.lookup-success')).toBeNull();
    expect(component.catalogSelection().foodBrand).toBeUndefined();
    await food.selectOption({ text: 'Royal Canin' });
    expect(control.querySelector('.lookup-success .success-check')).not.toBeNull();
    expect(control.querySelector('[role="status"]')?.textContent).toContain('Royal Canin');

    const clear = control.querySelector('button.clear-button')!;
    expect(clear.getAttribute('aria-label')).toBeTruthy();
    (clear as HTMLButtonElement).click();
    await fixture.whenStable();
    expect(input.value).toBe('');
    expect(control.querySelector('.lookup-success')).toBeNull();
    expect(component.catalogSelection().foodBrand).toBeUndefined();
    expect(component.foodBrand()).toBe('');
  });

  it('publishes only an explicitly selected catalog field as an administrator', async () => {
    const session = TestBed.inject(AuthSessionService);
    const credentials = { username: 'operator', password: 'password' };
    session.login(
      { accountId: credentials.username, username: credentials.username, role: 'STAFF' },
      'test-csrf',
    );
    createComponent();
    fixture.detectChanges();
    catApiService.createCat.mockReturnValue(of(createdCat));
    component.name.set('Milo');
    component.birthDate.set('2020-01-01');
    component.sex.set('MALE');
    component.ownerId.set('owner-1');
    component.breed.set('Mixed');
    component.color.set('Orange');
    fixture.detectChanges();

    profileOptions.publish.mockReturnValue(of({ id: 'breed-mixed', name: 'Mixed' }));
    const rendered = fixture.nativeElement as HTMLElement;
    const breedApproval = () =>
      rendered.querySelector<HTMLButtonElement>(
        'app-cat-profile-option-field[field=breed] .publish-option',
      );
    expect(breedApproval()).toBeNull();

    session.login(
      { accountId: credentials.username, username: credentials.username, role: 'ADMIN' },
      'test-csrf',
    );
    fixture.detectChanges();
    const form = component.text().cats.form;
    expect(breedApproval()?.textContent).toContain(
      form.publishOption('Mixed', form.catalogNames.breed),
    );
    expect(profileOptions.publish).not.toHaveBeenCalled();
    breedApproval()!.click();
    await fixture.whenStable();
    expect(profileOptions.publish).not.toHaveBeenCalled();
    const publication = document.querySelector('mat-dialog-container')!;
    expect(publication.textContent).toContain('Mixed');
    expect(publication.textContent).toContain(form.catalogNames.breed);
    publication.querySelector<HTMLButtonElement>('mat-dialog-actions button:last-child')!.click();
    await fixture.whenStable();
    expect(profileOptions.publish).toHaveBeenCalledWith('breed', 'Mixed', undefined);
    expect(catApiService.createCat).not.toHaveBeenCalled();
    await fixture.whenStable();
    component.submit();

    expect(catApiService.createCat).toHaveBeenCalledWith(
      expect.objectContaining({
        birthDate: '2020-01-01',
        breed: 'Mixed',
        color: 'Orange',
        catalogOptionIds: { breed: 'breed-mixed' },
      }),
      null,
      [],
    );
    expect(catApiService.createCat.mock.lastCall?.[0]).not.toHaveProperty('birthYear');
    expect(catApiService.createCat.mock.lastCall?.[0]).not.toHaveProperty('approveCatalogOptions');
    expect(profileOptions.publish).toHaveBeenCalledTimes(1);
  });

  it('retries one confirmed group of catalog values with the same staged photo', async () => {
    createComponent();
    component.name.set('Milo');
    component.birthDate.set('2020-01-01');
    component.sex.set('MALE');
    component.ownerId.set('owner-1');
    component.breed.set('Unlisted breed');
    component.foodBrand.set('Unlisted brand');
    fixture.detectChanges();
    const photo = new File(['image'], 'milo.jpg', { type: 'image/jpeg' });
    fixture.debugElement.query(By.directive(CatPhotoInput)).componentInstance.restore(photo);
    const fields = { breed: 'Unlisted breed', foodBrand: 'Unlisted brand' };
    catApiService.createCat
      .mockReturnValueOnce(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 409,
              error: { code: 'CAT_CATALOG_TEXT_CONFIRMATION_REQUIRED', fields },
            }),
        ),
      )
      .mockReturnValueOnce(of(createdCat));

    component.submit();
    await fixture.whenStable();
    const dialog = document.querySelector('mat-dialog-container')!;
    expect(dialog.textContent).toContain('Unlisted breed');
    expect(dialog.textContent).toContain('Unlisted brand');
    expect(catApiService.createCat).toHaveBeenCalledTimes(1);
    dialog.querySelector<HTMLButtonElement>('mat-dialog-actions button:last-child')!.click();
    await fixture.whenStable();

    expect(catApiService.createCat).toHaveBeenCalledTimes(2);
    const [original, sentPhoto] = catApiService.createCat.mock.calls[0];
    expect(sentPhoto).toBe(photo);
    expect(catApiService.createCat.mock.calls[1]).toEqual([
      { ...original, confirmedCatalogText: fields },
      photo,
      [],
    ]);
  });

  it('accepts the new birth year on retry once it is the year at the boarding business', () => {
    const clock = vi
      .spyOn(TestBed.inject(BusinessTimeService), 'currentLocalDateTime')
      .mockReturnValue('2098-12-31T23:59:59');
    try {
      createComponent();
      fixture.detectChanges();
      catApiService.createCat.mockReturnValue(of(createdCat));
      component.name.set('Milo');
      component.sex.set('MALE');
      component.ownerId.set('owner-1');
      component.yearOnly.set(true);
      component.birthYear.set('2099');

      component.submit();
      expect(catApiService.createCat).not.toHaveBeenCalled();
      expect(component.feedback.birthDateError()).toBe(component.text().cats.form.birthYearInvalid);

      clock.mockReturnValue('2099-01-01T00:00:00');
      component.submit();
      expect(catApiService.createCat).toHaveBeenCalledOnce();
      expect(catApiService.createCat.mock.lastCall?.[0]).toMatchObject({
        birthDate: null,
        birthYear: 2099,
      });
    } finally {
      clock.mockRestore();
    }
  });

  it('submits only the known birth year and keeps tutor instructions separate from notes', async () => {
    createComponent();
    fixture.detectChanges();
    catApiService.createCat.mockReturnValue(of(createdCat));
    component.name.set('Milo');
    component.sex.set('MALE');
    component.ownerId.set('owner-1');

    const form = fixture.nativeElement as HTMLElement;
    const yearOnly = form.querySelector<HTMLInputElement>('mat-checkbox input');
    expect(yearOnly).not.toBeNull();
    yearOnly!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    component.birthYear.set('999');
    component.submit();
    expect(catApiService.createCat).not.toHaveBeenCalled();
    expect(component.feedback.birthDateError()).toBe(component.text().cats.form.birthYearInvalid);

    const year = form.querySelector<HTMLInputElement>('input[name="birthYear"]')!;
    expect(year.hasAttribute('maxlength')).toBe(false);
    year.value = '20205';
    year.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(getMaterialErrorText()).toContain(component.text().cats.form.birthYearInvalid);
    component.submit();
    fixture.detectChanges();
    expect(year.value).toBe('20205');
    expect(getMaterialErrorText()).toContain(component.text().cats.form.birthYearInvalid);
    expect(catApiService.createCat).not.toHaveBeenCalled();

    year.value = '2020';
    year.dispatchEvent(new Event('input'));
    const care = form.querySelector<HTMLTextAreaElement>('textarea[name="careInstructions"]')!;
    care.value = '  Serve wet food separately.  ';
    care.dispatchEvent(new Event('input'));
    component.notes.set('Private note');
    component.submit();

    expect(catApiService.createCat).toHaveBeenCalledWith(
      expect.objectContaining({
        birthDate: null,
        birthYear: 2020,
        careInstructions: 'Serve wet food separately.',
        notes: 'Private note',
      }),
      null,
      [],
    );
  });

  it('keeps an explicit catalog decision pending if a match appears during text confirmation', async () => {
    createComponent();
    component.name.set('Milo');
    component.birthDate.set('2020-01-01');
    component.sex.set('MALE');
    component.ownerId.set('owner-1');
    component.breed.set('Unlisted breed');
    const textWarning = new HttpErrorResponse({
      status: 409,
      error: {
        code: 'CAT_CATALOG_TEXT_CONFIRMATION_REQUIRED',
        fields: { breed: 'Unlisted breed' },
      },
    });
    const catalogChanged = new HttpErrorResponse({
      status: 409,
      error: { code: 'CAT_CATALOG_SELECTION_CHANGED', field: 'breed', reason: 'selectAgain' },
    });
    catApiService.createCat
      .mockReturnValueOnce(throwError(() => textWarning))
      .mockReturnValue(throwError(() => catalogChanged));

    await submitRenderedForm();
    document.querySelector<HTMLButtonElement>('mat-dialog-actions button:last-child')!.click();
    await fixture.whenStable();
    expect(component.breed()).toBe('Unlisted breed');
    expect(component.catalogSelection().breed).toBeUndefined();
    await submitRenderedForm();
    expect(catApiService.createCat).toHaveBeenCalledTimes(2);
    setInputValue('breed', 'Unlisted breed revised');
    await submitRenderedForm();
    expect(catApiService.createCat).toHaveBeenCalledTimes(3);
    expect(catApiService.createCat.mock.lastCall?.[0]).toMatchObject({
      breed: 'Unlisted breed revised',
    });
    expect(catApiService.createCat.mock.lastCall?.[0]).not.toHaveProperty(
      'unavailableCatalogFields',
    );
  });

  it('keeps the removed brand and variety identities on the explicit text confirmation', async () => {
    const catalog = profileOptions.catalog();
    const varieties = profileOptions.varieties();
    const brand = catalog.foodBrand[0]!;
    const variety = varieties[0]!;
    const fields = { foodBrand: brand.name, foodDetail: variety.name };
    try {
      createComponent();
      component.name.set('Milo');
      component.birthDate.set('2020-01-01');
      component.sex.set('MALE');
      component.ownerId.set('owner-1');
      component.foodBrand.set(brand.name);
      component.foodDetail.set(variety.name);
      component.catalogSelection.set({ foodBrand: brand.id, foodDetail: variety.id });
      profileOptions.catalog.set({ ...catalog, foodBrand: [{ ...brand, id: 'brand-homonym' }] });
      profileOptions.varieties.set([
        { ...variety, id: 'variety-homonym', brandId: 'brand-homonym' },
      ]);
      catApiService.createCat
        .mockReturnValueOnce(
          throwError(
            () =>
              new HttpErrorResponse({
                status: 409,
                error: { code: 'CAT_CATALOG_TEXT_CONFIRMATION_REQUIRED', fields },
              }),
          ),
        )
        .mockReturnValueOnce(of(createdCat));

      await submitRenderedForm();
      const request = catApiService.createCat.mock.lastCall?.[0];
      expect(request).toMatchObject({
        ...fields,
        foodBrandId: brand.id,
        foodVarietyId: variety.id,
        foodVarietyBrandId: brand.id,
      });
      const dialog = document.querySelector('mat-dialog-container')!;
      expect(dialog.textContent).toContain(brand.name);
      expect(dialog.textContent).toContain(variety.name);
      dialog.querySelector<HTMLButtonElement>('mat-dialog-actions button:last-child')!.click();
      await fixture.whenStable();
      expect(catApiService.createCat.mock.lastCall?.[0]).toEqual({
        ...request,
        confirmedCatalogText: fields,
      });
    } finally {
      profileOptions.catalog.set(catalog);
      profileOptions.varieties.set(varieties);
    }
  });

  it('derives the year from the current exact date when changing the birth precision', async () => {
    createComponent();
    fixture.detectChanges();
    await fixture.whenStable();
    const form = fixture.nativeElement as HTMLElement;
    const toggle = form.querySelector<HTMLInputElement>('app-cat-birth-field mat-checkbox input')!;
    const changePrecision = async () => {
      toggle.click();
      fixture.detectChanges();
      await fixture.whenStable();
    };
    const updateBirth = (name: string, value: string) => {
      const field = form.querySelector<HTMLInputElement>(`[name="${name}"]`)!;
      field.value = value;
      field.dispatchEvent(new Event('input'));
    };
    const displayedValue = (name: string) =>
      form.querySelector<HTMLInputElement>(`[name="${name}"]`)?.value;

    await changePrecision();
    updateBirth('birthYear', '2020');
    await changePrecision();
    await changePrecision();
    expect(displayedValue('birthYear')).toBe('');

    await changePrecision();
    updateBirth('birthDate', '2001-02-03');
    await changePrecision();
    expect(displayedValue('birthYear')).toBe('2001');
    updateBirth('birthYear', '2020');
    await changePrecision();
    expect(displayedValue('birthDate')).toBe('2001-02-03');
    updateBirth('birthDate', '1999-02-03');
    await changePrecision();
    expect(displayedValue('birthYear')).toBe('1999');
  });

  it('renders Material cat create fields, selects, links and submit action', () => {
    createComponent();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelectorAll('mat-form-field')).toHaveLength(20);
    expect(compiled.querySelector('textarea[name="notes"]')).not.toBeNull();
    expect(compiled.querySelector('select[name=sex]')).not.toBeNull();
    expect(compiled.querySelector('select[name=coat]')).not.toBeNull();
    expect(compiled.querySelector('select[name=litterChoice]')).not.toBeNull();
    expect(compiled.querySelectorAll('app-remote-entity-selector')).toHaveLength(2);
    expect(ownerApiService.getOwners).not.toHaveBeenCalled();
    expect(vetApiService.getVets).not.toHaveBeenCalled();
    expect(compiled.querySelector('input[name="birthDate"]')).not.toBeNull();
    expect(compiled.querySelector('textarea[name="personality"]')).not.toBeNull();
    expect(compiled.querySelector('button[mat-flat-button]')).not.toBeNull();
    expect(compiled.querySelectorAll('a[mat-stroked-button]')).toHaveLength(2);
  });

  it('does not create a cat when the name is blank', async () => {
    createComponent();
    fixture.detectChanges();
    setInputValue('name', '   ');
    await submitRenderedForm();

    expect(catApiService.createCat).not.toHaveBeenCalled();
    expect(component.feedback.nameError()).toBe(component.text().cats.create.errors.nameRequired);
    expect(getMaterialErrorText()).toContain(component.text().cats.create.errors.nameRequired);
    expect(component.error()).toBeNull();
  });

  it('creates a cat with the current payload shape and returns to cats', () => {
    createComponent();
    fixture.detectChanges();
    catApiService.createCat.mockReturnValue(of(createdCat));

    component.name.set('  Milo  ');
    component.birthDate.set('2020-01-02');
    component.sex.set('MALE');
    component.ownerId.set('owner-1');
    component.vetId.set('vet-1');
    component.breed.set('  ');
    component.coat.set('short');
    component.color.set('');
    component.foodBrand.set(' chicken ');
    component.litterBrand.set('  ');
    component.personality.set(' friendly ');
    component.notes.set('  first line\n  second line  ');
    component.lastInternalDewormerName.set('');
    component.lastInternalDewormingDate.set('2025-01-01');
    component.lastExternalDewormerName.set(' topical ');
    component.lastExternalDewormingDate.set('');
    component.lastTripleFelineDate.set('2025-02-03');
    component.lastRabiesDate.set('');

    component.submit();

    expect(catApiService.createCat).toHaveBeenCalledWith(
      {
        name: 'Milo',
        birthDate: '2020-01-02',
        sex: 'MALE',
        breed: null,
        coat: 'short',
        color: null,
        foodBrand: 'chicken',
        litterBrand: null,
        personality: 'friendly',
        notes: 'first line\n  second line',
        lastInternalDewormerName: null,
        lastInternalDewormingDate: '2025-01-01',
        lastExternalDewormerName: 'topical',
        lastExternalDewormingDate: null,
        lastTripleFelineDate: '2025-02-03',
        lastRabiesDate: null,
        ownerId: 'owner-1',
        vetId: 'vet-1',
      },
      null,
      [],
    );
    expect(router.navigate).toHaveBeenCalledWith(['/cats']);
    expect(component.submitting()).toBe(false);
  });

  it('keeps overlong profile text and corrects only the field that now fits', async () => {
    createComponent();
    fixture.detectChanges();
    catApiService.createCat.mockReturnValue(of(createdCat));
    component.name.set('Milo');
    component.birthDate.set('2020-01-02');
    component.sex.set('MALE');
    component.ownerId.set('owner-1');
    component.color.set('c'.repeat(102));
    component.foodDetail.set('d'.repeat(256));
    fixture.detectChanges();
    await fixture.whenStable();
    await submitRenderedForm();
    const root: HTMLElement = fixture.nativeElement;
    const color = root.querySelector<HTMLInputElement>('input[name="color"]')!;
    const detail = root.querySelector<HTMLInputElement>('input[name="foodDetail"]')!;
    for (const field of [color, detail]) expect(field.hasAttribute('maxlength')).toBe(false);
    const labels = component.text().cats.form;
    const maxLength = component.text().validation.maxLength;
    const colorMessage = maxLength(labels.color, 100);
    const detailMessage = maxLength(labels.foodDetail, 255);
    expect(color.value).toHaveLength(102);
    expect(detail.value).toHaveLength(256);
    expect(getMaterialErrorText()).toContain(colorMessage);
    expect(getMaterialErrorText()).toContain(detailMessage);
    setInputValue('color', 'c'.repeat(101));
    fixture.detectChanges();
    expect(getMaterialErrorText()).toContain(colorMessage);
    setInputValue('color', 'c'.repeat(100));
    fixture.detectChanges();
    expect(getMaterialErrorText()).not.toContain(colorMessage);
    expect(getMaterialErrorText()).toContain(detailMessage);
    await submitRenderedForm();
    expect(catApiService.createCat).not.toHaveBeenCalled();
    component.foodDetail.set('');
    fixture.detectChanges();
    await submitRenderedForm();
    expect(catApiService.createCat.mock.lastCall?.[0].color).toBe('c'.repeat(100));
  });

  it('shows a localized Material error and does not create for overlong notes', async () => {
    createComponent();
    fixture.detectChanges();
    component.name.set('Milo');
    component.birthDate.set('2020-01-02');
    component.sex.set('MALE');
    component.notes.set('x'.repeat(10001));
    component.submit();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(catApiService.createCat).not.toHaveBeenCalled();
    expect(getMaterialErrorText()).toContain(component.text().cats.create.errors.notesTooLong);
  });

  it('preserves stay return query params after cat creation', () => {
    queryParams = {
      returnTo: '/stays/new',
      ownerId: 'owner-1',
      vetId: 'vet-1',
    };
    createComponent();
    fixture.detectChanges();
    catApiService.createCat.mockReturnValue(of(createdCat));

    expect(component.ownerId()).toBe('owner-1');
    expect(component.vetId()).toBe('vet-1');
    expect(component.getCreateOwnerQueryParams()).toEqual({
      returnTo: '/cats/new',
      vetId: 'vet-1',
      catReturnTo: '/stays/new',
    });
    expect(component.getCreateVetQueryParams()).toEqual({
      returnTo: '/cats/new',
      ownerId: 'owner-1',
      catReturnTo: '/stays/new',
    });

    component.name.set('Milo');
    component.birthDate.set('2020-01-02');
    component.sex.set('MALE');

    component.submit();

    expect(router.navigate).toHaveBeenCalledWith(['/stays/new'], {
      queryParams: { ownerId: 'owner-1', catId: 'cat-1' },
    });
  });

  it('keeps return-query resolution field-local and ignores a late owner response after typing', () => {
    const ownerResolution = new Subject<OwnerLookup>();
    queryParams = { ownerId: 'owner-1', vetId: 'vet-1' };
    ownerApiService.getOwnerLookup.mockReturnValue(ownerResolution);
    createComponent();
    fixture.detectChanges();
    const [ownerSelector, vetSelector] = fixture.debugElement
      .queryAll(By.directive(RemoteEntitySelector))
      .map((element) => element.componentInstance) as [
      RemoteEntitySelector<OwnerLookup>,
      RemoteEntitySelector<VetLookup>,
    ];

    ownerSelector.inputChanged({ target: { value: 'Later choice' } } as unknown as Event);
    ownerResolution.next({ id: 'owner-1', fullName: 'Ada Lovelace', currentCats: [] });

    expect(component.ownerId()).toBe('');
    expect(ownerSelector.query()).toBe('Later choice');
    expect(vetSelector.selectedId()).toBe('vet-1');
  });

  it('preserves absent-marker legacy relations but isolates stale and empty flow overlays', () => {
    queryParams = { ownerId: 'owner-1', vetId: 'vet-1' };
    createComponent();
    fixture.detectChanges();
    expect(component.ownerId()).toBe('owner-1');
    expect(component.vetId()).toBe('vet-1');

    fixture.destroy();
    ownerApiService.getOwnerLookup.mockClear();
    vetApiService.getVetById.mockClear();
    queryParams = { creationFlowId: 'stale', ownerId: 'owner-1', vetId: 'vet-1' };
    createComponent();
    fixture.detectChanges();
    expect(component.ownerId()).toBe('');
    expect(component.vetId()).toBe('');
    expect(component.getCreateOwnerQueryParams()).toEqual({ returnTo: '/cats/new' });
    expect(component.getCreateVetQueryParams()).toEqual({ returnTo: '/cats/new' });
    expect(ownerApiService.getOwnerLookup).not.toHaveBeenCalled();
    expect(vetApiService.getVetById).not.toHaveBeenCalled();

    fixture.destroy();
    ownerApiService.getOwnerLookup.mockClear();
    vetApiService.getVetById.mockClear();
    queryParams = { creationFlowId: '', ownerId: 'owner-1', vetId: 'vet-1' };
    createComponent();
    fixture.detectChanges();
    expect(component.ownerId()).toBe('');
    expect(component.vetId()).toBe('');
    expect(component.getCreateOwnerQueryParams()).toEqual({ returnTo: '/cats/new' });
    expect(component.getCreateVetQueryParams()).toEqual({ returnTo: '/cats/new' });
    expect(ownerApiService.getOwnerLookup).not.toHaveBeenCalled();
    expect(vetApiService.getVetById).not.toHaveBeenCalled();
  });

  it('accepts a pending Owner but not a Vet on a matching initial Stay to Cat entry', () => {
    const ownerResolution = new Subject<OwnerLookup>();
    const flowId = TestBed.inject(CreationFlowService).start('stay');
    ownerApiService.getOwnerLookup.mockReturnValue(ownerResolution);
    queryParams = {
      creationFlowId: flowId,
      ownerId: 'owner-1',
      vetId: 'vet-1',
    };

    createComponent();
    fixture.detectChanges();

    expect(component.ownerId()).toBe('');
    expect(component.vetId()).toBe('');
    expect(component.getCreateVetQueryParams()).toEqual({
      returnTo: '/cats/new',
      ownerId: 'owner-1',
    });
    expect(vetApiService.getVetById).not.toHaveBeenCalled();

    ownerResolution.next({ id: 'owner-1', fullName: 'Ada Lovelace', currentCats: [] });
    fixture.detectChanges();

    expect(component.ownerId()).toBe('owner-1');
  });

  it('accepts both relation parameters from a matching active Cat flow', () => {
    const flowId = TestBed.inject(CreationFlowService).start('cat');
    queryParams = {
      creationFlowId: flowId,
      ownerId: 'owner-1',
      vetId: 'vet-1',
    };

    createComponent();
    fixture.detectChanges();

    expect(component.ownerId()).toBe('owner-1');
    expect(component.vetId()).toBe('vet-1');
  });

  it('blocks unresolved owner and whitespace-only vet input without changing form state', () => {
    createComponent();
    fixture.detectChanges();
    const [ownerSelector, vetSelector] = fixture.debugElement
      .queryAll(By.directive(RemoteEntitySelector))
      .map((element) => element.componentInstance) as [
      RemoteEntitySelector<OwnerLookup>,
      RemoteEntitySelector<VetLookup>,
    ];
    component.name.set('Milo');
    component.birthDate.set('2020-01-02');
    component.sex.set('MALE');
    ownerSelector.inputChanged({ target: { value: 'Ada' } } as unknown as Event);
    vetSelector.inputChanged({ target: { value: '   ' } } as unknown as Event);

    component.submit();
    fixture.detectChanges();

    expect(catApiService.createCat).not.toHaveBeenCalled();
    expect(component.name()).toBe('Milo');
    expect(fixture.nativeElement.querySelectorAll('.validation')).toHaveLength(0);
  });

  it('creates without a photo after rejecting an invalid candidate and preserves fields', () => {
    createComponent();
    fixture.detectChanges();
    const photoInput = fixture.debugElement.query(By.directive(CatPhotoInput))
      .componentInstance as CatPhotoInput;
    catApiService.createCat.mockReturnValue(of(createdCat));
    component.name.set('Still Milo');
    component.birthDate.set('2020-01-02');
    component.sex.set('MALE');
    component.ownerId.set('owner-1');
    photoInput.select(fileChange(new File(['bad'], 'cat.gif', { type: 'image/gif' })));

    expect(component.name()).toBe('Still Milo');
    expect(photoInput.mutation()).toEqual({ photo: null, removePhoto: false });
    expect(photoInput.selectionError()).toBe(
      component.text().cats.photo.errors.localUnsupportedFormat,
    );
    expect(photoInput.valid()).toBe(true);

    component.submit();

    expect(catApiService.createCat).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Still Milo' }),
      null,
      [],
    );
    expect(component.name()).toBe('Still Milo');
  });

  it('maps every backend photo code, retains provisional state, and never retries', () => {
    createComponent();
    fixture.detectChanges();
    const photoInput = fixture.debugElement.query(By.directive(CatPhotoInput))
      .componentInstance as CatPhotoInput;
    const photo = new File(['photo'], 'cat.jpg', { type: 'image/jpeg' });
    photoInput.select(fileChange(photo));
    component.name.set('Milo');
    component.birthDate.set('2020-01-02');
    component.sex.set('MALE');
    component.ownerId.set('owner-1');
    const cases = [
      ['CAT_PHOTO_FILE_TOO_LARGE', component.text().cats.photo.errors.fileTooLarge],
      ['CAT_PHOTO_UNSUPPORTED_FORMAT', component.text().cats.photo.errors.unsupportedFormat],
      ['CAT_PHOTO_DIMENSIONS_TOO_LARGE', component.text().cats.photo.errors.dimensionsTooLarge],
      ['CAT_PHOTO_UNDECODABLE', component.text().cats.photo.errors.undecodable],
      ['CAT_PHOTO_INTENT_CONFLICT', component.text().cats.photo.errors.intentConflict],
    ] as const;

    for (const [code, message] of cases) {
      const callsBefore = catApiService.createCat.mock.calls.length;
      catApiService.createCat.mockReturnValue(
        throwError(() => new HttpErrorResponse({ error: { code }, status: 400 })),
      );
      component.submit();
      expect(component.error()).toBe(message);
      expect(catApiService.createCat).toHaveBeenCalledTimes(callsBefore + 1);
      expect(component.name()).toBe('Milo');
      expect(photoInput.mutation().photo).toBe(photo);
      expect(photoInput.previewUrl()).not.toBeNull();
    }
  });

  it('restores a returned Owner but does not return it when the nested Cat is cancelled', () => {
    const photo = new File(['photo'], 'cat.jpg', { type: 'image/jpeg' });
    const draft = completeDraft(photo);
    ownerApiService.getOwnerLookup.mockImplementation((id: string) =>
      of({ id, fullName: id === 'owner-2' ? 'Grace Hopper' : 'Ada Lovelace', currentCats: [] }),
    );
    const preview = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fresh-restoration');

    const flowId = arriveWithDraft('/owners/new', { ownerId: 'owner-2' }, draft);

    expect({
      name: component.name(),
      birthDate: component.birthDate(),
      sex: component.sex(),
      breed: component.breed(),
      coat: component.coat(),
      color: component.color(),
      foodBrand: component.foodBrand(),
      litterBrand: component.litterBrand(),
      personality: component.personality(),
      notes: component.notes(),
      lastInternalDewormerName: component.lastInternalDewormerName(),
      lastInternalDewormingDate: component.lastInternalDewormingDate(),
      lastExternalDewormerName: component.lastExternalDewormerName(),
      lastExternalDewormingDate: component.lastExternalDewormingDate(),
      lastTripleFelineDate: component.lastTripleFelineDate(),
      lastRabiesDate: component.lastRabiesDate(),
    }).toEqual({
      name: draft.name,
      birthDate: draft.birthDate,
      sex: draft.sex,
      breed: draft.breed,
      coat: draft.coat,
      color: draft.color,
      foodBrand: draft.foodBrand,
      litterBrand: draft.litterBrand,
      personality: draft.personality,
      notes: draft.notes,
      lastInternalDewormerName: draft.lastInternalDewormerName,
      lastInternalDewormingDate: draft.lastInternalDewormingDate,
      lastExternalDewormerName: draft.lastExternalDewormerName,
      lastExternalDewormingDate: draft.lastExternalDewormingDate,
      lastTripleFelineDate: draft.lastTripleFelineDate,
      lastRabiesDate: draft.lastRabiesDate,
    });
    expect(component.ownerId()).toBe('owner-2');
    expect(component.vetId()).toBe('vet-1');
    const photoInput = fixture.debugElement.query(By.directive(CatPhotoInput))
      .componentInstance as CatPhotoInput;
    expect(photoInput.mutation().photo).toBe(photo);
    expect(photoInput.previewUrl()).toBe('blob:fresh-restoration');
    expect(preview).toHaveBeenCalledWith(photo);
    expect(queryParams).toEqual({
      creationFlowId: flowId,
      returnTo: '/stays/new',
      ownerId: 'owner-2',
    });
    expect(TestBed.inject(CreationFlowService).has(flowId)).toBe(true);
    router.navigate.mockClear();
    component.cancel();
    expect(router.navigate).toHaveBeenLastCalledWith(['/stays/new'], {
      queryParams: { creationFlowId: flowId },
    });
    preview.mockRestore();
  });

  it('restores a year-only draft with its distinct care instructions and catalog selections', () => {
    arriveWithDraft(
      '/vets/new',
      {},
      {
        ...completeDraft(null),
        birthDate: '2020-01-01',
        birthYear: '2021',
        yearOnly: true,
        careInstructions: 'Feed separately',
        catalogSelection: { breed: 'breed-existing' },
      },
    );

    expect(component.yearOnly()).toBe(true);
    expect(component.birthYear()).toBe('2021');
    expect(component.birthDate()).toBe('2020-01-01');
    expect(component.careInstructions()).toBe('Feed separately');
    expect(component.catalogSelection()).toEqual({ breed: 'breed-existing' });

    component.createRelated('owner', new Event('click'));
    returnFromCancelledRelated('owner', latestCreatedFlowId());
    expect(component.yearOnly()).toBe(true);
    expect(component.birthYear()).toBe('2021');
    expect(component.birthDate()).toBe('2020-01-01');
    expect(component.careInstructions()).toBe('Feed separately');
    expect(component.catalogSelection()).toEqual({ breed: 'breed-existing' });
  });

  it('overlays only a returned Vet and restores both saved relations after child cancel', () => {
    const draft = completeDraft(null);
    vetApiService.getVetById.mockImplementation((id: string) =>
      of({ ...vets[0], id, name: id === 'vet-2' ? 'Dr. New' : 'Dr. Vet' }),
    );

    arriveWithDraft('/vets/new', { vetId: 'vet-2' }, draft);
    expect(component.ownerId()).toBe('owner-1');
    expect(component.vetId()).toBe('vet-2');

    fixture.destroy();
    arriveWithDraft('/owners/new', {}, draft);
    expect(component.ownerId()).toBe('owner-1');
    expect(component.vetId()).toBe('vet-1');

    fixture.destroy();
    arriveWithDraft('/vets/new', {}, draft);
    expect(component.ownerId()).toBe('owner-1');
    expect(component.vetId()).toBe('vet-1');
  });

  it('keeps scalar and photo state when a returned relation cannot be resolved', () => {
    const photo = new File(['photo'], 'cat.jpg', { type: 'image/jpeg' });
    ownerApiService.getOwnerLookup.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 404 })),
    );

    arriveWithDraft('/owners/new', { ownerId: 'missing-owner' }, completeDraft(photo));

    expect(component.ownerId()).toBe('');
    expect(component.vetId()).toBe('vet-1');
    expect(component.getCreateVetQueryParams()).toEqual({
      returnTo: '/cats/new',
      catReturnTo: '/stays/new',
    });
    expect(component.name()).toBe('Milo draft');
    expect(component.notes()).toBe('  raw draft notes\nsecond line  ');
    expect(
      fixture.debugElement.query(By.directive(CatPhotoInput)).componentInstance.mutation().photo,
    ).toBe(photo);
  });

  it('captures a committed Owner while known-ID resolution is pending and restores it after cancel', () => {
    const ownerResolution = new Subject<OwnerLookup>();
    queryParams = { ownerId: 'owner-1', vetId: 'vet-1' };
    ownerApiService.getOwnerLookup.mockReturnValue(ownerResolution);
    createComponent();
    fixture.detectChanges();
    component.name.set('Pending Owner draft');

    expect(component.ownerId()).toBe('');
    expect(component.vetId()).toBe('vet-1');

    component.createRelated('owner', cancelableClick());
    const flowId = latestCreatedFlowId();
    expect(router.navigate).toHaveBeenLastCalledWith(['/owners/new'], {
      queryParams: {
        returnTo: '/cats/new',
        vetId: 'vet-1',
        creationFlowId: flowId,
      },
    });

    returnFromCancelledRelated('owner', flowId);

    expect(component.name()).toBe('Pending Owner draft');
    expect(component.ownerId()).toBe('');
    expect(component.vetId()).toBe('vet-1');

    ownerResolution.next({ id: 'owner-1', fullName: 'Ada Lovelace', currentCats: [] });
    fixture.detectChanges();

    expect(component.ownerId()).toBe('owner-1');
    expect(component.vetId()).toBe('vet-1');
  });

  it('captures a committed Vet while known-ID resolution is pending and restores it after cancel', () => {
    const vetResolution = new Subject<VetLookup>();
    vetApiService.getVetById.mockReturnValue(vetResolution);
    const flowId = arriveWithDraft('/owners/new', {}, completeDraft(null));

    expect(component.ownerId()).toBe('owner-1');
    expect(component.vetId()).toBe('');

    component.createRelated('vet', cancelableClick());
    expect(latestCreatedFlowId()).toBe(flowId);
    expect(router.navigate).toHaveBeenLastCalledWith(['/vets/new'], {
      queryParams: {
        returnTo: '/cats/new',
        ownerId: 'owner-1',
        catReturnTo: '/stays/new',
        creationFlowId: flowId,
      },
    });

    returnFromCancelledRelated('vet', flowId, { returnTo: '/stays/new' });

    expect(component.notes()).toBe('  raw draft notes\nsecond line  ');
    expect(component.ownerId()).toBe('owner-1');
    expect(component.vetId()).toBe('');

    vetResolution.next(vets[0]);
    fixture.detectChanges();

    expect(component.ownerId()).toBe('owner-1');
    expect(component.vetId()).toBe('vet-1');
  });

  it('keeps each unfinished cat date and returns to the vet action after canceling vet creation', async () => {
    createComponent();
    await fixture.whenStable();
    function dayInput(name: string): HTMLInputElement {
      const root = fixture.nativeElement.querySelector(`input[name="${name}"]`).parentElement;
      return root.querySelector('[data-part="day"]');
    }
    const dates = {
      birthDate: '11',
      lastInternalDewormingDate: '12',
      lastExternalDewormingDate: '13',
      lastTripleFelineDate: '14',
      lastRabiesDate: '23',
    } as const;
    for (const [name, value] of Object.entries(dates)) {
      const day = dayInput(name);
      day.value = value;
      day.dispatchEvent(new Event('input'));
    }
    component.createRelated('vet', cancelableClick());
    returnFromCancelledRelated('vet', latestCreatedFlowId());
    await fixture.whenStable();
    fixture.detectChanges();

    for (const name of Object.keys(dates) as (keyof typeof dates)[]) {
      expect(component[name]()).toBe('');
      expect(dayInput(name).value).toBe(dates[name]);
      expect(
        dayInput(name).closest('app-temporal-picker')?.querySelector('input')?.validity.valid,
      ).toBe(false);
    }
    expect(document.activeElement).toBe(
      fixture.nativeElement.querySelector('.related-action[href="/vets/new"]'),
    );
  });

  it('clears a pending committed Owner after explicit selector clearing', () => {
    const ownerResolution = new Subject<OwnerLookup>();
    queryParams = { ownerId: 'owner-1', vetId: 'vet-1' };
    ownerApiService.getOwnerLookup.mockReturnValue(ownerResolution);
    createComponent();
    fixture.detectChanges();
    const ownerSelector = fixture.debugElement.queryAll(By.directive(RemoteEntitySelector))[0]
      .componentInstance as RemoteEntitySelector<OwnerLookup>;

    ownerSelector.clear();
    component.createRelated('vet', cancelableClick());
    returnFromCancelledRelated('vet', latestCreatedFlowId());

    expect(component.ownerId()).toBe('');
    expect(component.vetId()).toBe('vet-1');
    expect(ownerApiService.getOwnerLookup).toHaveBeenCalledTimes(1);
  });

  it('replaces a pending committed Vet after explicit selector selection', () => {
    const vetResolution = new Subject<VetLookup>();
    queryParams = { ownerId: 'owner-1', vetId: 'vet-1' };
    vetApiService.getVetById.mockReturnValue(vetResolution);
    createComponent();
    fixture.detectChanges();
    const vetSelector = fixture.debugElement.queryAll(By.directive(RemoteEntitySelector))[1]
      .componentInstance as RemoteEntitySelector<VetLookup>;

    vetSelector.select({ ...vets[0], id: 'vet-2', name: 'Dr. New' });
    vetApiService.getVetById.mockImplementation((id: string) =>
      of({ ...vets[0], id, name: 'Dr. New' }),
    );
    component.createRelated('owner', cancelableClick());
    returnFromCancelledRelated('owner', latestCreatedFlowId());

    expect(component.ownerId()).toBe('owner-1');
    expect(component.vetId()).toBe('vet-2');
  });

  function arriveWithDraft(
    via: '/owners/new' | '/vets/new',
    returned: Record<string, string>,
    draft: CatCreationDraft,
  ): string {
    const creationFlow = TestBed.inject(CreationFlowService);
    const flowId = creationFlow.start('stay');
    creationFlow.captureCat(flowId, draft);
    creationFlow.expectHop(flowId, '/cats/new', via);
    routerEvents.next(new NavigationStart(1, `${via}?creationFlowId=${flowId}`, 'imperative'));
    creationFlow.expectHop(flowId, via, '/cats/new');
    queryParams = { creationFlowId: flowId, returnTo: '/stays/new', ...returned };
    const search = new URLSearchParams(queryParams).toString();
    routerEvents.next(new NavigationStart(2, `/cats/new?${search}`, 'imperative'));
    createComponent();
    fixture.detectChanges();
    return flowId;
  }

  function latestCreatedFlowId(): string {
    const queryParams = router.navigate.mock.calls.at(-1)?.[1]?.queryParams as
      | Record<string, string>
      | undefined;
    const flowId = queryParams?.['creationFlowId'];
    if (!flowId) throw new Error('Expected related navigation to create a flow.');
    return flowId;
  }

  function returnFromCancelledRelated(
    kind: 'owner' | 'vet',
    flowId: string,
    returned: Record<string, string> = {},
  ): void {
    const creationFlow = TestBed.inject(CreationFlowService);
    const childPath = kind === 'owner' ? '/owners/new' : '/vets/new';
    routerEvents.next(
      new NavigationStart(101, `${childPath}?creationFlowId=${flowId}`, 'imperative'),
    );
    if (!creationFlow.has(flowId)) throw new Error('Expected an active creation flow.');
    creationFlow.expectHop(flowId, childPath, '/cats/new');
    queryParams = { creationFlowId: flowId, ...returned };
    routerEvents.next(
      new NavigationStart(
        102,
        `/cats/new?${new URLSearchParams(queryParams).toString()}`,
        'imperative',
      ),
    );
    fixture.destroy();
    createComponent();
    fixture.detectChanges();
  }

  it('cancels back to the originating stay with owner context and clears photo state', () => {
    queryParams = { returnTo: '/stays/new', ownerId: 'owner-1' };
    createComponent();
    fixture.detectChanges();
    const photoInput = fixture.debugElement.query(By.directive(CatPhotoInput))
      .componentInstance as CatPhotoInput;
    photoInput.select(fileChange(new File(['photo'], 'cat.jpg', { type: 'image/jpeg' })));

    component.cancel();

    expect(catApiService.createCat).not.toHaveBeenCalled();
    expect(photoInput.mutation().photo).toBeNull();
    expect(router.navigate).toHaveBeenCalledWith(['/stays/new'], {
      queryParams: { ownerId: 'owner-1' },
    });

    router.navigate.mockClear();
    queryParams = {};
    createComponent();
    component.cancel();
    expect(router.navigate).toHaveBeenCalledWith(['/cats']);
  });

  it('clears a root Cat flow on successful legacy return to Stay without propagating its ID', () => {
    const creationFlow = TestBed.inject(CreationFlowService);
    const flowId = creationFlow.start('cat');
    creationFlow.captureCat(
      flowId,
      completeDraft(new File(['photo'], 'cat.jpg', { type: 'image/jpeg' })),
    );
    queryParams = {
      creationFlowId: flowId,
      returnTo: '/stays/new',
      ownerId: 'owner-1',
    };
    createComponent();
    fixture.detectChanges();
    catApiService.createCat.mockReturnValue(of(createdCat));
    component.name.set('Milo');
    component.birthDate.set('2020-01-02');
    component.sex.set('MALE');
    component.ownerId.set('owner-1');

    component.submit();

    expect(creationFlow.has(flowId)).toBe(false);
    expect(router.navigate).toHaveBeenLastCalledWith(['/stays/new'], {
      queryParams: { ownerId: 'owner-1', catId: 'cat-1' },
    });
  });

  it('clears a root Cat flow on explicit legacy cancel to Stay without propagating its ID', () => {
    const creationFlow = TestBed.inject(CreationFlowService);
    const flowId = creationFlow.start('cat');
    creationFlow.captureCat(
      flowId,
      completeDraft(new File(['photo'], 'cat.jpg', { type: 'image/jpeg' })),
    );
    queryParams = {
      creationFlowId: flowId,
      returnTo: '/stays/new',
      ownerId: 'owner-1',
    };
    createComponent();
    fixture.detectChanges();

    component.cancel();

    expect(creationFlow.has(flowId)).toBe(false);
    expect(router.navigate).toHaveBeenLastCalledWith(['/stays/new'], {
      queryParams: { ownerId: 'owner-1' },
    });
  });

  it('preserves stale and empty flow markers on success and cancel returns to Stay', () => {
    queryParams = {
      creationFlowId: 'stale',
      returnTo: '/stays/new',
      ownerId: 'owner-1',
    };
    createComponent();
    fixture.detectChanges();
    catApiService.createCat.mockReturnValue(of(createdCat));
    component.name.set('Milo');
    component.birthDate.set('2020-01-02');
    component.sex.set('MALE');
    component.ownerId.set('owner-1');

    component.submit();
    expect(router.navigate).toHaveBeenLastCalledWith(['/stays/new'], {
      queryParams: { ownerId: 'owner-1', catId: 'cat-1', creationFlowId: 'stale' },
    });

    fixture.destroy();
    router.navigate.mockClear();
    queryParams = { creationFlowId: '', returnTo: '/stays/new', ownerId: 'owner-1' };
    createComponent();
    fixture.detectChanges();
    component.cancel();
    expect(router.navigate).toHaveBeenLastCalledWith(['/stays/new'], {
      queryParams: { creationFlowId: '' },
    });
  });

  it('shows backend validation errors through shared Material error state', () => {
    createComponent();
    catApiService.createCat.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            error: { name: 'already exists' },
            status: 400,
          }),
      ),
    );

    component.name.set('Milo');
    component.birthDate.set('2020-01-02');
    component.sex.set('MALE');
    component.ownerId.set('owner-1');

    component.submit();
    fixture.detectChanges();

    const message = component.text().validation.checkField(component.text().cats.form.name);
    expect(component.error()).toBe(message);
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain(message);
  });

  it('renders equivalent header and bottom actions with shared submission state', () => {
    createComponent();
    fixture.detectChanges();
    const submit = vi.spyOn(component, 'submit').mockImplementation(() => undefined);
    const groups = fixture.nativeElement.querySelectorAll(
      '.create-page-actions--header, .create-page-actions--bottom',
    ) as NodeListOf<HTMLElement>;
    expect(groups).toHaveLength(2);
    for (const group of groups) {
      expect(
        [...group.querySelectorAll('button')].map((button) => button.textContent?.trim()),
      ).toEqual([component.text().cats.create.cancel, component.text().cats.create.submit]);
      group.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    }
    expect(submit).toHaveBeenCalledTimes(2);
    const form = fixture.nativeElement.querySelector('form') as HTMLFormElement;
    expect(form.hasAttribute('inert')).toBe(false);
    component.submitting.set(true);
    fixture.detectChanges();
    expect(form.hasAttribute('inert')).toBe(true);
    for (const group of groups) {
      expect(group.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true);
    }
    component.cancel();
    expect(router.navigate).not.toHaveBeenCalled();
    component.submitting.set(false);
    fixture.detectChanges();
    expect(form.hasAttribute('inert')).toBe(false);
  });
});

function fileChange(file: File): Event {
  return { target: { files: [file], value: 'selected' } } as unknown as Event;
}

function cancelableClick(): Event {
  return { preventDefault: vi.fn() } as unknown as Event;
}

function completeDraft(photo: File | null) {
  return {
    name: 'Milo draft',
    birthDate: '2020-01-02',
    sex: 'MALE' as const,
    breed: 'mixed',
    coat: 'short',
    color: 'orange',
    foodBrand: 'food',
    litterBrand: 'litter',
    personality: 'friendly',
    notes: '  raw draft notes\nsecond line  ',
    lastInternalDewormerName: 'internal',
    lastInternalDewormingDate: '2025-01-01',
    lastExternalDewormerName: 'external',
    lastExternalDewormingDate: '2025-02-01',
    lastTripleFelineDate: '2025-03-01',
    lastRabiesDate: '2025-04-01',
    ownerId: 'owner-1',
    vetId: 'vet-1',
    photo,
  };
}
