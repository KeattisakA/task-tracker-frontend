import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { Observable, map, tap } from 'rxjs';
import { AuthService, AuthUser } from '../../core/auth/auth.service';
import {
  CreateTaskPayload,
  Task,
  TaskStatus,
  UpdateTaskPayload,
} from '../../shared/models/task';

interface ApiTask {
  id: number | string;
  project_id?: number;
  assignee_id?: number | null;
  title: string;
  description?: string | null;
  status: TaskStatus;
  due_date?: string | null;
  create_at?: string;
  assignee?: { id?: number; name: string } | null;
  project?: {
    id: number;
    name: string;
    owner?: { id: number; name: string } | null;
  } | null;
}

@Injectable({ providedIn: 'root' })
export class TaskStore {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  private readonly _tasks = signal<Task[]>([]);
  private readonly _users = signal<AuthUser[]>([]);
  private readonly _loading = signal(false);
  private readonly _error = signal<string | null>(null);

  readonly tasks = this._tasks.asReadonly();
  readonly users = this._users.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();

  readonly doneCount = computed(
    () => this._tasks().filter((t) => t.status === 'done').length,
  );

  constructor() {
    effect(() => {
      if (!this.auth.isAuthenticated()) {
        this.clear();
      }
    });
  }

  clear(): void {
    this._tasks.set([]);
    this._users.set([]);
    this._error.set(null);
    this._loading.set(false);
  }

  loadTasks(): void {
    this._loading.set(true);
    this._error.set(null);

    this.http
      .get<{ data: ApiTask[] }>('/api/tasks')
      .pipe(map((res) => res.data.map((raw) => this.mapTask(raw))))
      .subscribe({
        next: (tasks) => {
          this._tasks.set(tasks);
          this._loading.set(false);
        },
        error: (err: HttpErrorResponse) => {
          this._error.set(err.error?.message ?? 'Failed to load tasks');
          this._loading.set(false);
        },
      });
  }

  loadUsers(): void {
    this.http
      .get<{ data: AuthUser[] }>('/api/users')
      .pipe(map((res) => res.data))
      .subscribe({
        next: (users) => this._users.set(users),
        error: () => this._users.set([]),
      });
  }

  getById(id: string) {
    return this._tasks().find((t) => t.id === id);
  }

  loadTaskById(id: string): Observable<Task> {
    return this.http.get<{ data: ApiTask }>(`/api/tasks/${id}`).pipe(
      map((res) => this.mapTask(res.data)),
      tap((fresh) => {
        this._tasks.update((list) =>
          list.some((t) => t.id === id)
            ? list.map((t) => (t.id === id ? fresh : t))
            : [fresh, ...list],
        );
      }),
    );
  }

  createTask(payload: CreateTaskPayload): Observable<Task> {
    return this.http.post<ApiTask>('/api/tasks', payload).pipe(
      map((raw) => this.mapTask(raw)),
      tap((created) => {
        this._tasks.update((list) => [created, ...list]);
      }),
    );
  }

  updateTask(id: string, payload: UpdateTaskPayload): Observable<Task> {
    return this.http.put<ApiTask>(`/api/tasks/${id}`, payload).pipe(
      map((raw) => this.mapTask(raw)),
      tap((updated) => {
        this._tasks.update((list) =>
          list.map((t) => (t.id === id ? updated : t)),
        );
      }),
    );
  }

  assignTask(id: string, assigneeId: number): Observable<Task> {
    return this.http
      .post<{ data: ApiTask }>(`/api/tasks/${id}/assign`, {
        assignee_id: assigneeId,
      })
      .pipe(
        map((res) => this.mapTask(res.data)),
        tap((updated) => {
          this._tasks.update((list) =>
            list.map((t) => (t.id === id ? updated : t)),
          );
        }),
      );
  }

  deleteTask(id: string): Observable<unknown> {
    return this.http.delete(`/api/tasks/${id}`).pipe(
      tap(() => {
        this._tasks.update((list) => list.filter((t) => t.id !== id));
      }),
    );
  }

  updateStatus(id: string, status: TaskStatus): void {
    this._error.set(null);

    this.http
      .patch<{ data: ApiTask }>(`/api/tasks/${id}/status`, { status })
      .pipe(map((res) => this.mapTask(res.data)))
      .subscribe({
        next: (updated) => {
          this._tasks.update((list) =>
            list.map((t) => (t.id === id ? { ...t, status: updated.status } : t)),
          );
        },
        error: (err: HttpErrorResponse) => {
          this._error.set(
            err.error?.message ?? 'You are not allowed to update this task',
          );
        },
      });
  }

  private mapTask(raw: ApiTask): Task {
    return {
      id: String(raw.id),
      projectId: raw.project?.id ?? raw.project_id,
      projectOwnerId: raw.project?.owner?.id ?? null,
      assigneeId: raw.assignee?.id ?? raw.assignee_id ?? null,
      title: raw.title,
      description: raw.description ?? '',
      status: raw.status,
      assignee: raw.assignee?.name ?? 'Unassigned',
      dueDate: raw.due_date ?? '-',
      project:
        raw.project?.name ??
        (raw.project_id ? `Project #${raw.project_id}` : 'General'),
    };
  }
}
