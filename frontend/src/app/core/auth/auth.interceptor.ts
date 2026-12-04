import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { AuthService } from './auth.service';

const AUTH_CREDENTIAL_PATHS = ['/auth/login', '/auth/register', '/auth/change-password'];

function isAuthCredentialRequest(url: string): boolean {
  return AUTH_CREDENTIAL_PATHS.some((path) => url.includes(path));
}

/** Attaches the session's JWT to outgoing API requests and clears stale sessions on 401. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const token = auth.token();
  const authReq =
    !token || req.headers.has('Authorization')
      ? req
      : req.clone({ setHeaders: { Authorization: `Bearer ${token}` } });

  return next(authReq).pipe(
    catchError((err: unknown) => {
      if (
        err instanceof HttpErrorResponse &&
        err.status === 401 &&
        !isAuthCredentialRequest(req.url) &&
        auth.isAuthenticated()
      ) {
        auth.logout('/login');
      }
      return throwError(() => err);
    }),
  );
};
