import { Routes } from '@angular/router';
import { numericIdGuard } from '../../core/numeric-id.guard';

export const PROJECTS_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./project-list/project-list').then((m) => m.ProjectList),
  },
  {
    path: ':id',
    canMatch: [numericIdGuard],
    loadComponent: () =>
      import('./project-detail/project-detail').then((m) => m.ProjectDetail),
  },
];
