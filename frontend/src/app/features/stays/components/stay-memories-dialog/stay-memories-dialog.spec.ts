import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { vi } from 'vitest';
import { BACKGROUND_READ } from '../../../../core/auth/background-read';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { StayMemory } from '../../services/stay-memory-api.service';
import { StayMemoriesDialog } from './stay-memories-dialog';

const LIST = '/api/admin/public-site/memories';
const STAY_ID = 'af4c9d22-1f91-4c44-948a-bee8fafa82b5';
const ATTEMPT = 'b88cf16e-9af0-46e7-9e83-51a6ba36490f';
const STORAGE_KEY = `catworld.memory-attempt:operator:${STAY_ID}`;
const published: StayMemory = {
  id: ATTEMPT,
  title: 'Un rato de sol',
  status: 'PUBLISHED',
  permalink: 'https://www.instagram.com/reel/synthetic_1/',
  onWebsite: false,
};
const publishedWithoutLink: StayMemory = { ...published, permalink: null };
const PERMALINK = LIST + '/' + ATTEMPT + '/permalink';
const unconfirmed: StayMemory = {
  id: '60b53fce-97e4-4474-a4d3-ea480cc22528',
  title: 'Junto a la ventana',
  status: 'UNCONFIRMED',
  permalink: null,
  onWebsite: false,
};

describe(StayMemoriesDialog.name, () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    TestBed.inject(I18nService).language.set('es');
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    TestBed.inject(MatDialog).closeAll();
    sessionStorage.removeItem(STORAGE_KEY);
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    http.verify();
  });

  function read() {
    return http.expectOne(
      (request) =>
        request.method === 'GET' &&
        request.url === LIST &&
        request.params.get('stayId') === STAY_ID,
    );
  }

  function open(items: StayMemory[] = [], configured = true) {
    TestBed.inject(MatDialog).open(StayMemoriesDialog, {
      data: { stayId: STAY_ID, accountId: 'operator', staySummary: 'Luna — Ana — 17–21 junio' },
    });
    read().flush({ configured, items });
    TestBed.tick();
    return document.querySelector<HTMLElement>('app-stay-memories-dialog')!;
  }

  function button(root: HTMLElement, label: string) {
    return [...root.querySelectorAll('button')].find((item) => item.textContent.trim() === label);
  }

  function returnToDialog() {
    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('focus'));
    return read();
  }

  function chooseFile(input: HTMLInputElement, file: File) {
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });
    input.dispatchEvent(new Event('change'));
    TestBed.tick();
  }

  it.each(['video', 'photo', 'frame'] as const)(
    'clears the previous %s selection and permission when its replacement fails',
    async (replaced) => {
      let nextUrl = 0;
      vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:memory-${nextUrl++}`);
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
      vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
        fillRect: vi.fn(),
        drawImage: vi.fn(),
      } as unknown as CanvasRenderingContext2D);
      const jpeg = new Blob(['cover'], { type: 'image/jpeg' });
      const encode = vi
        .spyOn(HTMLCanvasElement.prototype, 'toBlob')
        .mockImplementation((callback) => callback(jpeg));
      const decode = vi.fn(() => Promise.resolve());
      vi.stubGlobal('Image', function () {
        return Object.defineProperties(document.createElement('img'), {
          decode: { value: decode },
          naturalWidth: { value: 100 },
          naturalHeight: { value: 100 },
        });
      });

      const root = open();
      const videoPicker = root.querySelector<HTMLInputElement>('input[type=file]')!;
      chooseFile(videoPicker, new File(['video'], 'original.mp4'));
      const photoPicker = root.querySelectorAll<HTMLInputElement>('input[type=file]')[1];
      chooseFile(photoPicker, new File(['photo'], 'original.png', { type: 'image/png' }));
      await vi.waitFor(() => {
        TestBed.tick();
        expect(root.querySelector('.memory-cover img')).not.toBeNull();
      });

      const video = root.querySelector('video')!;
      const title = root.querySelector<HTMLInputElement>('input[matInput]')!;
      title.value = 'Un recuerdo';
      title.dispatchEvent(new Event('input'));
      const caption = root.querySelector('textarea')!;
      caption.value = 'Texto listo';
      caption.dispatchEvent(new Event('input'));
      const [permission, website] = root.querySelectorAll<HTMLInputElement>('mat-checkbox input');
      permission.click();
      website.click();
      TestBed.tick();
      expect(permission.checked).toBe(true);

      if (replaced === 'video') {
        chooseFile(videoPicker, new File(['replacement'], 'unsupported.txt'));
      } else if (replaced === 'photo') {
        decode.mockRejectedValueOnce(new Error('Cannot decode selected photo'));
        chooseFile(photoPicker, new File(['replacement'], 'broken.png', { type: 'image/png' }));
      } else {
        Object.defineProperties(video, {
          readyState: { value: 2 },
          videoWidth: { value: 100 },
          videoHeight: { value: 100 },
        });
        video.dispatchEvent(new Event('loadeddata'));
        TestBed.tick();
        encode.mockImplementation((callback) => callback(null));
        button(root, 'Usar este fotograma')!.click();
      }

      await vi.waitFor(() => {
        TestBed.tick();
        expect(root.querySelector('.memory-error')).not.toBeNull();
        expect(permission.checked).toBe(false);
      });
      expect(root.querySelector('video')).toBe(replaced === 'video' ? null : video);
      expect(root.querySelector('.memory-cover img')).toBeNull();
      expect(website.checked).toBe(true);
      expect(title.value).toBe('Un recuerdo');
      expect(caption.value).toBe('Texto listo');
      permission.click();
      TestBed.tick();
      expect(permission.checked).toBe(true);
      button(root, 'Publicar en Instagram')!.click();
      http.expectNone({ method: 'POST', url: LIST });
    },
  );

  it('explains unavailable configuration without offering an upload', () => {
    const root = open([], false);
    expect(root.textContent).toContain('La publicación en Instagram no está disponible');
    expect(button(root, 'Publicar en Instagram')).toBeUndefined();
  });

  it('hides and restores a confirmed web memory while Instagram is unavailable', () => {
    const root = open([{ ...published, onWebsite: true }], false);
    expect(root.textContent).toContain('La publicación en Instagram no está disponible');
    expect(button(root, 'Publicar en Instagram')).toBeUndefined();
    expect(button(root, 'Preparar otro recuerdo')).toBeUndefined();

    button(root, 'Ocultar de la web')!.click();
    const hide = http.expectOne({ method: 'PUT', url: LIST + '/' + ATTEMPT + '/visibility' });
    expect(hide.request.body).toEqual({ onWebsite: false });
    hide.flush(published);
    TestBed.tick();
    expect(root.textContent).toContain('Oculto en la web');

    button(root, 'Mostrar en la web')!.click();
    const show = http.expectOne({ method: 'PUT', url: LIST + '/' + ATTEMPT + '/visibility' });
    expect(show.request.body).toEqual({ onWebsite: true });
    show.flush({ ...published, onWebsite: true });
    TestBed.tick();
    expect(root.textContent).toContain('Visible en la web');
    expect(button(root, 'Preparar otro recuerdo')).toBeUndefined();
    http.expectNone((request) => request.method === 'POST');
  });

  it('resumes a published upload using a read and clears the pending identifier', () => {
    sessionStorage.setItem(STORAGE_KEY, ATTEMPT);
    const root = open([published]);
    expect(root.textContent).toContain('Publicado en Instagram');
    expect(root.textContent).toContain('Oculto en la web');
    expect(root.querySelector('a')?.href).toBe(published.permalink);
    expect(button(root, 'Publicar en Instagram')).toBeUndefined();
    expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull();
    http.expectNone((request) => request.method !== 'GET');
  });

  it('requires an Instagram review for an unconfirmed post and avoids unverified web links', () => {
    const root = open([
      { ...published, status: 'UNCONFIRMED', permalink: null },
      { ...published, id: 'legacy', permalink: 'https://example.test/reel/legacy/' },
      { ...published, id: 'noncanonical', permalink: published.permalink + '\n' },
    ]);
    expect(root.textContent).toContain('Publicación sin confirmar');
    expect(root.querySelector('a')).toBeNull();
    expect(button(root, 'Mostrar en la web')).toBeUndefined();
    expect(button(root, 'Preparar un recuerdo distinto')).toBeUndefined();
    expect(button(root, 'Ya revisé Instagram')).toBeDefined();
    returnToDialog().flush({ configured: true, items: [published] });
    TestBed.tick();
    expect(button(root, 'Mostrar en la web')).toBeDefined();
  });

  it('shows publication as confirmed and polls while Instagram provides the link', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    sessionStorage.setItem(STORAGE_KEY, ATTEMPT);
    const root = open([{ ...publishedWithoutLink, retrievingLink: true }]);
    expect(root.textContent).toContain('Publicado en Instagram');
    expect(root.textContent).toContain('Buscando el enlace en Instagram');
    expect(root.textContent).not.toContain('Publicación sin confirmar');
    expect(button(root, 'Consultar enlace')).toBeUndefined();
    expect(button(root, 'Mostrar en la web')).toBeUndefined();
    expect(button(root, 'Preparar un recuerdo distinto')).toBeDefined();
    expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull();

    vi.advanceTimersByTime(15_000);
    const status = read();
    expect(status.request.context.get(BACKGROUND_READ)).toBe(true);
    status.flush({ configured: true, items: [publishedWithoutLink] });
    TestBed.tick();
    expect(button(root, 'Consultar enlace')).toBeDefined();
    vi.advanceTimersByTime(15_000);
    http.expectNone(() => true);
  });

  it('retrieves a published link without resending the video or clearing a different draft', () => {
    const root = open([publishedWithoutLink]);
    button(root, 'Preparar un recuerdo distinto')!.click();
    TestBed.tick();
    const title = root.querySelector<HTMLInputElement>('input[matInput]')!;
    expect(title.value).toBe('');
    title.value = 'Un recuerdo distinto';
    title.dispatchEvent(new Event('input'));
    TestBed.tick();

    const lookup = button(root, 'Consultar enlace')!;
    lookup.focus();
    lookup.click();
    const request = http.expectOne({ method: 'POST', url: PERMALINK });
    expect(request.request.body).toBeNull();
    expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull();
    request.flush(published);
    TestBed.tick();

    expect(root.querySelector('a')?.href).toBe(published.permalink);
    expect(button(root, 'Mostrar en la web')).toBeDefined();
    expect(button(root, 'Consultar enlace')).toBeUndefined();
    expect(title.value).toBe('Un recuerdo distinto');
    expect(root.contains(document.activeElement)).toBe(true);
    http.expectNone({ method: 'POST', url: LIST });
  });

  it('keeps link lookup independent of new uploads and reports a failed lookup on its card', () => {
    const root = open([publishedWithoutLink], false);
    expect(button(root, 'Preparar un recuerdo distinto')).toBeUndefined();
    button(root, 'Consultar enlace')!.click();
    http.expectOne({ method: 'POST', url: PERMALINK }).flush(publishedWithoutLink);
    TestBed.tick();
    expect(root.textContent).toContain('El enlace sigue sin estar disponible');
    expect(root.textContent).toContain('Publicado en Instagram');
    expect(button(root, 'Mostrar en la web')).toBeUndefined();

    button(root, 'Consultar enlace')!.click();
    http
      .expectOne({ method: 'POST', url: PERMALINK })
      .flush(null, { status: 503, statusText: 'Unavailable' });
    TestBed.tick();
    expect(button(root, 'Consultar enlace')).toBeDefined();
    expect(root.textContent).not.toContain('Publicación sin confirmar');
    http.expectNone(() => true);
  });

  it('starts an empty draft only after confirming the Instagram review', () => {
    sessionStorage.setItem(STORAGE_KEY, unconfirmed.id);
    const root = open([unconfirmed]);
    expect(root.textContent).toContain('El Reel puede estar en Instagram');
    expect(button(root, 'Publicar en Instagram')).toBeUndefined();
    expect(button(root, 'Consultar estado')).toBeUndefined();
    expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull();

    button(root, 'Ya revisé Instagram')!.click();
    TestBed.tick();
    expect(root.textContent).toContain('Publicación sin confirmar');
    expect(root.querySelector<HTMLInputElement>('input[matInput]')?.value).toBe('');
    expect(root.querySelector('video')).toBeNull();
    expect(button(root, 'Publicar en Instagram')).toBeDefined();
    http.expectNone((request) => request.method !== 'GET');
  });

  it('requires a fresh confirmation if another unconfirmed attempt appears', () => {
    const root = open([unconfirmed]);
    button(root, 'Ya revisé Instagram')!.click();
    TestBed.tick();
    const title = root.querySelector<HTMLInputElement>('input[matInput]')!;
    title.value = 'Borrador por revisar';
    title.dispatchEvent(new Event('input'));
    TestBed.tick();

    returnToDialog().flush({
      configured: true,
      items: [{ ...unconfirmed, id: 'new-uncertain', title: 'Otro resultado' }, unconfirmed],
    });
    TestBed.tick();
    expect(button(root, 'Publicar en Instagram')).toBeUndefined();
    expect(root.textContent).toContain('Otro resultado');

    button(root, 'Ya revisé Instagram')!.click();
    TestBed.tick();
    expect(root.querySelector<HTMLInputElement>('input[matInput]')?.value).toBe('');
  });

  async function fillValidDraft(root: HTMLElement): Promise<void> {
    let nextUrl = 0;
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:memory-${nextUrl++}`);
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      fillRect: vi.fn(),
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    const cover = new Blob(['cover'], { type: 'image/jpeg' });
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback) =>
      callback(cover),
    );
    vi.stubGlobal('Image', function () {
      return Object.defineProperties(document.createElement('img'), {
        decode: { value: vi.fn(() => Promise.resolve()) },
        naturalWidth: { value: 100 },
        naturalHeight: { value: 100 },
      });
    });

    const videoPicker = root.querySelector<HTMLInputElement>('input[type=file]')!;
    chooseFile(videoPicker, new File(['video'], 'distinct.mp4'));
    const photoPicker = root.querySelectorAll<HTMLInputElement>('input[type=file]')[1];
    chooseFile(photoPicker, new File(['photo'], 'cover.png', { type: 'image/png' }));
    await vi.waitFor(() => {
      TestBed.tick();
      expect(root.querySelector('.memory-cover img')).not.toBeNull();
    });
    const title = root.querySelector<HTMLInputElement>('input[matInput]')!;
    title.value = 'Un recuerdo distinto';
    title.dispatchEvent(new Event('input'));
    const caption = root.querySelector('textarea')!;
    caption.value = 'Texto listo';
    caption.dispatchEvent(new Event('input'));
    const [permission, website] = root.querySelectorAll<HTMLInputElement>('mat-checkbox input');
    permission.click();
    website.click();
    TestBed.tick();
  }

  it.each([
    { losesResponse: false, outcome: 'a conflict response' },
    { losesResponse: true, outcome: 'a lost response' },
  ])(
    'keeps the draft after $outcome and lets the operator review the updated history',
    async ({ losesResponse }) => {
      const root = open();
      await fillValidDraft(root);

      button(root, 'Publicar en Instagram')!.click();
      const stale = http.expectOne({ method: 'POST', url: LIST });
      const staleBody = stale.request.body as FormData;
      expect(staleBody.get('reviewedUnconfirmed')).toBe('');
      const rejectedId = staleBody.get('id');
      if (losesResponse) stale.error(new ProgressEvent('network error'));
      else stale.flush(null, { status: 409, statusText: 'Conflict' });
      read().flush({ configured: true, items: [{ ...unconfirmed, id: ATTEMPT }, unconfirmed] });
      TestBed.tick();
      expect(sessionStorage.getItem(STORAGE_KEY)).toBe(losesResponse ? rejectedId : null);
      expect(button(root, 'Publicar en Instagram')).toBeUndefined();
      http.expectNone({ method: 'POST', url: LIST });

      const review = button(root, 'Ya revisé Instagram');
      expect(review).toBeDefined();
      review!.click();
      await vi.waitFor(() => {
        TestBed.tick();
        expect(root.querySelector<HTMLInputElement>('input[matInput]')?.value).toBe(
          'Un recuerdo distinto',
        );
        expect(root.querySelector('textarea')?.value).toBe('Texto listo');
        expect(root.querySelector('video')).not.toBeNull();
        expect(root.querySelector('.memory-cover img')).not.toBeNull();
        expect(
          [...root.querySelectorAll<HTMLInputElement>('mat-checkbox input')].map(
            (input) => input.checked,
          ),
        ).toEqual([true, true]);
      });

      button(root, losesResponse ? 'Retomar el envío' : 'Publicar en Instagram')!.click();
      const next = http.expectOne({ method: 'POST', url: LIST });
      const nextBody = next.request.body as FormData;
      expect(nextBody.get('reviewedUnconfirmed')).toBe([unconfirmed.id, ATTEMPT].sort().join(','));
      if (losesResponse) expect(nextBody.get('id')).toBe(rejectedId);
      else expect(nextBody.get('id')).not.toBe(rejectedId);
      const sentVideo = staleBody.get('video') as File;
      expect(nextBody.get('video')).toMatchObject({ name: sentVideo.name, size: sentVideo.size });
      next.flush({ ...published, id: nextBody.get('id'), status: 'PROCESSING', permalink: null });
    },
  );

  it('reopens a missing attempt with its identifier and requires new file selection', async () => {
    sessionStorage.setItem(STORAGE_KEY, ATTEMPT);
    TestBed.inject(MatDialog).open(StayMemoriesDialog, {
      data: { stayId: STAY_ID, accountId: 'operator', staySummary: 'Luna — Ana — 17–21 junio' },
    });
    const status = read();
    TestBed.tick();
    const root = document.querySelector<HTMLElement>('app-stay-memories-dialog')!;
    expect(button(root, 'Ya revisé Instagram')).toBeUndefined();
    status.flush({ configured: true, items: [unconfirmed] });
    TestBed.tick();

    const review = button(root, 'Ya revisé Instagram');
    expect(review).toBeDefined();
    review!.click();
    TestBed.tick();
    expect(root.querySelector('video')).toBeNull();
    expect(root.querySelector('.memory-cover img')).toBeNull();
    button(root, 'Retomar el envío')!.click();
    http.expectNone({ method: 'POST', url: LIST });
    expect(sessionStorage.getItem(STORAGE_KEY)).toBe(ATTEMPT);

    await fillValidDraft(root);
    button(root, 'Retomar el envío')!.click();
    const recovered = http.expectOne({ method: 'POST', url: LIST });
    const recoveredBody = recovered.request.body as FormData;
    expect(recoveredBody.get('id')).toBe(ATTEMPT);
    expect(recoveredBody.get('reviewedUnconfirmed')).toBe(unconfirmed.id);
    recovered.flush({ ...published, status: 'PROCESSING', permalink: null });
  });

  it.each([
    { configured: true, processing: true },
    { configured: false, processing: false },
  ])(
    'withholds a new draft with configured=$configured, processing=$processing',
    ({ configured, processing }) => {
      const current: StayMemory[] = processing
        ? [{ ...unconfirmed, id: 'processing', status: 'PROCESSING' }, unconfirmed]
        : [unconfirmed];
      const root = open(current, configured);
      expect(button(root, 'Ya revisé Instagram')).toBeUndefined();
      expect(button(root, 'Preparar otro recuerdo')).toBeUndefined();
      expect(button(root, 'Publicar en Instagram')).toBeUndefined();
    },
  );

  it('withholds the confirmation after a failed read and offers it after reading successfully', () => {
    const root = open([unconfirmed]);
    returnToDialog().error(new ProgressEvent('network error'));
    TestBed.tick();
    expect(button(root, 'Ya revisé Instagram')).toBeUndefined();
    button(root, 'Consultar estado')!.click();
    read().flush({ configured: true, items: [unconfirmed] });
    TestBed.tick();
    expect(button(root, 'Ya revisé Instagram')).toBeDefined();
  });

  it('keeps changes to a confirmed web memory available alongside an unconfirmed Reel', () => {
    const root = open([unconfirmed, { ...published, onWebsite: true }], false);
    button(root, 'Ocultar de la web')!.click();
    const hide = http.expectOne({ method: 'PUT', url: LIST + '/' + ATTEMPT + '/visibility' });
    expect(hide.request.body).toEqual({ onWebsite: false });
    hide.flush(published);
    TestBed.tick();
    expect(root.textContent).toContain('Publicación sin confirmar');
    expect(root.textContent).toContain('Oculto en la web');
    expect(button(root, 'Ya revisé Instagram')).toBeUndefined();
  });

  it('reads back an uncertain web change without sending it again', () => {
    const root = open([published]);
    button(root, 'Mostrar en la web')!.click();
    const visibility = http.expectOne(LIST + '/' + ATTEMPT + '/visibility');
    expect(visibility.request.method).toBe('PUT');
    expect(visibility.request.body).toEqual({ onWebsite: true });
    visibility.error(new ProgressEvent('network error'));
    const status = read();
    expect(status.request.context.get(BACKGROUND_READ)).toBe(true);
    status.flush({ configured: true, items: [{ ...published, onWebsite: true }] });
    TestBed.tick();
    expect(button(root, 'Ocultar de la web')).toBeDefined();
    expect(root.textContent).toContain('Visible en la web');
    http.expectNone((request) => request.method === 'PUT');
  });
});
