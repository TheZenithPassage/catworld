import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, EMPTY, filter, from, switchMap, throwError } from 'rxjs';

import { API_BASE_URL } from '../config/api.config';
import { I18nService } from '../i18n/i18n.service';
import { ACCOUNT_DELETION_FORBIDDEN_REASON } from './auth-redirect-reason';
import {
  DEMO_LOGIN_URL,
  STAFF_PASSWORD_URL,
  STAFF_RECOVERY_REQUEST_URL,
  STAFF_RECOVERY_RESET_URL,
  STAFF_RECOVERY_VERIFY_URL,
  STAFF_SESSION_URL,
} from './auth-api.service';
import { AuthSessionService } from './auth-session.service';
import {
  CSRF_HEADER,
  CSRF_INVALID,
  DEMO_GENERATION_HEADER,
  STAFF_ACCOUNT_HEADER,
} from './auth.model';
import { BACKGROUND_HEADER, BACKGROUND_READ } from './background-read';
import { DEMO_RESET_URL, DEMO_STATUS_URL } from './demo-api.service';

const ACCOUNT_MANAGEMENT_URL = `${API_BASE_URL}/users`;
// Session operations attach their own headers and reconcile after releasing the session lock.
const AUTH_MANAGED_URLS = [
  DEMO_LOGIN_URL,
  STAFF_SESSION_URL,
  STAFF_PASSWORD_URL,
  STAFF_RECOVERY_REQUEST_URL,
  STAFF_RECOVERY_RESET_URL,
  STAFF_RECOVERY_VERIFY_URL,
  DEMO_STATUS_URL,
  DEMO_RESET_URL,
];

export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const path = request.url.split(/[?#]/, 1)[0];
  if (!path.startsWith(`${API_BASE_URL}/`) || AUTH_MANAGED_URLS.includes(path))
    return next(request);

  const auth = inject(AuthSessionService);
  const session = auth.authenticated();
  // A request made by a component effect must not subscribe that effect to
  // the warning. Reloading its record would count as fresh staff activity.
  if (!session || untracked(() => auth.idle.locked())) {
    return throwError(() => new HttpErrorResponse({ status: 401, url: request.url }));
  }

  if (session.demoGeneration && session.authorizationHeader) {
    const router = inject(Router);
    const browserWindow = inject(DOCUMENT).defaultView;
    const i18n = inject(I18nService);
    const hasAuthorization = request.headers.has('Authorization');
    const authenticatedRequest = hasAuthorization
      ? request
      : request.clone({
          setHeaders: {
            Authorization: session.authorizationHeader,
            [DEMO_GENERATION_HEADER]: session.demoGeneration,
          },
        });

    return next(authenticatedRequest).pipe(
      filter(() => auth.authenticated() === session),
      catchError((error: unknown) => {
        if (auth.authenticated() !== session) return EMPTY;
        if (error instanceof HttpErrorResponse) {
          if (
            !hasAuthorization &&
            error.status === 409 &&
            error.error?.error === 'DEMO_RELOAD_REQUIRED' &&
            browserWindow?.confirm(i18n.text().auth.demo.reloadRequired)
          ) {
            browserWindow.location.reload();
          }

          const accountRequest =
            path === ACCOUNT_MANAGEMENT_URL || path.startsWith(ACCOUNT_MANAGEMENT_URL + '/');
          if (error.status === 401 || (error.status === 403 && accountRequest)) {
            auth.logout();
            void router.navigate(['/login'], {
              queryParams: {
                returnUrl: router.url,
                ...(error.status === 403 && request.method === 'DELETE'
                  ? { reason: ACCOUNT_DELETION_FORBIDDEN_REASON }
                  : {}),
              },
            });
          }
        }
        return throwError(() => error);
      }),
    );
  }

  const csrfToken = auth.getCsrfToken();
  const isMutation = !['GET', 'HEAD', 'OPTIONS'].includes(request.method);
  const background = !isMutation && request.context.get(BACKGROUND_READ);
  const document = inject(DOCUMENT);
  if (isMutation) auth.retryMutation.set(false);
  return next(
    request.clone({
      setHeaders: {
        [STAFF_ACCOUNT_HEADER]: session.accountId,
        ...(csrfToken && isMutation ? { [CSRF_HEADER]: csrfToken } : {}),
        ...(background ? { [BACKGROUND_HEADER]: 'true' } : {}),
      },
    }),
  ).pipe(
    filter(() => auth.authenticated() === session),
    catchError((error: unknown) => {
      if (auth.authenticated() !== session) return EMPTY;
      if (
        !background &&
        document.visibilityState !== 'hidden' &&
        error instanceof HttpErrorResponse &&
        (error.status === 401 || (error.status === 403 && error.error?.error === CSRF_INVALID))
      ) {
        return from(auth.revalidate()).pipe(
          switchMap((confirmed) => {
            const current = auth.authenticated();
            if (current && current !== session) return EMPTY;
            if (confirmed && current === session && isMutation) {
              auth.retryMutation.set(true);
            }
            return throwError(() => error);
          }),
        );
      }
      return throwError(() => error);
    }),
  );
};
