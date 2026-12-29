import { HttpErrorResponse, HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { finalize, tap } from 'rxjs';
import { environment } from '@env/environment';

@Injectable({ providedIn: 'root' })
export class RequestActivity {
  private readonly pending = signal(0);
  readonly busy = computed(() => this.pending() > 0);
  start() {
    this.pending.update((count) => count + 1);
  }
  finish() {
    this.pending.update((count) => count - 1);
  }
}

const messages: Record<string, string> = {
  'POST /login': 'Signed in.',
  'POST /logout': 'Signed out.',
  'POST /projects': 'Project created.',
  'PUT /projects/:id': 'Project updated.',
  'DELETE /projects/:id': 'Project deleted.',
  'POST /tasks': 'Task created.',
  'PUT /tasks/:id': 'Task updated.',
  'DELETE /tasks/:id': 'Task deleted.',
  'POST /tasks/:id/assign': 'Task assigned.',
  'PATCH /tasks/:id/status': 'Task status updated.',
  'POST /tasks/:id/comments': 'Comment posted.',
  'DELETE /comments/:id': 'Comment deleted.',
  'POST /tasks/:id/attachments': 'File uploaded.',
  'DELETE /attachments/:id': 'Attachment deleted.',
};

function failureMessage(status: number, path: string) {
  if (status === 0) return 'Cannot reach the server. Check your connection.';
  if (status === 401 && path !== '/login') return 'Session expired. Please sign in again.';
  if (status === 403) return 'You do not have permission to do that.';
  if (status === 429) return 'Too many requests. Please try again later.';
  if (status >= 500) return 'Server error. Please try again later.';
  return null;
}

export const feedbackInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(environment.apiUrl + '/')) return next(req);
  const activity = inject(RequestActivity);
  const snack = inject(MatSnackBar);
  const path = req.url.slice(environment.apiUrl.length).split('?')[0];
  const route = path.replace(/\/\d+(?=\/|$)/g, '/:id');
  activity.start();
  return next(req).pipe(
    tap({
      next: (event) => {
        if (!(event instanceof HttpResponse)) return;
        const message = messages[req.method + ' ' + route];
        if (message) snack.open(message, 'Dismiss', { duration: 3500 });
      },
      error: (error: HttpErrorResponse) => {
        const message = failureMessage(error.status, path);
        if (message) snack.open(message, 'Dismiss', { duration: 6000 });
      },
    }),
    finalize(() => activity.finish()),
  );
};
