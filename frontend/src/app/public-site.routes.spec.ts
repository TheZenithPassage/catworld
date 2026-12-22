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
import { SiteGuide } from './features/public-site/public-site-guide';

@Component({ template: '' })
class TestPage {}

function signIn(role: 'ADMIN' | 'STAFF') {
  const operator = { accountId: 'operator', username: 'operator', role };
  TestBed.inject(AuthSessionService).login(operator, { username: 'operator', password: 'secret' });
}

const siteEndpoint = '/api/admin/public-site';
const guide: SiteGuide = {
  home: [
    { kind: 'gallery' },
    { kind: 'faq', items: [{ title: '¿Qué pasa cuando llega?', text: 'Puede explorar.' }] },
  ],
  packing: { title: 'Qué llevar', sections: [] },
  arrival: { title: 'Llegada y retiro', text: null, sections: [] },
};
const siteContent = {
  descriptor: 'Guardería felina',
  introduction: 'Bienvenidos a CatWorld',
  placeTitle: 'El lugar',
  placeDescription: 'Un espacio para gatos.',
  photos: [],
};

function buttonNamed(page: ParentNode, label: string) {
  return Array.from(page.querySelectorAll('button')).find(
    (button) => button.textContent?.trim() === label,
  )!;
}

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
        http.expectOne({ method: 'GET', url: '/guide-preview/defaults.json' }).flush(guide);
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
    http.expectOne({ method: 'GET', url: siteEndpoint }).flush({ ...siteContent, guide });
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

    buttonNamed(page, 'Guardar foto').click();
    const upload = http.expectOne({ method: 'POST', url: siteEndpoint + '/photos' });
    expect(upload.request.body.get('file')).toBe(image);
    buttonNamed(page, 'Publicar cambios').click();
    http.expectNone({ method: 'PUT', url: siteEndpoint + '/guide' });

    upload.flush(null, { status: 413, statusText: 'Payload Too Large' });
    harness.detectChanges();
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('32 MB');
    expect(page.textContent).toContain('lugar.jpg');
    buttonNamed(page, 'Guardar foto').click();
    http.expectOne({ method: 'POST', url: siteEndpoint + '/photos' }).flush({
      ...siteContent,
      guide,
      photos: [{ id: 'uploaded', alt: 'El lugar' }],
    });
    harness.detectChanges();
    const preview = http.expectOne({ method: 'GET', url: siteEndpoint + '/photos/uploaded' });
    expect(preview.request.responseType).toBe('blob');
    preview.flush(new Blob([], { type: 'image/jpeg' }), { status: 200, statusText: 'OK' });
    harness.detectChanges();
    expect(introduction.value).toBe('Tu gato tiene un lugar en CatWorld.');

    expect(buttonNamed(page, 'Publicar cambios').disabled).toBe(false);
    buttonNamed(page, 'Publicar cambios').click();
    const save = http.expectOne({ method: 'PUT', url: siteEndpoint + '/guide' });
    const content = JSON.parse(save.request.body.get('content'));
    expect(content).toEqual({
      descriptor: 'Guardería felina',
      introduction: 'Tu gato tiene un lugar en CatWorld.',
      placeTitle: 'El lugar',
      placeDescription: 'Un espacio para gatos.',
      guide,
    });
    save.flush({
      ...siteContent,
      ...content,
      photos: [{ id: 'uploaded', alt: 'El lugar' }],
    });
    harness.detectChanges();
    expect(buttonNamed(page, 'Publicar cambios').disabled).toBe(true);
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
      guide,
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
    saving.flush({ ...siteContent, guide, photos: [replacement, room] });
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
    http.expectOne(request).flush({ ...siteContent, guide, photos: [room] });
    harness.detectChanges();
    expect(photoLabels()).toEqual(['Habitación']);
    http.verify();
  });

  it('moves a question section with its new GIF and removes an item only on publication', async () => {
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
    TestBed.inject(I18nService).language.set('es');
    signIn('ADMIN');
    const http = TestBed.inject(HttpTestingController);
    const harness = await RouterTestingHarness.create('/web-publica');
    const page = harness.routeNativeElement!;
    const first = { title: '¿Cómo es la llegada?', text: 'En su transportadora.', art: 'over' };
    const second = { title: '¿Puede explorar?', text: 'A su ritmo.' };
    http.expectOne({ method: 'GET', url: siteEndpoint }).flush({
      ...siteContent,
      guide: {
        ...guide,
        home: [{ kind: 'gallery' }, { kind: 'faq', items: [first, second] }],
      },
    });
    harness.detectChanges();
    await harness.fixture.whenStable();
    const field = (label: string) =>
      Array.from(page.querySelectorAll<HTMLButtonElement>('button')).find(
        (button) => button.getAttribute('aria-label') === label,
      )!;
    field('Subir «Preguntas frecuentes»').click();
    harness.detectChanges();

    const image = new File(['gif'], 'gato.gif', { type: 'image/gif' });
    const picker = page.querySelector<HTMLInputElement>('.guide-item input[type="file"]')!;
    Object.defineProperty(picker, 'files', { value: [image] });
    picker.dispatchEvent(new Event('change'));
    harness.detectChanges();
    expect(page.textContent).toContain('gato.gif');
    field('Quitar «¿Puede explorar?»').click();
    harness.detectChanges();
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
      '«¿Puede explorar?» se va a quitar de la guía junto con su texto',
    );
    buttonNamed(document, 'Quitar').click();
    await harness.fixture.whenStable();
    harness.detectChanges();

    http.expectNone({ method: 'PUT', url: siteEndpoint + '/guide' });
    buttonNamed(page, 'Publicar cambios').click();
    const save = http.expectOne({ method: 'PUT', url: siteEndpoint + '/guide' });
    const content = JSON.parse(save.request.body.get('content'));
    expect(content.guide).toEqual({
      ...guide,
      home: [
        {
          kind: 'faq',
          items: [
            { title: first.title, text: first.text, image: { id: 'upload-0', format: 'gif' } },
          ],
        },
        { kind: 'gallery' },
      ],
    });
    expect(save.request.body.get('upload-0')).toBe(image);
    save.flush({
      ...siteContent,
      ...content,
      guide: {
        ...content.guide,
        home: [
          {
            kind: 'faq',
            items: [
              { title: first.title, text: first.text, image: { id: 'saved', format: 'gif' } },
            ],
          },
          { kind: 'gallery' },
        ],
      },
    });
    harness.detectChanges();
    expect(buttonNamed(page, 'Publicar cambios').disabled).toBe(true);
    http.verify();
  });
});
