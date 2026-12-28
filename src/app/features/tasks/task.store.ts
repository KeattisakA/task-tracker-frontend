import { TaskProgress } from './task-progress';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, computed, effect, inject, isDevMode, signal } from '@angular/core';
import { EMPTY, Observable, expand, finalize, map, reduce, tap } from 'rxjs';
import { environment } from '@env/environment';
import { AuthService, AuthUser } from '@core/auth/auth.service';
import {
  CommentPage,
  CreateTaskPayload,
  Task,
  TaskComment,
  TaskPage,
  TaskStatus,
  UpdateTaskPayload,
} from '@shared/models/task';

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
  private readonly progress = inject(TaskProgress);
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly tasksUrl = `${environment.apiUrl}/tasks`;

  private readonly _tasks = signal<Record<string, Task>>({});
  private readonly _users = signal<AuthUser[]>([]);

  readonly tasks = computed(() => Object.values(this._tasks()));
  readonly users = this._users.asReadonly();
  readonly usersLoading = signal(false);
  readonly usersFailed = signal(false);

  constructor() {
    effect(() => {
      if (!this.auth.isAuthenticated()) {
        this.clear();
      }
    });
  }

  clear(): void {
    this._tasks.set({});
    this._users.set([]);
    this.usersFailed.set(false);
  }

  listTasks(
    page = 1,
    search = '',
    status: TaskStatus | '' = '',
    projectId?: string,
  ): Observable<TaskPage> {
    let params = new HttpParams();
    if (page !== 1) {
      params = params.set('page', page);
    }
    if (search) {
      params = params.set('search', search);
    }
    if (status) {
      params = params.set('status', status);
    }
    if (projectId) {
      params = params.set('project_id', projectId);
    }

    const traceList = isDevMode() && !projectId;
    if (traceList) {
      const query = params.toString();
      const url = query ? `${this.tasksUrl}?${query}` : this.tasksUrl;
      console.log(`[Tasks][HTTP] GET prepared · GET ${url}`);
    }

    return this.http
      .get<{ data: ApiTask[]; meta: TaskPage['meta'] }>(this.tasksUrl, { params })
      .pipe(
        map(({ data, meta }) => ({ data: data.map((raw) => this.mapTask(raw)), meta })),
        tap(({ data, meta }) => {
          if (traceList) {
            const tasks = data.map(
              ({ id, title, status }) =>
                `  #${id} · title=${JSON.stringify(title)} · status=${status}`,
            );
            console.log(
              [
                `[Tasks][HTTP] Response mapped · page=${meta?.current_page ?? '?'}/${meta?.last_page ?? '?'} · rows=${data.length} · total=${meta?.total ?? '?'}`,
                ...tasks,
              ].join('\n'),
            );
          }
          if (page === 1 && !search && !status && !projectId) {
            this._tasks.set(Object.fromEntries(data.map((task) => [task.id, task])));
          }
        }),
      );
  }

  listProjectTasks(projectId: string): Observable<Task[]> {
    return this.listTasks(1, '', '', projectId).pipe(
      expand(({ meta }) =>
        meta.current_page < meta.last_page
          ? this.listTasks(meta.current_page + 1, '', '', projectId)
          : EMPTY,
      ),
      reduce((tasks, { data }) => tasks.concat(data), [] as Task[]),
    );
  }

  listComments(taskId: string, page = 1): Observable<CommentPage> {
    const params = page === 1 ? new HttpParams() : new HttpParams().set('page', page);
    return this.http.get<CommentPage>(`${this.tasksUrl}/${taskId}/comments`, { params });
  }

  addComment(taskId: string, body: string): Observable<TaskComment> {
    return this.http.post<TaskComment>(`${this.tasksUrl}/${taskId}/comments`, { body });
  }

  deleteComment(commentId: number): Observable<unknown> {
    return this.http.delete(`${environment.apiUrl}/comments/${commentId}`);
  }

  loadUsers(): void {
    if (this.usersLoading()) return;
    this.usersLoading.set(true);
    this.usersFailed.set(false);
    this.http
      .get<{ data: AuthUser[] }>(`${environment.apiUrl}/users`)
      .pipe(
        map((res) => res.data),
        finalize(() => this.usersLoading.set(false)),
      )
      .subscribe({
        next: (users) => this._users.set(users),
        error: () => this.usersFailed.set(true),
      });
  }

  getById(id: string) {
    return this._tasks()[id];
  }

  loadTaskById(id: string): Observable<Task> {
    return this.http.get<{ data: ApiTask }>(`${this.tasksUrl}/${id}`).pipe(
      map((res) => this.mapTask(res.data)),
      tap((fresh) => {
        this._tasks.update((map) => ({ ...map, [id]: fresh }));
      }),
    );
  }

  createTask(payload: CreateTaskPayload): Observable<Task> {
    return this.http.post<ApiTask>(this.tasksUrl, payload).pipe(
      map((raw) => this.mapTask(raw)),
      tap((created) => {
        this.progress.refresh();
        this._tasks.update((map) => ({ [created.id]: created, ...map }));
      }),
    );
  }

  updateTask(id: string, payload: UpdateTaskPayload): Observable<Task> {
    return this.http.put<ApiTask>(`${this.tasksUrl}/${id}`, payload).pipe(
      map((raw) => this.mapTask(raw)),
      tap((updated) => {
        this.progress.refresh();
        this._tasks.update((map) => ({ ...map, [id]: updated }));
      }),
    );
  }

  assignTask(id: string, assigneeId: number): Observable<Task> {
    return this.http
      .post<{ data: ApiTask }>(`${this.tasksUrl}/${id}/assign`, {
        assignee_id: assigneeId,
      })
      .pipe(
        map((res) => this.mapTask(res.data)),
        tap((updated) => {
          this.progress.refresh();
          this._tasks.update((map) => ({ ...map, [id]: updated }));
        }),
      );
  }

  deleteTask(id: string): Observable<unknown> {
    return this.http.delete(`${this.tasksUrl}/${id}`).pipe(
      tap(() => {
        this.progress.refresh();
        this._tasks.update((tasks) => {
          const updated = { ...tasks };
          delete updated[id];
          return updated;
        });
      }),
    );
  }

  updateStatus(id: string, status: TaskStatus): Observable<Task> {
    return this.http.patch<{ data: ApiTask }>(`${this.tasksUrl}/${id}/status`, { status }).pipe(
      map(({ data }) => this.mapTask(data)),
      tap((updated) => {
        this.progress.refresh();
        this._tasks.update((tasks) => ({
          ...tasks,
          [id]: tasks[id] ? { ...tasks[id], status: updated.status } : updated,
        }));
      }),
    );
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
      project: raw.project?.name ?? (raw.project_id ? `Project #${raw.project_id}` : 'General'),
    };
  }
}
