import { Routes } from '@angular/router';

export const TASKS_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./task-list/task-list').then((m) => m.TaskList),
  },
  {
    path: 'new',
    loadComponent: () =>
      import('./task-editor/task-editor').then((m) => m.TaskEditor),
  },
  {
    path: ':id/edit',
    loadComponent: () =>
      import('./task-editor/task-editor').then((m) => m.TaskEditor),
  },
  {
    path: ':id',
    loadComponent: () =>
      import('./task-detail/task-detail').then((m) => m.TaskDetail),
  },
];
