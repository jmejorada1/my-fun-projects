import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { AuthService } from './auth.service';

/** The diary's one domain. Every posts endpoint is scoped by it. */
export const DIARY_DOMAIN = 'diary/cya';

/** Adds X-Domain to every request, and X-User-Id once someone is logged in. */
export const diaryHeadersInterceptor: HttpInterceptorFn = (req, next) => {
  const user = inject(AuthService).currentUser();
  const headers: Record<string, string> = { 'X-Domain': DIARY_DOMAIN };
  if (user) {
    headers['X-User-Id'] = String(user.id);
  }
  return next(req.clone({ setHeaders: headers }));
};
