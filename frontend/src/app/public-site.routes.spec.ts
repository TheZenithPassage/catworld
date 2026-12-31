import { PUBLIC_SITE_TRANSLATIONS } from './core/i18n/translations/public-site.translations';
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
  TestBed.inject(AuthSessionService).login(operator, 'test-csrf');
}

const siteEndpoint = '/api/admin/public-site';
const revisionHeader = 'X-Guide-Revision';
function withGuideRevision(revision = 'initial-guide') {
  return { headers: { [revisionHeader]: revision } };
}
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

function enterText(control: HTMLInputElement | HTMLTextAreaElement, value: string) {
  control.value = value;
  control.dispatchEvent(new Event('input'));
}

function fieldError(control: HTMLElement) {
  return control.closest('mat-form-field')?.querySelector('mat-error')?.textContent?.trim();
}

async function openEditor(language: 'es' | 'en' = 'es', initialGuide: SiteGuide = guide) {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter(routes),
      provideNoopAnimations(),
    ],
  });
  TestBed.inject(RuntimeConfigService).publicSiteEditing.set(true);
  const i18n = TestBed.inject(I18nService);
  i18n.language.set(language);
  signIn('ADMIN');
  const http = TestBed.inject(HttpTestingController);
  const harness = await RouterTestingHarness.create('/web-publica');
  const settle = async () => {
    harness.detectChanges();
    await harness.fixture.whenStable();
  };
  http
    .expectOne({ method: 'GET', url: siteEndpoint })
    .flush({ ...siteContent, guide: initialGuide }, withGuideRevision());
  await settle();
  return {
    http,
    page: harness.routeNativeElement!,
    settle,
    copy: PUBLIC_SITE_TRANSLATIONS[i18n.language()],
  };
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
        http
          .expectOne({ method: 'GET', url: siteEndpoint })
          .flush(siteContent, withGuideRevision());
        http.expectOne({ method: 'GET', url: '/guide-preview/defaults.json' }).flush(guide);
      }
      http.verify();
    },
  );

  it('does not offer retry when the editor cannot be accessed', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter(routes),
        provideNoopAnimations(),
      ],
    });
    TestBed.inject(RuntimeConfigService).publicSiteEditing.set(true);
    signIn('ADMIN');
    const http = TestBed.inject(HttpTestingController);
    const harness = await RouterTestingHarness.create('/web-publica');
    http
      .expectOne({ method: 'GET', url: siteEndpoint })
      .flush(null, { status: 403, statusText: 'Forbidden' });
    harness.detectChanges();
    await harness.fixture.whenStable();
    const page = harness.routeNativeElement!;
    expect(page.textContent).toContain(PUBLIC_SITE_TRANSLATIONS.es.errors.forbidden);
    expect(buttonNamed(page, PUBLIC_SITE_TRANSLATIONS.es.retry)).toBeUndefined();
    http.verify();
  });

  it('updates the editor and preview when the language changes', async () => {
    const { http, page, settle } = await openEditor();
    const i18n = TestBed.inject(I18nService);
    expect(buttonNamed(page, PUBLIC_SITE_TRANSLATIONS.es.preview)).toBeTruthy();
    i18n.language.set('en');
    await settle();
    buttonNamed(page, PUBLIC_SITE_TRANSLATIONS.en.preview).click();
    await settle();
    const preview = document.querySelector('app-public-site-guide-preview')!;
    expect(preview.textContent).toContain(PUBLIC_SITE_TRANSLATIONS.en.closePreview);
    i18n.language.set('es');
    await settle();
    expect(preview.textContent).toContain(PUBLIC_SITE_TRANSLATIONS.es.closePreview);
    expect(buttonNamed(page, PUBLIC_SITE_TRANSLATIONS.es.preview)).toBeTruthy();
    http.verify();
  });

  it('changes a published memory from the website editor without publishing its guide draft', async () => {
    const { http, page, settle, copy } = await openEditor();
    const editorDraft = page.querySelector<HTMLTextAreaElement>('[name="introduction"]')!;
    const draftText = 'Una bienvenida todavía sin publicar.';
    enterText(editorDraft, draftText);
    await settle();
    expect(page.textContent).toContain(copy.draftHint);
    http.expectNone(`${siteEndpoint}/memories/published`);

    const open = buttonNamed(page, 'Recuerdos');
    open.focus();
    open.click();
    await settle();
    const publishedUrl = `${siteEndpoint}/memories/published`;
    const memory = {
      id: 'eb98f108-d987-411c-a8ae-38ed41db79a5',
      title: 'Un rato de sol',
      permalink: 'https://www.instagram.com/reel/synthetic/',
      onWebsite: true,
    };
    http.expectOne({ method: 'GET', url: publishedUrl }).flush({ items: [memory] });
    await settle();

    const dialog = document.querySelector('app-public-site-memories-dialog')!;
    expect(dialog.textContent).toContain(memory.title);
    expect(dialog.querySelector('a')?.href).toBe(memory.permalink);
    const visibilityUrl = `${siteEndpoint}/memories/${memory.id}/visibility`;
    buttonNamed(dialog, 'Ocultar de la web').click();
    const hide = http.expectOne({ method: 'PUT', url: visibilityUrl });
    expect(hide.request.body).toEqual({ onWebsite: false });
    hide.flush({ ...memory, status: 'PUBLISHED', onWebsite: false });
    await settle();
    expect(dialog.textContent).toContain('Oculto en la web');

    buttonNamed(dialog, 'Mostrar en la web').click();
    const show = http.expectOne({ method: 'PUT', url: visibilityUrl });
    expect(show.request.body).toEqual({ onWebsite: true });
    show.error(new ProgressEvent('network error'));
    http.expectOne({ method: 'GET', url: publishedUrl }).flush({ items: [memory] });
    await settle();
    expect(dialog.textContent).toContain('Visible en la web');
    http.expectNone({ method: 'PUT', url: visibilityUrl });

    buttonNamed(dialog, 'Volver al editor').click();
    await settle();
    expect(document.querySelector('app-public-site-memories-dialog')).toBeNull();
    expect(document.activeElement).toBe(open);
    expect(editorDraft.value).toBe(draftText);
    expect(page.textContent).toContain(copy.draftHint);
    http.expectNone({ method: 'PUT', url: `${siteEndpoint}/guide` });
    http.verify();
  });

  it('recovers the Instagram link for a memory without a stay and leaves visibility to the operator', async () => {
    const { http, page, settle } = await openEditor();
    buttonNamed(page, 'Recuerdos').click();
    await settle();
    const memoriesUrl = `${siteEndpoint}/memories`;
    const memory = {
      id: '90b8a505-8637-4346-8160-cbefe65b1be4',
      title: 'Un rato de sol',
      permalink: null,
      onWebsite: false,
    };
    http.expectOne({ method: 'GET', url: `${memoriesUrl}/published` }).flush({ items: [memory] });
    await settle();

    const dialog = document.querySelector('app-public-site-memories-dialog')!;
    expect(dialog.textContent).toContain(memory.title);
    expect(dialog.textContent).toContain('Publicado en Instagram');
    expect(dialog.querySelector('a')).toBeNull();
    expect(buttonNamed(dialog, 'Mostrar en la web')).toBeUndefined();
    const lookup = buttonNamed(dialog, 'Consultar enlace');
    lookup.focus();
    const lookupUrl = `${memoriesUrl}/${memory.id}/permalink`;
    lookup.click();
    const first = http.expectOne({ method: 'POST', url: lookupUrl });
    expect(first.request.body).toBeNull();
    await settle();
    expect(lookup.getAttribute('aria-disabled')).toBe('true');
    lookup.click();
    http.expectNone(lookupUrl);
    first.flush({ ...memory, status: 'PUBLISHED', retrievingLink: true });
    await settle();
    expect(dialog.textContent).toContain('La búsqueda del enlace sigue en curso.');

    lookup.click();
    http.expectOne({ method: 'POST', url: lookupUrl }).error(new ProgressEvent('network error'));
    await settle();
    expect(dialog.textContent).toContain('El enlace sigue sin estar disponible.');
    expect(dialog.querySelector('a')).toBeNull();
    expect(buttonNamed(dialog, 'Mostrar en la web')).toBeUndefined();

    lookup.click();
    const permalink = 'https://www.instagram.com/reel/synthetic/';
    http
      .expectOne({ method: 'POST', url: lookupUrl })
      .flush({ ...memory, status: 'PUBLISHED', permalink });
    await settle();
    expect(dialog.querySelector('a')?.href).toBe(permalink);
    expect(dialog.textContent).toContain('Oculto en la web');
    expect(buttonNamed(dialog, 'Mostrar en la web')).toBe(lookup);
    expect(document.activeElement).toBe(lookup);
    http.expectNone({ method: 'PUT', url: `${memoriesUrl}/${memory.id}/visibility` });
    http.expectNone({ method: 'POST', url: memoriesUrl });
    http.verify();
  });

  it('previews the draft while media loads and delivers each image independently', async () => {
    const first = { id: 'slow-photo', format: 'jpg' } as const;
    const second = { id: 'ready-photo', format: 'jpg' } as const;
    const { http, page, settle, copy } = await openEditor('es', {
      ...guide,
      home: [
        { kind: 'feature', title: 'Patio', text: 'Una ventana', image: first },
        { kind: 'feature', title: 'Habitación', text: 'Un sillón', image: second },
      ],
    });
    const introduction = page.querySelector<HTMLTextAreaElement>('[name="introduction"]')!;
    enterText(introduction, 'Una presentación sin publicar.');
    await settle();
    buttonNamed(page, copy.preview).click();
    await settle();
    const slow = http.expectOne(siteEndpoint + '/illustrations/' + first.id);
    const ready = http.expectOne(siteEndpoint + '/illustrations/' + second.id);
    const preview = document.querySelector('app-public-site-guide-preview')!;
    const frame = preview.querySelector('iframe')!;
    const post = vi.spyOn(frame.contentWindow!, 'postMessage').mockImplementation(() => {});
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:ready-photo');
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    frame.dispatchEvent(new Event('load'));

    expect(post).toHaveBeenLastCalledWith(
      expect.objectContaining({
        type: 'catworld-preview',
        content: expect.objectContaining({ introduction: introduction.value }),
        pending: [first.id, second.id],
      }),
      location.origin,
    );
    ready.flush(new Blob([], { type: 'image/jpeg' }));
    expect(post).toHaveBeenLastCalledWith(
      { type: 'catworld-preview-media', id: second.id, url: 'blob:ready-photo' },
      location.origin,
    );
    slow.error(new ProgressEvent('error'));
    await settle();

    expect(post).toHaveBeenLastCalledWith(
      { type: 'catworld-preview-media', id: first.id, url: null },
      location.origin,
    );
    expect(preview.textContent).toContain(copy.previewMediaFailed);
    buttonNamed(preview, copy.closePreview).click();
    await settle();
    expect(introduction.value).toBe('Una presentación sin publicar.');
    expect(revoke).toHaveBeenCalledWith('blob:ready-photo');
    http.verify();
  });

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
    http
      .expectOne({ method: 'GET', url: siteEndpoint })
      .flush({ ...siteContent, guide }, withGuideRevision());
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
    await harness.fixture.whenStable();
    http.expectNone({ method: 'POST', url: siteEndpoint + '/photos' });

    const alt = page.querySelector<HTMLInputElement>('[name="alt"]')!;
    const tooLong = 'a'.repeat(241);
    enterText(alt, tooLong);
    harness.detectChanges();
    expect(alt.hasAttribute('maxlength')).toBe(false);
    expect(alt.value).toBe(tooLong);
    expect(fieldError(alt)).toBe(
      PUBLIC_SITE_TRANSLATIONS[TestBed.inject(I18nService).language()].lengthLimit(240),
    );
    expect(buttonNamed(page, 'Guardar foto').disabled).toBe(true);
    expect(buttonNamed(page, 'Publicar cambios').disabled).toBe(false);
    buttonNamed(page, 'Guardar foto').click();
    http.expectNone({ method: 'POST', url: siteEndpoint + '/photos' });

    const exactAlt = 'a'.repeat(240);
    enterText(alt, exactAlt);
    harness.detectChanges();
    expect(fieldError(alt)).toBeUndefined();
    const changedIntroduction = introduction.value;
    enterText(introduction, 'i'.repeat(601));
    harness.detectChanges();

    buttonNamed(page, 'Guardar foto').click();
    const upload = http.expectOne({ method: 'POST', url: siteEndpoint + '/photos' });
    expect(upload.request.body.get('file')).toBe(image);
    expect(upload.request.body.get('alt')).toBe(exactAlt);
    buttonNamed(page, 'Publicar cambios').click();
    http.expectNone({ method: 'PUT', url: siteEndpoint + '/guide' });

    upload.flush(null, { status: 413, statusText: 'Payload Too Large' });
    harness.detectChanges();
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('32 MB');
    expect(page.textContent).toContain('lugar.jpg');
    buttonNamed(page, 'Guardar foto').click();
    http.expectOne({ method: 'POST', url: siteEndpoint + '/photos' }).flush(
      {
        ...siteContent,
        descriptor: 'Cambio publicado en otra pestaña',
        guide,
        photos: [{ id: 'uploaded', alt: 'El lugar' }],
      },
      withGuideRevision('other-tab-guide'),
    );
    harness.detectChanges();
    const preview = http.expectOne({ method: 'GET', url: siteEndpoint + '/photos/uploaded' });
    expect(preview.request.responseType).toBe('blob');
    preview.flush(new Blob([], { type: 'image/jpeg' }), { status: 200, statusText: 'OK' });
    harness.detectChanges();
    expect(introduction.value).toBe('i'.repeat(601));
    buttonNamed(page, 'Publicar cambios').click();
    http.expectNone({ method: 'PUT', url: siteEndpoint + '/guide' });
    enterText(introduction, changedIntroduction);
    harness.detectChanges();
    expect(introduction.value).toBe('Tu gato tiene un lugar en CatWorld.');

    expect(buttonNamed(page, 'Publicar cambios').disabled).toBe(false);
    buttonNamed(page, 'Publicar cambios').click();
    const save = http.expectOne({ method: 'PUT', url: siteEndpoint + '/guide' });
    expect(save.request.headers.get(revisionHeader)).toBe('initial-guide');
    const content = JSON.parse(save.request.body.get('content'));
    expect(content).toEqual({
      descriptor: 'Guardería felina',
      introduction: 'Tu gato tiene un lugar en CatWorld.',
      placeTitle: 'El lugar',
      placeDescription: 'Un espacio para gatos.',
      guide,
    });
    save.flush(null, { status: 409, statusText: 'Conflict' });
    harness.detectChanges();
    expect(buttonNamed(page, 'Publicar cambios').disabled).toBe(true);
    expect(introduction.value).toBe(changedIntroduction);
    expect(page.querySelector<HTMLInputElement>('[name="descriptor"]')!.value).toBe(
      siteContent.descriptor,
    );
    const copy = PUBLIC_SITE_TRANSLATIONS[TestBed.inject(I18nService).language()];
    expect(page.querySelector('.editor-status')?.textContent).toContain(copy.errors.guideConflict);
    expect(page.querySelector('.editor-status')?.textContent).not.toContain(copy.guideSaved);
    const recover = page.querySelector<HTMLAnchorElement>('.editor-toolbar a')!;
    expect(recover.getAttribute('href')).toBe('/web-publica');
    expect(recover.target).toBe('_blank');
    expect(buttonNamed(page, copy.preview).disabled).toBe(false);
    enterText(introduction, siteContent.introduction);
    harness.detectChanges();
    enterText(introduction, 'Otra bienvenida sin publicar.');
    harness.detectChanges();
    expect(buttonNamed(page, copy.saveGuide).disabled).toBe(true);
    http.verify();
  });

  it('uses the revision returned by a successful publication for the next draft', async () => {
    const { http, page, settle, copy } = await openEditor();
    const introduction = page.querySelector<HTMLTextAreaElement>('[name="introduction"]')!;
    const publish = buttonNamed(page, copy.saveGuide);
    const request = { method: 'PUT', url: siteEndpoint + '/guide' };
    enterText(introduction, 'Bienvenidos a la guardería.');
    await settle();
    publish.click();
    const first = http.expectOne(request);
    expect(first.request.headers.get(revisionHeader)).toBe('initial-guide');
    first.flush(
      { ...siteContent, guide, introduction: introduction.value },
      withGuideRevision('updated-guide'),
    );
    await settle();
    expect(publish.disabled).toBe(true);
    expect(page.querySelector('.editor-status')?.textContent).toContain(copy.guideSaved);

    enterText(introduction, 'Vení a conocer la guardería.');
    await settle();
    publish.click();
    const second = http.expectOne(request);
    expect(second.request.headers.get(revisionHeader)).toBe('updated-guide');
    second.flush(
      { ...siteContent, guide, introduction: introduction.value },
      withGuideRevision('next-guide'),
    );
    await settle();
    expect(publish.disabled).toBe(true);
    http.verify();
  });

  it('marks each overlong field and opens a hidden optional introduction on publication', async () => {
    const { http, page, settle, copy } = await openEditor('en');
    const tab = (index: number) => page.querySelectorAll<HTMLElement>('[role="tab"]')[index];
    tab(1).click();
    await settle();
    const packing = page.querySelector('[data-guide-tab="packing"]')!;
    const title = packing.querySelector<HTMLInputElement>('.text-form input')!;
    const optional = packing.querySelector<HTMLTextAreaElement>('.text-form textarea')!;
    const longTitle = 't'.repeat(201);
    const longBody = 'b'.repeat(3001);
    enterText(title, longTitle);
    enterText(optional, longBody);
    await settle();
    expect(title.hasAttribute('maxlength')).toBe(false);
    expect(optional.hasAttribute('maxlength')).toBe(false);
    expect(title.value).toBe(longTitle);
    expect(optional.value).toBe(longBody);
    expect(fieldError(title)).toBe(copy.lengthLimit(200));
    expect(fieldError(optional)).toBe(copy.lengthLimit(3000));
    enterText(title, 't'.repeat(200));
    await settle();
    expect(fieldError(title)).toBeUndefined();
    expect(fieldError(optional)).toBe(copy.lengthLimit(3000));

    packing.querySelector<HTMLElement>('mat-expansion-panel-header')!.click();
    tab(0).click();
    await settle();
    const galleryHeader = page.querySelector<HTMLElement>('article mat-expansion-panel-header')!;
    galleryHeader.click();
    await settle();
    for (const [name, max] of [
      ['descriptor', 120],
      ['introduction', 600],
      ['placeTitle', 120],
      ['placeDescription', 3000],
    ] as const) {
      const field = page.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name="${name}"]`)!;
      const excessive = 'x'.repeat(max + 1);
      enterText(field, excessive);
      await settle();
      expect(field.hasAttribute('maxlength')).toBe(false);
      expect(field.value).toBe(excessive);
      expect(fieldError(field)).toBe(copy.lengthLimit(max));
      enterText(field, siteContent[name]);
      await settle();
      expect(fieldError(field)).toBeUndefined();
    }

    const publish = buttonNamed(page, copy.saveGuide);
    const request = { method: 'PUT', url: siteEndpoint + '/guide' };
    publish.focus();
    publish.click();
    await settle();
    http.expectNone(request);
    expect(tab(1).getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(optional);
    expect(optional.value).toBe(longBody);
    expect(fieldError(optional)).toBe(copy.lengthLimit(3000));

    enterText(optional, '');
    await settle();
    expect(fieldError(optional)).toBeUndefined();
    publish.click();
    const save = http.expectOne(request);
    const content = JSON.parse(save.request.body.get('content'));
    expect(content.guide.packing).toEqual({ title: 't'.repeat(200), sections: [], text: '' });
    save.flush({ ...content, photos: [] }, withGuideRevision('updated-guide'));
    http.verify();
  });

  it('keeps publication failure through unrelated edits and a retry blocked by validation', async () => {
    const { http, page, settle, copy } = await openEditor();
    const introduction = page.querySelector<HTMLTextAreaElement>('[name="introduction"]')!;
    const descriptor = page.querySelector<HTMLInputElement>('[name="descriptor"]')!;
    const publish = buttonNamed(page, copy.saveGuide);
    const status = page.querySelector('.editor-status')!;
    const request = { method: 'PUT', url: siteEndpoint + '/guide' };
    const failPublication = () =>
      http.expectOne(request).flush(null, { status: 503, statusText: 'Service Unavailable' });
    enterText(introduction, 'Bienvenidos a la guardería.');
    await settle();
    publish.click();
    failPublication();
    await settle();
    expect(status.textContent).toContain(copy.errors.guideUnconfirmed);

    enterText(descriptor, 'd'.repeat(121));
    await settle();
    publish.click();
    await settle();
    http.expectNone(request);
    expect(status.textContent).toContain(copy.errors.guideUnconfirmed);
    expect(status.textContent).toContain(copy.invalidTab(copy.tabs.home));
    expect(fieldError(descriptor)).toBe(copy.lengthLimit(120));

    enterText(descriptor, siteContent.descriptor);
    await settle();
    expect(status.textContent).toContain(copy.errors.guideUnconfirmed);
    expect(status.textContent).not.toContain(copy.invalidTab(copy.tabs.home));
    publish.click();
    await settle();
    expect(status.textContent).not.toContain(copy.errors.guideUnconfirmed);
    failPublication();
    await settle();

    page.querySelectorAll<HTMLElement>('[role="tab"]')[1].click();
    await settle();
    const optional = page.querySelector<HTMLTextAreaElement>(
      '[data-guide-tab="packing"] .text-form textarea',
    )!;
    enterText(optional, 'Otra introducción.');
    enterText(introduction, siteContent.introduction);
    await settle();
    expect(status.textContent).toContain(copy.errors.guideUnconfirmed);
    enterText(optional, '');
    await settle();
    expect(status.textContent).toContain(copy.publishingHint);
    expect(status.textContent).not.toContain(copy.errors.guideUnconfirmed);
    expect(publish.disabled).toBe(true);
    http.verify();
  });

  it.each(['es', 'en'] as const)(
    'keeps the photo draft and asks to check after an unconfirmed save (%s)',
    async (language) => {
      const { http, page, settle, copy } = await openEditor(language);
      const album = page.querySelector('article')!;
      album.querySelector<HTMLElement>('mat-expansion-panel-header')!.click();
      await settle();
      const input = album.querySelector<HTMLInputElement>('input[type="file"]')!;
      Object.defineProperty(input, 'files', {
        value: [new File(['photo'], 'patio.jpg', { type: 'image/jpeg' })],
      });
      input.dispatchEvent(new Event('change'));
      await settle();
      const alt = album.querySelector<HTMLInputElement>('[name="alt"]')!;
      enterText(alt, 'Patio');
      buttonNamed(album, copy.savePhoto).click();
      http
        .expectOne({ method: 'POST', url: siteEndpoint + '/photos' })
        .error(new ProgressEvent('error'));
      await settle();
      expect(album.textContent).toContain(copy.errors.photoUnconfirmed);
      expect(alt.value).toBe('Patio');
      expect(album.textContent).toContain('patio.jpg');
      const link = Array.from(album.querySelectorAll('a')).find(
        (a) => a.textContent?.trim() === copy.checkCurrentGuide,
      )!;
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('href')).toBe('/web-publica');
      http.expectNone({ method: 'POST', url: siteEndpoint + '/photos' });
      buttonNamed(album, copy.savePhoto).click();
      http
        .expectOne({ method: 'POST', url: siteEndpoint + '/photos' })
        .flush(null, { status: 422, statusText: 'Unprocessable Entity' });
      await settle();
      expect(album.textContent).toContain(copy.errors.invalidPhoto);
      expect(album.textContent).not.toContain(copy.errors.photoUnconfirmed);
      expect(alt.value).toBe('Patio');
      buttonNamed(album, copy.savePhoto).click();
      http.expectOne({ method: 'POST', url: siteEndpoint + '/photos' }).flush({});
      await settle();
      expect(album.textContent).toContain(copy.errors.photoUnconfirmed);
      expect(alt.value).toBe('Patio');
      http.verify();
    },
  );

  it('requires a choice before sending a draft file after a rejected replacement', async () => {
    const { http, page, settle, copy } = await openEditor();
    const [album, group] = page.querySelectorAll('article');
    for (const section of [album, group]) {
      section.querySelector<HTMLElement>('mat-expansion-panel-header')!.click();
    }
    await settle();
    const item = group.querySelector<HTMLElement>('.guide-item')!;
    item.querySelector<HTMLElement>('mat-expansion-panel-header')!.click();
    await settle();
    const pick = (area: Element, file: File) => {
      const input = area.querySelector<HTMLInputElement>('input[type="file"]')!;
      Object.defineProperty(input, 'files', { value: [file], configurable: true });
      input.dispatchEvent(new Event('change'));
    };
    const first = new File(['first'], 'primera.jpg', { type: 'image/jpeg' });
    const rejected = new File([], 'vacía.jpg', { type: 'image/jpeg' });
    pick(album, first);
    pick(item, first);
    await settle();
    const alt = album.querySelector<HTMLInputElement>('[name="alt"]')!;
    enterText(alt, 'Patio');
    pick(album, rejected);
    pick(item, rejected);
    group.querySelector<HTMLElement>('mat-expansion-panel-header')!.click();
    await settle();
    buttonNamed(album, copy.savePhoto).click();
    buttonNamed(page, copy.saveGuide).click();
    await settle();
    http.expectNone((req) => req.method !== 'GET');
    expect(group.querySelector('mat-expansion-panel-header')?.getAttribute('aria-expanded')).toBe(
      'true',
    );

    const corrected = new File(['second'], 'segunda.jpg', { type: 'image/jpeg' });
    pick(album, corrected);
    await settle();
    buttonNamed(album, copy.savePhoto).click();
    const photo = http.expectOne({ method: 'POST', url: siteEndpoint + '/photos' });
    expect(photo.request.body.get('file')).toBe(corrected);
    expect(photo.request.body.get('alt')).toBe('Patio');
    photo.flush({ ...siteContent, guide });
    await settle();
    buttonNamed(item, copy.keepPreviousFile).click();
    await settle();
    buttonNamed(page, copy.saveGuide).click();
    const update = http.expectOne({ method: 'PUT', url: siteEndpoint + '/guide' });
    expect(Array.from((update.request.body as FormData).values())).toContain(first);
    update.flush({ ...siteContent, guide }, withGuideRevision('updated'));
    http.verify();
  });

  it('keeps a file rejection while a submitted file could still have caused it', async () => {
    const { http, page, settle, copy } = await openEditor('es', {
      ...guide,
      home: [
        { kind: 'gallery' },
        {
          kind: 'faq',
          items: [
            { title: '¿Puede explorar?', text: 'Puede explorar.' },
            { title: '¿Puedo visitar?', text: 'Con reserva.' },
          ],
        },
      ],
    });
    const group = page.querySelectorAll('article')[1];
    group.querySelector<HTMLElement>('mat-expansion-panel-header')!.click();
    const [valid, invalid] = group.querySelectorAll<HTMLElement>('.guide-item');
    for (const item of [valid, invalid]) {
      item.querySelector<HTMLElement>('mat-expansion-panel-header')!.click();
    }
    await settle();
    const attachGif = (item: HTMLElement, name: string) => {
      const picker = item.querySelector<HTMLInputElement>('input[type="file"]')!;
      const file = new File(['gif'], name, { type: 'image/gif' });
      Object.defineProperty(picker, 'files', { value: [file], configurable: true });
      picker.dispatchEvent(new Event('change'));
      return file;
    };
    attachGif(valid, 'gato.gif');
    const oversizedGif = attachGif(invalid, 'demasiado-ancho.gif');
    await settle();
    const publish = buttonNamed(page, copy.saveGuide);
    const status = page.querySelector('.editor-status')!;
    const request = { method: 'PUT', url: siteEndpoint + '/guide' };
    const sizeMessage = copy.guideUploadFailed(copy.errors.guideMediaSize);
    const fileMessage = copy.guideUploadFailed(copy.errors.gifDimensions);
    publish.click();
    http.expectOne(request).flush(null, { status: 413, statusText: 'Payload Too Large' });
    await settle();
    expect(status.textContent).toContain(sizeMessage);
    buttonNamed(valid, copy.removeImage).click();
    await settle();
    expect(status.textContent).not.toContain(sizeMessage);

    const healthyGif = attachGif(valid, 'gato.gif');
    await settle();
    publish.click();
    const save = http.expectOne(request);
    expect(save.request.body.get('upload-1')).toBe(oversizedGif);
    expect(save.request.body.get('upload-2')).toBe(healthyGif);
    save.flush(
      { code: 'PUBLIC_SITE_GIF_DIMENSIONS_TOO_LARGE' },
      { status: 400, statusText: 'Bad Request' },
    );
    await settle();
    expect(status.textContent).toContain(fileMessage);
    enterText(
      page.querySelector<HTMLTextAreaElement>('[name="introduction"]')!,
      'Bienvenidos a la guardería.',
    );
    await settle();
    expect(status.textContent).toContain(fileMessage);
    buttonNamed(valid, copy.removeImage).click();
    await settle();
    expect(status.textContent).toContain(fileMessage);
    attachGif(invalid, 'gato-corregido.gif');
    await settle();
    expect(status.textContent).toContain(copy.draftHint);
    expect(status.textContent).not.toContain(fileMessage);
    expect(publish.disabled).toBe(false);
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
    TestBed.inject(I18nService).language.set('es');
    const garden = { id: 'garden', alt: 'Patio' };
    const room = { id: 'room', alt: 'Habitación' };
    const replacement = { id: 'new-garden', alt: 'Patio iluminado' };
    const photoEndpoint = siteEndpoint + '/photos/';
    http
      .expectOne({ method: 'GET', url: siteEndpoint })
      .flush({ ...siteContent, guide, photos: [garden, room] }, withGuideRevision());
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
    remove.focus();
    remove.click();
    harness.detectChanges();
    http.expectNone(request);
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
      'Foto 1 · Patio iluminado',
    );
    document.querySelector<HTMLButtonElement>('mat-dialog-actions button')!.click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    http.expectNone(request);
    expect(document.activeElement).toBe(remove);

    remove.click();
    harness.detectChanges();
    document.querySelector<HTMLButtonElement>('mat-dialog-actions button:last-child')!.click();
    await harness.fixture.whenStable();
    http.expectOne(request).flush({ ...siteContent, guide, photos: [room] });
    harness.detectChanges();
    expect(photoLabels()).toEqual(['Habitación']);
    expect(document.activeElement?.getAttribute('aria-label')).toContain('Foto 1 · Habitación');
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
    http.expectOne({ method: 'GET', url: siteEndpoint }).flush(
      {
        ...siteContent,
        guide: {
          ...guide,
          home: [{ kind: 'gallery' }, { kind: 'faq', items: [first, second] }],
        },
      },
      withGuideRevision(),
    );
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
    save.flush(
      {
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
      },
      withGuideRevision('updated-guide'),
    );
    harness.detectChanges();
    expect(buttonNamed(page, 'Publicar cambios').disabled).toBe(true);
    http.verify();
  });

  it('reveals an invalid answer inside a closed group and keeps its identity through correction', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter(routes),
        provideNoopAnimations(),
      ],
    });
    TestBed.inject(RuntimeConfigService).publicSiteEditing.set(true);
    TestBed.inject(I18nService).language.set('es');
    signIn('ADMIN');
    const http = TestBed.inject(HttpTestingController);
    const harness = await RouterTestingHarness.create('/web-publica');
    const page = harness.routeNativeElement!;
    const original = { title: '¿Puedo visitar?', text: 'Con reserva.', art: 'door' };
    const other = { title: original.title, text: 'Vení por la mañana.' };
    http.expectOne({ method: 'GET', url: siteEndpoint }).flush(
      {
        ...siteContent,
        guide: {
          ...guide,
          home: [
            { kind: 'faq', items: [other] },
            { kind: 'faq', items: [original] },
          ],
        },
      },
      withGuideRevision(),
    );
    const settle = async () => {
      harness.detectChanges();
      await harness.fixture.whenStable();
    };
    await settle();
    const groups = page.querySelectorAll('article');
    const group = groups[1];
    const header = group.querySelector<HTMLElement>('mat-expansion-panel-header')!;
    const question = group.querySelector<HTMLElement>('.guide-item mat-expansion-panel-header')!;
    const answer = group.querySelector<HTMLTextAreaElement>('.guide-item textarea')!;
    header.click();
    question.click();
    await settle();
    const publish = buttonNamed(page, 'Publicar cambios');
    const request = { method: 'PUT', url: siteEndpoint + '/guide' };
    const copy = PUBLIC_SITE_TRANSLATIONS[TestBed.inject(I18nService).language()];
    for (const [invalid, message] of [
      ['   ', copy.requiredField],
      ['a'.repeat(3001), copy.lengthLimit(3000)],
    ]) {
      enterText(answer, invalid);
      await settle();
      question.click();
      header.click();
      await settle();
      publish.focus();
      publish.click();
      await settle();
      http.expectNone(request);
      expect(document.activeElement).toBe(answer);
      expect(answer.value).toBe(invalid);
      expect(fieldError(answer)).toBe(message);
    }
    enterText(answer, 'Coordinemos una visita.');
    await settle();
    const up = group.querySelector<HTMLButtonElement>(':scope > button')!;
    expect(up.getAttribute('aria-label')).toContain('Coordinemos una visita.');
    up.focus();
    up.click();
    await settle();
    expect(document.activeElement).toBe(header);
    group.querySelector<HTMLButtonElement>(':scope > button.remove-photo')!.click();
    await settle();
    const prompt = document.querySelector('mat-dialog-content')!;
    expect(prompt.textContent).toContain('Coordinemos una visita.');
    expect(prompt.textContent).not.toContain(other.text);
    buttonNamed(document, 'Cancelar').click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(publish.disabled).toBe(false);
    http.expectNone(request);
    publish.click();
    const save = http.expectOne(request);
    const content = JSON.parse(save.request.body.get('content'));
    expect(content.guide.home).toEqual([
      { kind: 'faq', items: [{ ...original, text: 'Coordinemos una visita.' }] },
      { kind: 'faq', items: [other] },
    ]);
    save.flush({ ...content, photos: [] }, withGuideRevision('updated-guide'));
    http.verify();
  });
});
