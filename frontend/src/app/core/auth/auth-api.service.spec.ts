import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { API_BASE_URL } from '../config/api.config';

import { AuthApiService } from './auth-api.service';

describe('AuthApiService', () => {
  let service: AuthApiService;
  let httpTestingController: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    service = TestBed.inject(AuthApiService);
    httpTestingController = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTestingController.verify();
    TestBed.resetTestingModule();
  });

  it('submits the staff credentials as JSON with the current CSRF token', () => {
    const body = { username: 'admin', password: 'secret', rememberMe: false };
    const user = { accountId: 'admin', username: 'admin', role: 'ADMIN' };
    let response: unknown;
    service.createSession(body, 'anonymous-csrf').subscribe((session) => (response = session));
    const request = httpTestingController.expectOne(`${API_BASE_URL}/auth/session`);
    expect(request.request.method).toBe('POST');
    expect(request.request.headers.has('Authorization')).toBe(false);
    expect(request.request.headers.get('X-CSRF-TOKEN')).toBe('anonymous-csrf');
    expect(request.request.body).toEqual(body);

    request.flush({ user, csrfToken: 'staff-csrf' });
    expect(response).toEqual({ user, csrfToken: 'staff-csrf' });
  });

  it('exchanges the public demo marker for a generation tied to the demo session', () => {
    const user = { accountId: 'demo', username: 'demo', role: 'ADMIN' };
    let result: unknown;
    service.loginDemo().subscribe((session) => (result = session));

    const request = httpTestingController.expectOne(`${API_BASE_URL}/auth/login`);
    expect(request.request.method).toBe('POST');
    expect(request.request.headers.get('Authorization')).toBe('Demo');
    expect(request.request.body).toBeNull();

    request.flush(user, { headers: { 'X-CatWorld-Demo-Generation': 'generation-1' } });
    expect(result).toEqual({ user, generation: 'generation-1' });
  });
});
