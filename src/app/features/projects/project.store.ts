import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { Observable, map, tap } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import {
  CreateProjectPayload,
  Project,
  UpdateProjectPayload,
} from '../../shared/models/project';
import { TaskStore } from '../tasks/task.store';

interface ApiProject {
  id: number | string;
  owner_id?: number | null;
  name: string;
  description?: string | null;
  owner?: { id: number; name: string } | null;
}

@Injectable({ providedIn: 'root' })
export class ProjectStore {
  private readonly http = inject(HttpClient);
  private readonly taskStore = inject(TaskStore);
  private readonly auth = inject(AuthService);

  private readonly _projects = signal<Project[]>([]);
  private readonly _loading = signal(false);
  private readonly _error = signal<string | null>(null);

  readonly projects = this._projects.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();

  readonly totalProjects = computed(() => this._projects().length);

  constructor() {
    effect(() => {
      if (!this.auth.isAuthenticated()) {
        this.clear();
      }
    });
  }

  clear(): void {
    this._projects.set([]);
    this._error.set(null);
    this._loading.set(false);
  }

  loadProjects(): void {
    this._loading.set(true);
    this._error.set(null);

    this.http
      .get<{ data: ApiProject[] }>('/api/projects')
      .pipe(map((res) => res.data.map((raw) => this.mapProject(raw))))
      .subscribe({
        next: (projects) => {
          this._projects.set(projects);
          this._loading.set(false);
        },
        error: (err: HttpErrorResponse) => {
          this._error.set(err.error?.message ?? 'Failed to load projects');
          this._loading.set(false);
        },
      });
  }

  getById(id: string) {
    return this._projects().find((p) => p.id === id);
  }

  createProject(payload: CreateProjectPayload): Observable<Project> {
    return this.http.post<ApiProject>('/api/projects', payload).pipe(
      map((raw) => this.mapProject(raw)),
      tap((created) => {
        this._projects.update((list) => [created, ...list]);
      }),
    );
  }

  updateProject(id: string, payload: UpdateProjectPayload): Observable<Project> {
    return this.http.put<ApiProject>(`/api/projects/${id}`, payload).pipe(
      map((raw) => this.mapProject(raw)),
      tap((updated) => {
        this._projects.update((list) =>
          list.map((p) => (p.id === id ? updated : p)),
        );
      }),
    );
  }

  deleteProject(id: string): Observable<unknown> {
    return this.http.delete(`/api/projects/${id}`).pipe(
      tap(() => {
        this._projects.update((list) => list.filter((p) => p.id !== id));
      }),
    );
  }

  getTasksByProjectName(projectName: string) {
    return this.taskStore.tasks().filter((t) => t.project === projectName);
  }

  private mapProject(raw: ApiProject): Project {
    return {
      id: String(raw.id),
      ownerId: raw.owner?.id ?? raw.owner_id ?? null,
      name: raw.name,
      description: raw.description ?? '',
      owner: raw.owner?.name ?? 'Unassigned',
      memberCount: 1,
      status: 'active',
    };
  }
}
