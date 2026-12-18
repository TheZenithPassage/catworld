import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthSessionService } from '../auth/auth-session.service';
import { API_BASE_URL } from '../config/api.config';
import { PracticeAccess, practiceInterceptor, RECORDS_URL } from './practice-access';
import { PracticeHistory } from './practice-history';

describe('Administration practice boundary', () => {
  const name = 'practice-operator';
  const base = API_BASE_URL + '/practice';
  const bookings = API_BASE_URL + '/stays';
  const header = 'X-CatWorld-Practice';
  let http: HttpClient;
  let backend: HttpTestingController;
  let access: PracticeAccess;
  let auth: AuthSessionService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        PracticeAccess,
        provideHttpClient(withInterceptors([practiceInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    auth = TestBed.inject(AuthSessionService);
    auth.loginDemo({ username: name, role: 'STAFF' }, 'generation');
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    access = TestBed.inject(PracticeAccess);
  });

  afterEach(() => {
    sessionStorage.removeItem('catworld.practice.run.' + name);
    localStorage.removeItem('catworld.practice.' + name);
    backend.verify();
  });

  it('resolves an interrupted deep link before activating a real page, without allocating on offer', async () => {
    TestBed.inject(PracticeHistory).save(name, {
      scope: 'full',
      episode: 'first-reservation',
      pending: 'create-cat',
      referenceDate: '2026-12-18',
    });
    const route = access.resolve('/cats');
    backend.expectOne(base + '/status').flush({ enabled: true });
    expect((await route).toString()).toBe('/practice');
    expect(await access.resolve('/practice')).toBe(true);
    access.enter();
    expect(await access.resolve('/owners')).toBe(false);
    await expect(firstValueFrom(http.post(bookings, {}))).rejects.toMatchObject({ status: 410 });
  });

  it('cancels stale work in both directions and requires both markers for the active account', async () => {
    http.get(bookings).subscribe();
    const ordinary = backend.expectOne(bookings);
    access.enter();
    expect(ordinary.cancelled).toBe(true);
    const opening = access.allocate(name);
    backend.expectOne(base + '/runs').flush({ handle: 'one' });
    await opening;
    http.get(bookings).subscribe();
    const reading = backend.expectOne(bookings + '?practice=true');
    expect(reading.request.headers.get(header)).toBe('one');
    const release = access.release(name);
    expect(reading.cancelled).toBe(true);
    const deletion = backend.expectOne(base + '/runs/current');
    expect(deletion.request.method).toBe('DELETE');
    expect(deletion.request.headers.get(header)).toBe('one');
    deletion.flush(null);
    await release;
    access.reset();
    await expect(firstValueFrom(http.post(RECORDS_URL, {}))).rejects.toMatchObject({ status: 410 });
    http.get(bookings).subscribe();
    const back = backend.expectOne(bookings);
    expect(back.request.headers.has(header)).toBe(false);
    back.flush([]);
  });

  it('blocks subsequent saves after an expired run instead of retrying against the ordinary database', async () => {
    access.enter();
    const opening = access.allocate(name);
    backend.expectOne(base + '/runs').flush({ handle: 'one' });
    await opening;
    const save = firstValueFrom(http.post(bookings, {}));
    backend
      .expectOne(bookings + '?practice=true')
      .flush({ code: 'PRACTICE_EXPIRED' }, { status: 410, statusText: 'Gone' });
    await expect(save).rejects.toMatchObject({ status: 410 });
    expect(access.interrupted()).toBe(true);
    await expect(firstValueFrom(http.post(bookings, {}))).rejects.toMatchObject({ status: 410 });
  });

  it('discards a late allocation when leaving during preparation even if another run has begun', async () => {
    access.enter();
    const late = access.allocate(name);
    const first = backend.expectOne(base + '/runs');
    await access.release(name);
    access.reset();
    access.enter();
    const fresh = access.allocate(name);
    backend.expectOne(base + '/runs').flush({ handle: 'two' });
    await fresh;
    first.flush({ handle: 'one' });
    await expect(late).rejects.toThrow();
    const deletion = backend.expectOne(base + '/runs/current');
    expect(deletion.request.headers.get(header)).toBe('one');
    deletion.flush(null);
    expect(access.current).toMatchObject({ handle: 'two' });
  });
});
