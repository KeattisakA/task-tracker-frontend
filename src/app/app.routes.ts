import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './core/auth/auth.guard';
import { MainLayout } from './core/layout/main-layout/main-layout';
import { Login } from './features/login/login';
import { NotFound } from './features/not-found/not-found';

export const routes: Routes = [
  { path: '', redirectTo: 'tasks', pathMatch: 'full' },
  {
    path: '',
    component: MainLayout,
    children: [
      {
        path: 'tasks',
        canActivate: [authGuard],
        loadChildren: () =>
          import('./features/tasks/tasks.routes').then((m) => m.TASKS_ROUTES),
      },
      {
        path: 'projects',
        canActivate: [authGuard],
        loadChildren: () =>
          import('./features/projects/projects.routes').then(
            (m) => m.PROJECTS_ROUTES,
          ),
      },
      {
        path: 'login',
        canActivate: [guestGuard],
        component: Login,
      },
      {
        path: '**',
        component: NotFound,
      },
    ],
  },
];
