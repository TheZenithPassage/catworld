import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthSessionService } from '../auth/auth-session.service';
import { CreationFlowService } from '../creation-flow/creation-flow.service';
import { API_BASE_URL } from '../config/api.config';
import { I18nService } from '../i18n/i18n.service';
import { PracticeAccess, practiceGuard, practiceInterceptor, RECORDS_URL } from './practice-access';
import { PracticeHistory } from './practice-history';

describe('Administration practice boundary', () => {
  const name = 'practice-operator';
  const accountId = 'c638274b-b9f5-4db4-bf32-41aab5e71068';
  const replacementId = '9db28567-d65a-4015-9d26-eef8ce580703';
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
    auth.loginDemo({ accountId, username: name, role: 'STAFF' }, 'generation');
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    access = TestBed.inject(PracticeAccess);
  });

  afterEach(() => {
    sessionStorage.removeItem('catworld.auth.expected-account');
    sessionStorage.removeItem('catworld.practice.run.account.' + accountId);
    sessionStorage.removeItem('catworld.practice.attempt.account.' + accountId);
    localStorage.removeItem('catworld.practice.account.' + accountId);
    localStorage.removeItem('catworld.practice.' + name);
    backend.verify();
  });

  it('resolves an interrupted deep link before activating a real page, without allocating on offer', async () => {
    TestBed.inject(PracticeHistory).save(accountId, {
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

  it('keeps an interrupted exercise out of real work even when practice is disabled', async () => {
    TestBed.inject(PracticeHistory).save(accountId, {
      scope: 'full',
      episode: 'first-reservation',
      pending: 'create-cat',
      referenceDate: '2026-12-18',
    });

    const route = access.resolve('/calendar');
    backend.expectOne(base + '/status').flush({ enabled: false });

    expect((await route).toString()).toBe('/practice');
    expect(await access.resolve('/practice')).toBe(true);
    expect(access.enabled()).toBe(false);
    backend.expectNone(bookings);
  });

  it('keeps Help progress for the same account and offers a fresh invitation after name reuse', async () => {
    TestBed.inject(I18nService).language.set('es');
    const history = TestBed.inject(PracticeHistory);
    history.save(accountId, {
      scope: 'full',
      episode: 'first-price-agreement',
      pending: 'confirm-first-agreement',
      referenceDate: '2026-12-18',
    });
    history.pause(accountId);
    history.save(accountId, {
      scope: 'accounts',
      episode: 'access-levels',
      pending: 'inspect-account-access',
      referenceDate: '2026-12-18',
    });
    history.pause(accountId);

    const returning = access.resolve('/calendar');
    backend.expectOne(base + '/status').flush({ enabled: true });
    expect(await returning).toBe(true);
    await vi.waitFor(() => {
      expect(access.tasks()).toEqual([
        { scope: 'full', title: 'Consultá la tarifa que corresponde' },
      ]);
    });

    localStorage.setItem(
      'catworld.practice.' + name,
      JSON.stringify({ version: 1, status: 'declined' }),
    );
    auth.loginDemo({ accountId: replacementId, username: name, role: 'STAFF' }, 'generation');
    const replacement = access.resolve('/calendar');
    backend.expectOne(base + '/status').flush({ enabled: true });
    expect((await replacement).toString()).toBe('/practice');
    expect(access.tasks()).toEqual([]);
    expect(history.read(accountId)).toBe('ordinary');
  });

  it('waits for the parked editor and any outstanding save before leaving for practice', async () => {
    const router = TestBed.inject(Router);
    vi.spyOn(router, 'url', 'get').mockReturnValue('/cat-intake?reviewId=one');
    const navigation = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(false);
    access.enabled.set(true);

    const review = API_BASE_URL + '/cat-intake/review/one';
    const photo = http.get(review + '/photos/evidence').subscribe();
    const reading = backend.expectOne(review + '/photos/evidence');
    access.open('full');
    expect(navigation).not.toHaveBeenCalled();
    http.post(review + '/approve', {}).subscribe({ error: () => {} });
    const saving = backend.expectOne(review + '/approve');
    photo.unsubscribe();
    expect(reading.cancelled).toBe(true);
    access.open('full');
    expect(navigation).not.toHaveBeenCalled();
    saving.flush({}, { status: 409, statusText: 'Conflict' });
    access.open('full');
    expect(navigation).toHaveBeenCalledWith('/practice');
  });

  it('cancels stale work in both directions and requires both markers for the active account', async () => {
    http.get(bookings).subscribe();
    const ordinary = backend.expectOne(bookings);
    access.enter();
    expect(ordinary.cancelled).toBe(true);
    const opening = access.allocate(accountId);
    backend.expectOne(base + '/runs').flush({ handle: 'one' });
    await opening;
    http.get(bookings).subscribe();
    const reading = backend.expectOne(bookings + '?practice=true');
    expect(reading.request.headers.get(header)).toBe('one');
    const release = access.release(accountId);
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

  it.each(['cancelled', 'failed', 'redirected'])(
    'keeps the active run when the exit navigation is %s',
    async (result) => {
      const router = TestBed.inject(Router);
      vi.spyOn(router, 'url', 'get').mockReturnValue('/cats');
      const navigation = vi.spyOn(router, 'navigateByUrl');
      if (result === 'failed') navigation.mockRejectedValue(new Error('Navigation failed'));
      else navigation.mockResolvedValue(result === 'redirected');

      access.enter();
      const opening = access.allocate(accountId);
      backend.expectOne(base + '/runs').flush({ handle: 'one' });
      await opening;

      expect(await access.returnToLanding()).toBe(false);
      expect(access.returning()).toBe(false);
      expect(access.active()).toBe(true);
      expect(access.current).toMatchObject({ handle: 'one' });
      backend.expectNone(base + '/runs/current');
    },
  );

  it('keeps the active form and its parent draft through a blocked history change', async () => {
    const user = { accountId, username: name, role: 'STAFF' as const };
    const state = { user, csrfToken: 'staff-token', idleRemainingMillis: 0 };
    auth.login(user, state.csrfToken, state);
    const router = TestBed.inject(Router);
    router.resetConfig([
      {
        path: '',
        canActivateChild: [practiceGuard],
        children: ['owners', 'login'].map((path) => ({ path, children: [] })),
      },
    ]);
    vi.spyOn(access, 'resolve').mockResolvedValue(true);
    const flow = TestBed.inject(CreationFlowService);
    const booking = flow.start('stay');
    expect(await router.navigateByUrl('/owners')).toBe(false);
    expect(await router.navigateByUrl('/login')).toBe(false);
    expect(flow.has(booking)).toBe(true);

    auth.idle.update({ ...state, idleRemainingMillis: 3_600_000 });
    expect(await router.navigateByUrl('/owners')).toBe(true);
    expect(flow.has(booking)).toBe(false);
  });

  it('keeps the ordinary tab but interrupts the practice bound to an expired staff session', async () => {
    const expected = { accountId, username: name, role: 'STAFF' as const };
    auth.login(expected, 'staff-token', {
      user: expected,
      csrfToken: 'staff-token',
      idleRemainingMillis: 0,
    });
    const original = auth.authenticated();
    access.enter();
    const opening = access.allocate(accountId);
    backend.expectOne(base + '/runs').flush({ handle: 'one' });
    await opening;
    const check = auth.revalidate();
    backend.expectOne(API_BASE_URL + '/auth/session').flush({ user: null, csrfToken: 'guest' });
    await check;
    expect(auth.authenticated()).toBe(original);
    expect(access.interrupted()).toBe(true);
    await expect(firstValueFrom(http.post(bookings, {}))).rejects.toMatchObject({ status: 410 });
    await access.release(accountId);
    backend.expectNone(base + '/runs/current');
  });

  it('blocks subsequent saves after an expired run instead of retrying against the ordinary database', async () => {
    access.enter();
    const opening = access.allocate(accountId);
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

  it('resumes the same allocation after a reload before its first response', async () => {
    access.enter();
    const interrupted = access.allocate(accountId);
    const first = backend.expectOne(base + '/runs');
    const { attemptId } = first.request.body;
    expect(attemptId).toBeTruthy();
    expect(first.request.headers.has(header)).toBe(false);
    const lostResponse = expect(interrupted).rejects.toMatchObject({ status: 0 });
    first.error(new ProgressEvent('error'));
    await lostResponse;

    const reloaded = TestBed.runInInjectionContext(() => new PracticeAccess());
    reloaded.enter();
    const resumed = reloaded.allocate(accountId);
    const retry = backend.expectOne(base + '/runs');
    expect(retry.request.body).toEqual({ attemptId });
    expect(retry.request.headers.has(header)).toBe(false);
    retry.flush({ handle: 'recovered' });
    await resumed;

    const released = reloaded.release(accountId);
    const discard = backend.expectOne(base + '/runs/current');
    expect(discard.request.headers.get(header)).toBe('recovered');
    discard.flush(null);
    await released;
  });

  it('discards a late allocation when leaving during preparation even if another run has begun', async () => {
    access.enter();
    const late = access.allocate(accountId);
    const first = backend.expectOne(base + '/runs');
    const released = access.release(accountId);
    const cancellation = backend.expectOne(base + '/runs/current');
    expect(cancellation.request.method).toBe('DELETE');
    expect(cancellation.request.body).toEqual(first.request.body);
    expect(cancellation.request.headers.has(header)).toBe(false);
    await released;
    access.reset();
    access.enter();
    const fresh = access.allocate(accountId);
    const second = backend.expectOne(base + '/runs');
    expect(second.request.body.attemptId).not.toBe(first.request.body.attemptId);
    second.flush({ handle: 'two' });
    await fresh;
    first.flush({ handle: 'one' });
    await expect(late).rejects.toThrow();
    cancellation.flush(null);
    const deletion = backend.expectOne(base + '/runs/current');
    expect(deletion.request.headers.get(header)).toBe('one');
    deletion.flush(null);
    expect(access.current).toMatchObject({ handle: 'two' });
  });
});
