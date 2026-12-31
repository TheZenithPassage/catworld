import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { API_BASE_URL } from '../../../core/config/api.config';
import { I18nService } from '../../../core/i18n/i18n.service';
import { PracticeAccess, practiceGuard } from '../../../core/practice/practice-access';
import { PracticeHistory } from '../../../core/practice/practice-history';
import { PracticeLanding, PracticePage } from './practice-page';

@Component({ template: 'Ordinary calendar' })
class OrdinaryCalendar {}

describe('Reload during the first practice preparation', () => {
  const accountId = 'c638274b-b9f5-4db4-bf32-41aab5e71068';
  const base = API_BASE_URL + '/practice';
  const historyKey = 'catworld.practice.account.' + accountId;
  const prototype = HTMLDialogElement.prototype;
  const nativeDialog = typeof prototype.showModal === 'function';

  beforeAll(() => {
    if (!nativeDialog) {
      Object.defineProperties(prototype, {
        showModal: {
          configurable: true,
          value: function (this: HTMLDialogElement) {
            this.open = true;
          },
        },
        close: {
          configurable: true,
          value: function (this: HTMLDialogElement) {
            this.open = false;
          },
        },
      });
    }
  });

  afterAll(() => {
    if (!nativeDialog) {
      Reflect.deleteProperty(prototype, 'showModal');
      Reflect.deleteProperty(prototype, 'close');
    }
  });

  afterEach(() => {
    localStorage.removeItem(historyKey);
    sessionStorage.removeItem('catworld.auth.expected-account');
    sessionStorage.removeItem(historyKey + '.preparing');
    sessionStorage.removeItem('catworld.practice.attempt.account.' + accountId);
  });

  function configureApp() {
    TestBed.configureTestingModule({
      providers: [
        PracticeAccess,
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          {
            path: '',
            canActivateChild: [practiceGuard],
            children: [
              { path: 'practice', component: PracticeLanding },
              { path: 'calendar', component: OrdinaryCalendar },
            ],
          },
        ]),
      ],
    });
    TestBed.inject(I18nService).language.set('es');
    return TestBed.inject(HttpTestingController);
  }

  async function restoreSession(backend: HttpTestingController) {
    await vi.waitFor(() =>
      backend.expectOne(API_BASE_URL + '/auth/session').flush({
        user: { accountId, username: 'operator', role: 'STAFF' },
        csrfToken: 'session-csrf',
      }),
    );
    await vi.waitFor(() => backend.expectOne(base + '/status').flush({ enabled: true }));
  }

  it.each([
    ['declined', 'quote'],
    ['earlier progress', 'task:create-quote'],
  ] as const)('restores a Help entry with %s and waits for the decision', async (prior, scope) => {
    const backend = configureApp();
    const initial = await RouterTestingHarness.create();
    const history = TestBed.inject(PracticeHistory);
    const previous = {
      scope: 'calendar' as const,
      episode: 'first-reservation',
      pending: 'create-cat',
      referenceDate: '2026-12-18',
    };
    history.save(accountId, 'declined');
    const ordinary = initial.navigateByUrl('/calendar', OrdinaryCalendar);
    await restoreSession(backend);
    await ordinary;
    if (prior === 'earlier progress') history.save(accountId, previous);
    TestBed.inject(PracticeAccess).open(scope);
    const preparation = await vi.waitFor(() => backend.expectOne(base + '/runs'));
    const body = preparation.request.body;
    expect(body.attemptId).toBeTruthy();
    preparation.error(new ProgressEvent('error'));
    backend.verify();
    initial.fixture.destroy();
    TestBed.resetTestingModule();

    const reloadedBackend = configureApp();
    const reloaded = await RouterTestingHarness.create();
    const navigation = reloaded.navigateByUrl('/calendar', PracticeLanding);
    await restoreSession(reloadedBackend);
    await navigation;
    expect(TestBed.inject(Router).url).toBe('/practice');
    expect(reloaded.routeNativeElement?.textContent).toContain('Continuar la práctica');
    expect(TestBed.inject(PracticeAccess).recovery?.scope).toBe(scope);
    reloadedBackend.expectNone(base + '/runs');
    if (prior === 'earlier progress')
      expect(TestBed.inject(PracticeHistory).read(accountId)).toEqual(previous);

    const page = reloaded.routeDebugElement!.query(By.directive(PracticePage)).componentInstance;
    void page.resume();
    const next = reloadedBackend.expectOne(base + '/runs');
    expect(next.request.body).toEqual(body);
    next.error(new ProgressEvent('error'));
    await page.finish('exited');
    const release = reloadedBackend.expectOne(base + '/runs/current');
    expect(release.request.body).toEqual(body);
    release.flush(null);
    await vi.waitFor(() => expect(TestBed.inject(Router).url).toBe('/calendar'));
    expect(TestBed.inject(PracticeHistory).preparation(accountId)).toBeNull();
    expect(TestBed.inject(PracticeAccess).hint()).toBe(false);
    reloadedBackend.verify();
  });

  it('offers a return to work when a saved practice requires a role the account no longer has', async () => {
    const backend = configureApp();
    const history = TestBed.inject(PracticeHistory);
    const saved = {
      scope: 'accounts' as const,
      episode: 'access-levels',
      pending: 'inspect-account-access',
      referenceDate: '2026-12-18',
    };
    history.save(accountId, saved);
    history.rememberPreparation(accountId, {
      scope: saved.scope,
      resume: true,
      afterCalendar: false,
      replay: true,
    });
    const reloaded = await RouterTestingHarness.create();
    const navigation = reloaded.navigateByUrl('/calendar', PracticeLanding);
    await restoreSession(backend);
    await navigation;

    expect(reloaded.routeNativeElement?.textContent).toContain(
      'Este ejercicio requiere permisos de administrador.',
    );
    const actions = Array.from(reloaded.routeNativeElement!.querySelectorAll('dialog button'));
    expect(actions.map((button) => button.textContent?.trim())).toEqual(['Volver a mi trabajo']);
    backend.expectNone(base + '/runs');
    (actions[0] as HTMLElement).click();

    await vi.waitFor(() => expect(TestBed.inject(Router).url).toBe('/calendar'));
    expect(history.saved(accountId, 'accounts')).toEqual(saved);
    expect(history.completed(accountId, 'accounts')).toBe(false);
    backend.verify();
  });
});
