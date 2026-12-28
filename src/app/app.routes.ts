import { Routes } from '@angular/router';
import { authGuard, guestGuard } from '@core/auth/auth.guard';

export const routes: Routes = [
  { path: '', redirectTo: 'tasks', pathMatch: 'full' },
  {
    path: '',
    loadComponent: () => import('@core/layout/main-layout/main-layout').then((m) => m.MainLayout),
    children: [
      {
        path: 'tasks',
        canActivate: [authGuard],
        loadChildren: () => import('@features/tasks/tasks.routes').then((m) => m.TASKS_ROUTES),
      },
      {
        path: 'projects',
        canActivate: [authGuard],
        loadChildren: () =>
          import('@features/projects/projects.routes').then((m) => m.PROJECTS_ROUTES),
      },
      {
        path: 'login',
        canActivate: [guestGuard],
        loadComponent: () => import('@features/login/login').then((m) => m.Login),
      },
      {
        path: 'register',
        canActivate: [guestGuard],
        loadComponent: () => import('@features/register/register').then((m) => m.Register),
      },
      {
        path: '**',
        loadComponent: () => import('@features/not-found/not-found').then((m) => m.NotFound),
      },
    ],
  },
];
