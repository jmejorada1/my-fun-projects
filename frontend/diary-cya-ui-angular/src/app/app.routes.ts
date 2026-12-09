import { Routes } from '@angular/router';
import { authGuard } from './core/auth.guard';

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('./features/login/login.component').then((m) => m.LoginComponent),
  },
  {
    path: '',
    loadComponent: () =>
      import('./features/timeline/timeline.component').then((m) => m.TimelineComponent),
    canActivate: [authGuard],
  },
  {
    path: 'entries/new',
    loadComponent: () =>
      import('./features/log-entry/log-entry.component').then((m) => m.LogEntryComponent),
    canActivate: [authGuard],
  },
  { path: '**', redirectTo: '' },
];
