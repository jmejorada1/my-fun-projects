import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';

/** Sends anyone not logged in to /login. */
export const authGuard: CanActivateFn = () =>
  inject(AuthService).currentUser() ? true : inject(Router).parseUrl('/login');
