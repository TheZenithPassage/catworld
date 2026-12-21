import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from './app.routes';
import { AuthSessionService } from './core/auth/auth-session.service';
import { RuntimeConfigService } from './core/config/runtime-config.service';
import { I18nService } from './core/i18n/i18n.service';

@Component({ template: '' })
class TestPage {}

function signIn(role: 'ADMIN' | 'STAFF') {
  const operator = { accountId: 'operator', username: 'operator', role };
  TestBed.inject(AuthSessionService).login(operator, { username: 'operator', password: 'secret' });
}

const siteEndpoint = '/api/admin/public-site';
const siteContent = {
  descriptor: 'Guardería felina',
  introduction: 'Bienvenidos a CatWorld',
  placeTitle: 'El lugar',
  placeDescription: 'Un espacio para gatos.',
  photos: [],
};

describe('public website editor', () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ['ADMIN', true, '/web-publica'],
    ['ADMIN', false, '/'],
    ['STAFF', true, '/'],
    [null, true, '/login?returnUrl=%2Fweb-publica'],
  ] as const)(
    'checks role %s and editing %s when opening the editor directly',
    async (role, enabled, url) => {
      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          provideRouter([
            { path: '', pathMatch: 'full', component: TestPage },
            { path: 'login', component: TestPage },
            ...routes.filter((route) => route.path === 'web-publica' || route.path === '**'),
          ]),
        ],
      });
      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(JSON.stringify({ publicSiteEditing: enabled })),
      );
      await TestBed.inject(RuntimeConfigService).load();
      if (role) signIn(role);

      await RouterTestingHarness.create('/web-publica');

      expect(TestBed.inject(Router).url).toBe(url);
      const http = TestBed.inject(HttpTestingController);
      if (url === '/web-publica') {
        http.expectOne({ method: 'GET', url: siteEndpoint }).flush(siteContent);
      }
      http.verify();
    },
  );

  it('keeps unsaved text during photo uploads and prevents overlapping writes', async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter(routes)],
    });
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ publicSiteEditing: true })),
    );
    await TestBed.inject(RuntimeConfigService).load();
    TestBed.inject(I18nService).language.set('es');
    signIn('ADMIN');
    const http = TestBed.inject(HttpTestingController);
    const harness = await RouterTestingHarness.create('/web-publica');
    const page = harness.routeNativeElement!;
    http.expectOne({ method: 'GET', url: siteEndpoint }).flush(siteContent);
    harness.detectChanges();
    await harness.fixture.whenStable();

    const introduction = page.querySelector<HTMLTextAreaElement>('[name="introduction"]')!;
    introduction.value = 'Tu gato tiene un lugar en CatWorld.';
    introduction.dispatchEvent(new Event('input'));
    const uploadInput = page.querySelector<HTMLInputElement>('input[type="file"]')!;
    const image = new File(['jpeg'], 'lugar.jpg', { type: 'image/jpeg' });
    Object.defineProperty(uploadInput, 'files', { value: [image] });
    uploadInput.dispatchEvent(new Event('change'));
    harness.detectChanges();
    http.expectNone({ method: 'POST', url: siteEndpoint + '/photos' });

    const buttonNamed = (label: string) =>
      Array.from(page.querySelectorAll('button')).find(
        (button) => button.textContent?.trim() === label,
      )!;
    buttonNamed('Guardar foto').click();
    const upload = http.expectOne({ method: 'POST', url: siteEndpoint + '/photos' });
    expect(upload.request.body.get('file')).toBe(image);
    page.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    http.expectNone({ method: 'PUT', url: siteEndpoint + '/text' });

    upload.flush(null, { status: 413, statusText: 'Payload Too Large' });
    harness.detectChanges();
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('32 MB');
    expect(page.textContent).toContain('lugar.jpg');
    buttonNamed('Guardar foto').click();
    http.expectOne({ method: 'POST', url: siteEndpoint + '/photos' }).flush({
      ...siteContent,
      photos: [{ id: 'uploaded', alt: 'El lugar' }],
    });
    harness.detectChanges();
    const preview = http.expectOne({ method: 'GET', url: siteEndpoint + '/photos/uploaded' });
    expect(preview.request.responseType).toBe('blob');
    preview.flush(new Blob([], { type: 'image/jpeg' }), { status: 200, statusText: 'OK' });
    harness.detectChanges();
    expect(introduction.value).toBe('Tu gato tiene un lugar en CatWorld.');

    expect(buttonNamed('Guardar textos').disabled).toBe(false);
    page.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    const save = http.expectOne({ method: 'PUT', url: siteEndpoint + '/text' });
    expect(save.request.body).toEqual({
      descriptor: 'Guardería felina',
      introduction: 'Tu gato tiene un lugar en CatWorld.',
      placeTitle: 'El lugar',
      placeDescription: 'Un espacio para gatos.',
    });
    save.flush({
      ...siteContent,
      ...save.request.body,
      photos: [{ id: 'uploaded', alt: 'El lugar' }],
    });
    harness.detectChanges();
    expect(buttonNamed('Guardar textos').disabled).toBe(true);
    http.verify();
  });

  it('replaces a photo in place and removes it only after confirmation', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter(routes),
        provideNoopAnimations(),
      ],
    });
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ publicSiteEditing: true })),
    );
    await TestBed.inject(RuntimeConfigService).load();
    signIn('ADMIN');
    const http = TestBed.inject(HttpTestingController);
    const harness = await RouterTestingHarness.create('/web-publica');
    const page = harness.routeNativeElement!;
    const garden = { id: 'garden', alt: 'Patio' };
    const room = { id: 'room', alt: 'Habitación' };
    const replacement = { id: 'new-garden', alt: 'Patio iluminado' };
    const photoEndpoint = siteEndpoint + '/photos/';
    http.expectOne({ method: 'GET', url: siteEndpoint }).flush({
      ...siteContent,
      photos: [garden, room],
    });
    harness.detectChanges();

    const flushPreview = (id: string) =>
      http
        .expectOne({ method: 'GET', url: photoEndpoint + id })
        .flush(new Blob([], { type: 'image/jpeg' }), { status: 200, statusText: 'OK' });
    flushPreview(garden.id);
    flushPreview(room.id);
    harness.detectChanges();
    const photoLabels = () =>
      Array.from(page.querySelectorAll<HTMLImageElement>('.photos img'), (image) => image.alt);
    expect(photoLabels()).toEqual(['Patio', 'Habitación']);

    const input = page.querySelector<HTMLInputElement>('.photo input[type="file"]')!;
    const file = new File(['jpeg'], 'patio.jpg', { type: 'image/jpeg' });
    Object.defineProperty(input, 'files', { value: [file] });
    input.dispatchEvent(new Event('change'));
    harness.detectChanges();
    await harness.fixture.whenStable();
    const alt = page.querySelector<HTMLInputElement>('[name="alt"]')!;
    expect(alt.value).toBe('Patio');
    alt.value = 'Patio iluminado';
    alt.dispatchEvent(new Event('input'));
    page.querySelector<HTMLButtonElement>('.photo-draft button')!.click();

    const saving = http.expectOne({ method: 'PUT', url: photoEndpoint + garden.id });
    expect(saving.request.body.get('file')).toBe(file);
    expect(saving.request.body.get('alt')).toBe('Patio iluminado');
    saving.flush({ ...siteContent, photos: [replacement, room] });
    harness.detectChanges();
    flushPreview(replacement.id);
    harness.detectChanges();
    expect(photoLabels()).toEqual(['Patio iluminado', 'Habitación']);

    const remove = page.querySelector<HTMLButtonElement>('.remove-photo')!;
    const request = { method: 'DELETE', url: photoEndpoint + replacement.id };
    remove.click();
    harness.detectChanges();
    http.expectNone(request);
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('Patio iluminado');
    document.querySelector<HTMLButtonElement>('mat-dialog-actions button')!.click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    http.expectNone(request);

    remove.click();
    harness.detectChanges();
    document.querySelector<HTMLButtonElement>('mat-dialog-actions button:last-child')!.click();
    await harness.fixture.whenStable();
    http.expectOne(request).flush({ ...siteContent, photos: [room] });
    harness.detectChanges();
    expect(photoLabels()).toEqual(['Habitación']);
    http.verify();
  });
});
