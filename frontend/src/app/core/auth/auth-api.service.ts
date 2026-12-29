import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

import { API_BASE_URL } from '../config/api.config';
import {
  AuthUser,
  basicAuthorization,
  CSRF_HEADER,
  DEMO_AUTHORIZATION,
  DEMO_GENERATION_HEADER,
  LoginRequest,
  PasswordChangeRequest,
  RecoveryEmailState,
  STAFF_ACCOUNT_HEADER,
  StaffLoginRequest,
  StaffSessionResponse,
} from './auth.model';

export const STAFF_SESSION_URL = `${API_BASE_URL}/auth/session`;
export const STAFF_PASSWORD_URL = `${STAFF_SESSION_URL}/password`;
const STAFF_RECOVERY_EMAIL_URL = `${STAFF_SESSION_URL}/recovery-email`;
export const STAFF_RECOVERY_VERIFY_URL = `${API_BASE_URL}/auth/recovery-email/verify`;
export const STAFF_RECOVERY_REQUEST_URL = `${API_BASE_URL}/auth/password-recovery/request`;
export const STAFF_RECOVERY_RESET_URL = `${API_BASE_URL}/auth/password-recovery/reset`;
export const DEMO_LOGIN_URL = `${API_BASE_URL}/auth/login`;
const SESSION_TIMEOUT_MS = 10_000;

@Injectable({
  providedIn: 'root',
})
export class AuthApiService {
  private readonly http = inject(HttpClient);
  getSession(): Observable<StaffSessionResponse> {
    return this.http.get<StaffSessionResponse>(STAFF_SESSION_URL, {
      timeout: SESSION_TIMEOUT_MS,
    });
  }

  createSession(request: StaffLoginRequest, csrfToken: string): Observable<StaffSessionResponse> {
    return this.http.post<StaffSessionResponse>(STAFF_SESSION_URL, request, {
      headers: { [CSRF_HEADER]: csrfToken },
      timeout: SESSION_TIMEOUT_MS,
    });
  }

  recordActivity(accountId: string, csrfToken: string): Observable<StaffSessionResponse> {
    return this.http.put<StaffSessionResponse>(STAFF_SESSION_URL, null, {
      headers: { [STAFF_ACCOUNT_HEADER]: accountId, [CSRF_HEADER]: csrfToken },
      timeout: SESSION_TIMEOUT_MS,
    });
  }

  deleteSession(accountId: string, csrfToken: string): Observable<void> {
    return this.http.delete<void>(STAFF_SESSION_URL, {
      headers: { [STAFF_ACCOUNT_HEADER]: accountId, [CSRF_HEADER]: csrfToken },
      timeout: SESSION_TIMEOUT_MS,
    });
  }

  changePassword(
    request: PasswordChangeRequest,
    accountId: string,
    csrfToken: string,
  ): Observable<void> {
    return this.http.post<void>(STAFF_PASSWORD_URL, request, {
      headers: { [STAFF_ACCOUNT_HEADER]: accountId, [CSRF_HEADER]: csrfToken },
      timeout: SESSION_TIMEOUT_MS,
    });
  }

  getRecoveryEmail(): Observable<RecoveryEmailState> {
    return this.http.get<RecoveryEmailState>(STAFF_RECOVERY_EMAIL_URL, {
      timeout: SESSION_TIMEOUT_MS,
    });
  }

  requestRecoveryEmail(
    email: string,
    currentPassword: string,
    language: string,
  ): Observable<RecoveryEmailState> {
    return this.http.post<RecoveryEmailState>(
      STAFF_RECOVERY_EMAIL_URL,
      { email, currentPassword, language },
      {
        timeout: SESSION_TIMEOUT_MS,
      },
    );
  }

  verifyRecoveryEmail(token: string): Observable<void> {
    return this.http.post<void>(
      STAFF_RECOVERY_VERIFY_URL,
      { token },
      { timeout: SESSION_TIMEOUT_MS },
    );
  }

  requestPasswordReset(username: string, language: string): Observable<void> {
    return this.http.post<void>(
      STAFF_RECOVERY_REQUEST_URL,
      { username, language },
      { timeout: SESSION_TIMEOUT_MS },
    );
  }

  resetPassword(token: string, password: string, confirmation: string): Observable<void> {
    return this.http.post<void>(
      STAFF_RECOVERY_RESET_URL,
      { token, password, confirmation },
      { timeout: SESSION_TIMEOUT_MS },
    );
  }

  loginDemo(credentials?: LoginRequest): Observable<{ user: AuthUser; generation: string }> {
    return this.http
      .post<AuthUser>(DEMO_LOGIN_URL, null, {
        headers: {
          Authorization: credentials ? basicAuthorization(credentials) : DEMO_AUTHORIZATION,
        },
        observe: 'response',
      })
      .pipe(
        map(({ body: user, headers }) => {
          const generation = headers.get(DEMO_GENERATION_HEADER);
          if (!user || !generation) {
            throw new Error('Demo login response is missing the user or generation');
          }
          return { user, generation };
        }),
      );
  }
}
