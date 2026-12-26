import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MatButtonHarness } from '@angular/material/button/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';

import { API_BASE_URL } from '../../core/config/api.config';
import { I18nService } from '../../core/i18n/i18n.service';
import { CatProfileOptionsService } from '../../shared/cat-profile-options/cat-profile-options.service';
import { CatalogManagement } from './catalog-management';

describe('CatalogManagement', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations()],
    });
    TestBed.inject(I18nService).language.set('es');
  });

  it('refreshes both suggestion lists after a second change while earlier reads are pending', () => {
    const fixture = TestBed.createComponent(CatalogManagement);
    const http = TestBed.inject(HttpTestingController);
    const options = TestBed.inject(CatProfileOptionsService);
    const endpoint = `${API_BASE_URL}/cat-profile-options`;
    const visible = {
      id: 'breed',
      field: 'breed',
      name: 'Test breed',
      brandId: null,
      active: true,
    };
    http.expectOne(`${endpoint}/manage`).flush([]);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const form = root.querySelector<HTMLFormElement>('.entry-form')!;
    const input = form.querySelector('input')!;
    input.value = visible.name;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    http.expectOne(endpoint).flush({ id: visible.id, name: visible.name });
    http.expectOne(`${endpoint}/manage`).flush([visible]);
    const oldCatalog = http.expectOne(endpoint);
    const oldVarieties = http.expectOne(`${API_BASE_URL}/food-brands/varieties`);
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('[aria-label="Ocultar Test breed"]')!.click();
    const hide = http.expectOne(`${endpoint}/manage/breed/breed`);
    expect(hide.request.body).toEqual({ active: false });
    hide.flush(null);
    http.expectOne(`${endpoint}/manage`).flush([{ ...visible, active: false }]);

    expect(oldCatalog.cancelled).toBe(true);
    expect(oldVarieties.cancelled).toBe(true);
    const currentBreed = { id: 'other', name: 'Current breed' };
    const currentVariety = { id: 'variety', name: 'Current variety', brandId: 'brand' };
    http.expectOne(endpoint).flush({ breed: [currentBreed] });
    http.expectOne(`${API_BASE_URL}/food-brands/varieties`).flush([currentVariety]);
    expect(options.catalog()?.breed).toEqual([currentBreed]);
    expect(options.varieties()).toEqual([currentVariety]);
    http.verify();
  });

  it('expands only the requested brand and keeps hidden entries restorable', () => {
    const fixture = TestBed.createComponent(CatalogManagement);
    const http = TestBed.inject(HttpTestingController);
    const endpoint = `${API_BASE_URL}/cat-profile-options/manage`;
    const entries = [
      { id: 'first', field: 'foodBrand', name: 'First brand', active: true },
      { id: 'second', field: 'foodBrand', name: 'Second brand', active: false },
      { id: 'kitten', field: 'foodDetail', name: 'Kitten', brandId: 'first', active: false },
      { id: 'adult', field: 'foodDetail', name: 'Adult', brandId: 'second', active: true },
    ];
    http.expectOne(endpoint).flush(entries);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const category = element.querySelector('select')!;
    expect([...category.options].map(({ value }) => value)).not.toContain('foodDetail');
    category.value = 'foodBrand';
    category.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    function expand(name: string): void {
      const label = `Variedades del alimento: ${name}`;
      const button = element.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`);
      expect(button, label).not.toBeNull();
      button!.click();
      fixture.detectChanges();
    }
    expect(element.textContent).not.toContain('Adult');
    expand('Second brand');
    expect(element.querySelector('.varieties')?.textContent).toContain('Adult');
    expect(element.querySelector('.varieties')?.textContent).not.toContain('Kitten');
    expect(element.querySelector('.varieties input')).toBeNull();

    expand('First brand');
    expect(element.querySelector('.varieties')?.textContent).toContain('Kitten');
    expect(element.querySelector('.varieties')?.textContent).not.toContain('Adult');
    const restoreButton = element.querySelector<HTMLButtonElement>(
      '[aria-label="Restaurar Kitten"]',
    );
    expect(restoreButton, 'Restaurar Kitten').not.toBeNull();
    restoreButton!.click();
    const restore = http.expectOne(`${endpoint}/foodDetail/kitten`);
    expect(restore.request.method).toBe('PATCH');
    expect(restore.request.body).toEqual({ active: true });
    restore.flush({ ...entries[2], active: true });

    http
      .expectOne(endpoint)
      .flush(
        entries.map((option) => (option.id === 'kitten' ? { ...option, active: true } : option)),
      );
    http.expectOne(`${API_BASE_URL}/cat-profile-options`).flush({});
    http.expectOne(`${API_BASE_URL}/food-brands/varieties`).flush([]);
    fixture.detectChanges();
    expect(element.querySelector('[aria-label="Ocultar Kitten"]')).not.toBeNull();

    const varietyForm = element.querySelector<HTMLFormElement>('.varieties form')!;
    const input = varietyForm.querySelector('input')!;
    input.value = 'Adult';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    varietyForm.dispatchEvent(new Event('submit', { cancelable: true }));
    const publication = http.expectOne(API_BASE_URL + '/cat-profile-options');
    expect(publication.request.method).toBe('POST');
    expect(publication.request.body).toEqual({
      field: 'foodDetail',
      name: 'Adult',
      brandId: 'first',
    });
    publication.flush({ id: 'first-adult', name: 'Adult' });
    http
      .expectOne(endpoint)
      .flush([
        ...entries,
        { id: 'first-adult', field: 'foodDetail', name: 'Adult', brandId: 'first', active: true },
      ]);
    http.expectOne(API_BASE_URL + '/cat-profile-options').flush({});
    http.expectOne(API_BASE_URL + '/food-brands/varieties').flush([]);
    fixture.detectChanges();
    expect(element.querySelector('.varieties')?.textContent).toContain('Adult');
    http.verify();
  });

  it.each([true, false])(
    'keeps duplicate feedback tied to the edited name (local match: %s)',
    (local) => {
      const fixture = TestBed.createComponent(CatalogManagement);
      const http = TestBed.inject(HttpTestingController);
      const endpoint = API_BASE_URL + '/cat-profile-options';
      const copy = TestBed.inject(I18nService).text().catalogs;
      http.expectOne(endpoint + '/manage').flush([
        { id: 'existing', field: 'breed', name: 'Siamese', brandId: null, active: true },
        { id: 'other', field: 'breed', name: 'Siberian', brandId: null, active: true },
      ]);
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;
      const add = root.querySelector<HTMLFormElement>('.entry-form')!;
      const renameEndpoint = endpoint + '/manage/breed/existing';
      const rename = () => {
        root.querySelector<HTMLButtonElement>('[aria-label="Renombrar Siamese"]')!.click();
        fixture.detectChanges();
        return root.querySelector<HTMLFormElement>('.options .entry-form')!;
      };
      const edit = (input: HTMLInputElement, value: string) => {
        input.value = value;
        input.dispatchEvent(new Event('input'));
        fixture.detectChanges();
      };
      const form = local ? add : rename();
      const name = form.querySelector('input')!;
      const submittedName = local ? 'Siamese' : 'Siberian';
      edit(name, submittedName);
      form.dispatchEvent(new Event('submit', { cancelable: true }));
      if (local) {
        http.expectNone(endpoint);
      } else {
        http.expectOne(renameEndpoint).flush(null, { status: 409, statusText: 'Conflict' });
      }
      fixture.detectChanges();
      const feedback = () =>
        Array.from(root.querySelectorAll('mat-error, p.error[role="alert"]'), (alert) =>
          alert.textContent?.trim(),
        );
      expect(feedback()).toContain(copy.duplicate);

      const unrelatedForm = local ? rename() : add;
      edit(unrelatedForm.querySelector('input')!, 'Other breed');
      expect(feedback()).toContain(copy.duplicate);
      unrelatedForm.dispatchEvent(new Event('submit', { cancelable: true }));
      http
        .expectOne(local ? renameEndpoint : endpoint)
        .flush(null, { status: 500, statusText: 'Server error' });
      fixture.detectChanges();
      expect(feedback()).toHaveLength(2);
      expect(feedback()).toEqual(expect.arrayContaining([copy.saveError, copy.duplicate]));
      edit(name, submittedName.toUpperCase());
      expect(feedback()).toHaveLength(2);
      expect(feedback()).toEqual(expect.arrayContaining([copy.saveError, copy.duplicate]));
      edit(name, 'Persian');
      expect(feedback()).toEqual([copy.saveError]);
      form.dispatchEvent(new Event('submit', { cancelable: true }));
      const retry = http.expectOne(local ? endpoint : renameEndpoint);
      expect(retry.request.body.name).toBe('Persian');
      retry.flush(null, { status: 500, statusText: 'Server error' });
      fixture.detectChanges();
      edit(name, 'Birman');
      expect(feedback()).toEqual([copy.saveError]);
      http.verify();
    },
  );

  it.each(['hidden', 'replaced', 'active', 'active after retry'])(
    'checks the original brand after a rejected variety when the brand is %s',
    async (state) => {
      const fixture = TestBed.createComponent(CatalogManagement);
      const http = TestBed.inject(HttpTestingController);
      const post = API_BASE_URL + '/cat-profile-options';
      const manage = post + '/manage';
      const brand = { id: 'brand', name: 'Sample', field: 'foodBrand', active: true };
      http.expectOne(manage).flush([brand]);
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;
      const category = root.querySelector('select')!;
      category.value = 'foodBrand';
      category.dispatchEvent(new Event('change'));
      fixture.detectChanges();
      root.querySelector<HTMLButtonElement>('[data-practice="catalog-varieties-brand"]')!.click();
      fixture.detectChanges();
      const entry = () => root.querySelector<HTMLInputElement>('.varieties .entry-form input');
      await fixture.whenStable();
      const input = entry()!;
      input.value = 'Salmon';
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      input.form!.dispatchEvent(new Event('submit', { cancelable: true }));
      http.expectOne(post).flush({}, { status: 400, statusText: 'Bad Request' });
      if (state === 'active after retry') {
        http.expectOne(manage).flush({}, { status: 503, statusText: 'Unavailable' });
        fixture.detectChanges();
        await fixture.whenStable();
        root.querySelector<HTMLButtonElement>('.catalog-load-retry')!.click();
      }
      http
        .expectOne(manage)
        .flush([
          { ...brand, id: state === 'replaced' ? 'other' : brand.id, active: state !== 'hidden' },
        ]);
      fixture.detectChanges();
      await fixture.whenStable();
      const notice = root.querySelector('[role="alert"]');
      if (state === 'active' || state === 'active after retry') {
        expect(notice?.textContent).toContain(
          TestBed.inject(I18nService).text().catalogs.saveError,
        );
        expect(notice?.closest('[data-catalog-option]')?.getAttribute('data-catalog-option')).toBe(
          brand.id,
        );
        expect(entry()?.value).toBe('Salmon');
      } else {
        expect(notice?.textContent).toContain('Salmon');
        expect(notice?.textContent).toContain(brand.name);
        expect(entry()).toBeNull();
        if (state === 'replaced') {
          root
            .querySelector<HTMLButtonElement>('[data-practice="catalog-varieties-other"]')!
            .click();
          fixture.detectChanges();
          await fixture.whenStable();
          expect(entry()?.value).toBe('');
        } else {
          expect(root.textContent).not.toContain(
            TestBed.inject(I18nService).text().catalogs.hiddenBrandHelp,
          );
          root.querySelector<HTMLButtonElement>('[data-catalog-action="visibility"]')!.click();
          http
            .expectOne(manage + '/foodBrand/brand')
            .flush({}, { status: 404, statusText: 'Not Found' });
          http.expectOne(manage).flush([]);
          fixture.detectChanges();
          await fixture.whenStable();
          expect(root.querySelector('[role="alert"]')?.textContent).toContain('Salmon');
          expect(root.querySelector('[role="alert"]')?.textContent).toContain(brand.name);
          expect(entry()).toBeNull();
        }
      }
      http.verify();
    },
  );

  it('keeps duplicates for a brand and a variety until each name is corrected', () => {
    const fixture = TestBed.createComponent(CatalogManagement);
    const http = TestBed.inject(HttpTestingController);
    const endpoint = API_BASE_URL + '/cat-profile-options';
    const entries = [
      { id: 'brand', name: 'Sample brand', field: 'foodBrand', brandId: null, active: true },
      { id: 'first', name: 'Kitten', field: 'foodDetail', brandId: 'brand', active: true },
    ];
    http.expectOne(endpoint + '/manage').flush(entries);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const category = root.querySelector('select')!;
    category.value = 'foodBrand';
    category.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('[data-practice="catalog-varieties-brand"]')!.click();
    fixture.detectChanges();
    const brandForm = root.querySelector<HTMLFormElement>('.entry-form')!;
    const varietyForm = root.querySelector<HTMLFormElement>('.varieties .entry-form')!;
    const edit = (form: HTMLFormElement, value: string) => {
      const input = form.querySelector('input')!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const submit = (form: HTMLFormElement) => {
      form.dispatchEvent(new Event('submit', { cancelable: true }));
      fixture.detectChanges();
    };
    const copy = TestBed.inject(I18nService).text().catalogs;
    edit(brandForm, 'Sample brand');
    submit(brandForm);
    edit(varietyForm, 'Kitten');
    submit(varietyForm);
    expect(brandForm.querySelector('mat-error')?.textContent).toContain(copy.duplicate);
    expect(varietyForm.querySelector('mat-error')?.textContent).toContain(copy.duplicate);
    http.expectNone(endpoint);

    edit(varietyForm, 'x'.repeat(256));
    expect(brandForm.querySelector('mat-error')?.textContent).toContain(copy.duplicate);
    expect(varietyForm.querySelector('mat-error')?.textContent).toContain('255');
    edit(varietyForm, 'Adult');
    expect(varietyForm.querySelector('mat-error')).toBeNull();
    expect(brandForm.querySelector('mat-error')?.textContent).toContain(copy.duplicate);
    submit(varietyForm);
    http.expectOne(endpoint).flush({ id: 'adult', name: 'Adult' });
    http
      .expectOne(endpoint + '/manage')
      .flush([
        ...entries,
        { id: 'adult', name: 'Adult', field: 'foodDetail', brandId: 'brand', active: true },
      ]);
    http.expectOne(endpoint).flush({});
    http.expectOne(API_BASE_URL + '/food-brands/varieties').flush([]);
    fixture.detectChanges();
    expect(brandForm.querySelector('mat-error')?.textContent).toContain(copy.duplicate);
    http.verify();
  });

  it.each([
    { variety: false, rename: false, limit: 100 },
    { variety: false, rename: true, limit: 100 },
    { variety: true, rename: false, limit: 255 },
    { variety: true, rename: true, limit: 255 },
  ])(
    'keeps the complete input and applies the $limit limit for variety=$variety and rename=$rename',
    ({ variety, rename, limit }) => {
      const fixture = TestBed.createComponent(CatalogManagement);
      const http = TestBed.inject(HttpTestingController);
      const endpoint = API_BASE_URL + '/cat-profile-options';
      http.expectOne(endpoint + '/manage').flush([
        { id: 'breed', name: 'Siamese', field: 'breed', brandId: null, active: true },
        { id: 'brand', name: 'Sample brand', field: 'foodBrand', brandId: null, active: true },
        { id: 'first', name: 'Kitten', field: 'foodDetail', brandId: 'brand', active: true },
      ]);
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;
      if (variety) {
        const category = root.querySelector('select')!;
        category.value = 'foodBrand';
        category.dispatchEvent(new Event('change'));
        fixture.detectChanges();
        root.querySelector<HTMLButtonElement>('[data-practice="catalog-varieties-brand"]')!.click();
        fixture.detectChanges();
      }
      if (rename) {
        const label = variety ? 'Renombrar Kitten' : 'Renombrar Siamese';
        root.querySelector<HTMLButtonElement>('[aria-label="' + label + '"]')!.click();
        fixture.detectChanges();
      }
      const area = variety ? root.querySelector('.varieties')! : root;
      const form = area.querySelector<HTMLFormElement>(
        rename ? ':scope .options .entry-form' : '.entry-form',
      )!;
      const input = form.querySelector('input')!;
      const edit = (value: string) => {
        input.value = value;
        input.dispatchEvent(new Event('input'));
        fixture.detectChanges();
      };
      const submit = () => {
        form.dispatchEvent(new Event('submit', { cancelable: true }));
        fixture.detectChanges();
      };
      expect(input.hasAttribute('maxlength')).toBe(false);
      const atLimit = 'X'.repeat(limit);
      const overLimit = atLimit + 'END';
      edit(overLimit);
      expect(input.value).toBe(overLimit);
      expect(form.querySelector('mat-error')?.textContent).toContain(String(limit));
      submit();
      http.expectNone((request) => request.method === 'POST' || request.method === 'PATCH');
      expect(input.value).toBe(overLimit);

      edit(atLimit);
      expect(form.querySelector('mat-error')).toBeNull();
      submit();
      const url = rename
        ? endpoint + '/manage/' + (variety ? 'foodDetail/first' : 'breed/breed')
        : endpoint;
      const request = http.expectOne(url);
      expect(request.request.body.name).toBe(atLimit);

      edit('A different value');
      request.flush(null, { status: 409, statusText: 'Conflict' });
      fixture.detectChanges();
      expect(form.querySelector('mat-error')).toBeNull();
      edit(atLimit);
      expect(form.querySelector('mat-error')?.textContent).toContain(
        TestBed.inject(I18nService).text().catalogs.duplicate,
      );
      http.verify();
    },
  );

  it('keeps the expanded brand in place and offers to hide it beside the refused deletion', async () => {
    const fixture = TestBed.createComponent(CatalogManagement);
    const http = TestBed.inject(HttpTestingController);
    const endpoint = API_BASE_URL + '/cat-profile-options/manage';
    http
      .expectOne(endpoint)
      .flush([{ id: 'brand', field: 'foodBrand', name: 'My brand', brandId: null, active: true }]);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const category = root.querySelector('select')!;
    category.value = 'foodBrand';
    category.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    root.querySelector<HTMLButtonElement>('[data-practice="catalog-varieties-brand"]')!.click();
    fixture.detectChanges();
    const varieties = root.querySelector('#varieties-brand');
    expect(varieties).not.toBeNull();
    const remove = root.querySelector<HTMLButtonElement>('[aria-label="Eliminar My brand"]');
    expect(remove, 'Eliminar My brand').not.toBeNull();
    remove!.click();
    await fixture.whenStable();
    const dialog = document.querySelector('mat-dialog-container')!;
    expect(dialog.textContent).toContain('sus variedades');
    expect(dialog.textContent).toContain('envíos pendientes');
    const actions =
      await TestbedHarnessEnvironment.documentRootLoader(fixture).getChildLoader(
        'mat-dialog-actions',
      );
    await (await actions.getHarness(MatButtonHarness.with({ text: 'Cancelar' }))).click();
    await fixture.whenStable();
    http.expectNone(endpoint + '/foodBrand/brand');

    remove!.click();
    await fixture.whenStable();
    const confirmActions =
      await TestbedHarnessEnvironment.documentRootLoader(fixture).getChildLoader(
        'mat-dialog-actions',
      );
    await (
      await confirmActions.getHarness(
        MatButtonHarness.with({ text: 'Eliminar de forma permanente' }),
      )
    ).click();
    await fixture.whenStable();
    const deletion = http.expectOne(endpoint + '/foodBrand/brand');
    expect(deletion.request.method).toBe('DELETE');
    deletion.flush({ code: 'CAT_CATALOG_OPTION_IN_USE' }, { status: 409, statusText: 'Conflict' });
    const refresher = http.expectOne(endpoint);
    fixture.detectChanges();
    expect(root.querySelector('#varieties-brand')).toBe(varieties);
    refresher.flush([
      { id: 'brand', field: 'foodBrand', name: 'My brand', brandId: null, active: true },
    ]);
    fixture.detectChanges();
    http.expectNone((request) => request.method === 'PATCH');
    const hide = root.querySelector<HTMLButtonElement>(
      '[data-catalog-option="brand"] .catalog-in-use button',
    )!;
    expect(hide.textContent).toContain('Ocultar');
    expect(root.querySelectorAll('[aria-label="Ocultar My brand"]')).toHaveLength(1);
    hide.click();
    const request = http.expectOne(endpoint + '/foodBrand/brand');
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({ active: false });
    request.flush(null);
    http.expectOne(API_BASE_URL + '/cat-profile-options').flush({});
    http.expectOne(API_BASE_URL + '/food-brands/varieties').flush([]);
    http
      .expectOne(endpoint)
      .flush([{ id: 'brand', field: 'foodBrand', name: 'My brand', brandId: null, active: false }]);
    fixture.detectChanges();
    expect(root.querySelector('[aria-label="Restaurar My brand"]')).not.toBeNull();
    http.verify();
  });
});
