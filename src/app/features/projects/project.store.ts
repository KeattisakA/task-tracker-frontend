import { TaskProgress } from '@features/tasks/task-progress';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, effect, inject, signal } from '@angular/core';
import {
  EMPTY,
  Observable,
  expand,
  filter,
  map,
  reduce,
  switchMap,
  tap,
  timeout,
  timer,
} from 'rxjs';
import { environment } from '@env/environment';
import { AuthService } from '@core/auth/auth.service';
import { CreateProjectPayload, Project, UpdateProjectPayload } from '@shared/models/project';

interface ApiProject {
  id: number | string;
  tasks_count?: number;
  done_tasks_count?: number;
  owner_id?: number | null;
  name: string;
  description?: string | null;
  owner?: { id: number; name: string } | null;
}

interface ProjectPage {
  data: ApiProject[];
  meta?: { current_page: number; last_page: number };
}

@Injectable({ providedIn: 'root' })
export class ProjectStore {
  private readonly progress = inject(TaskProgress);
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly projectsUrl = `${environment.apiUrl}/projects`;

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

    this.listProjectOptions().subscribe({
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

  listProjectOptions(): Observable<Project[]> {
    return this.fetchProjectPage().pipe(
      expand(({ meta }) =>
        meta && meta.current_page < meta.last_page
          ? this.fetchProjectPage(meta.current_page + 1)
          : EMPTY,
      ),
      reduce(
        (projects, { data }) => projects.concat(data.map((raw) => this.mapProject(raw))),
        [] as Project[],
      ),
    );
  }

  loadProjectById(id: string): Observable<Project> {
    return this.http
      .get<{ data: ApiProject }>(`${this.projectsUrl}/${id}`)
      .pipe(map(({ data }) => this.mapProject(data)));
  }

  requestReport(projectId: string): Observable<string> {
    return this.http
      .post<{ report_id: string }>(`${this.projectsUrl}/${projectId}/report`, {})
      .pipe(
        timeout(30000),
        map((result) => {
          if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(result?.report_id)) {
            throw new Error('Invalid report ID');
          }
          return result.report_id;
        }),
      );
  }

  waitForReport(projectId: string, reportId: string): Observable<Blob> {
    // Keep requests on the authenticated API, even if Laravel returns an absolute download_url.
    const url = `${this.projectsUrl}/${projectId}/reports/${reportId}/download`;
    const check = this.http.get(url, { observe: 'response', responseType: 'blob' });
    return check.pipe(
      expand((response) => {
        if (response.status !== 202) return EMPTY;
        const seconds = Number(response.headers.get('Retry-After'));
        const delay = Number.isFinite(seconds) && seconds >= 1 ? seconds : 2;
        return timer(delay * 1000).pipe(switchMap(() => check));
      }),
      filter((response) => response.status !== 202),
      timeout(120000),
      map(({ status, headers, body }) => {
        const type = headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
        if (status !== 200 || type !== 'text/csv' || !body?.size) {
          throw new Error('Invalid CSV response');
        }
        return body;
      }),
    );
  }

  createProject(payload: CreateProjectPayload): Observable<Project> {
    return this.http.post<ApiProject>(this.projectsUrl, payload).pipe(
      map((raw) => ({ ...this.mapProject(raw), counts: { total: 0, done: 0 } })),
      tap((created) => {
        this._projects.update((list) => [created, ...list]);
      }),
    );
  }

  updateProject(id: string, payload: UpdateProjectPayload): Observable<Project> {
    return this.http.put<ApiProject>(`${this.projectsUrl}/${id}`, payload).pipe(
      map((raw) => this.mapProject(raw)),
      tap((updated) => {
        this._projects.update((list) =>
          list.map((p) => (p.id === id ? { ...updated, counts: p.counts } : p)),
        );
      }),
    );
  }

  deleteProject(id: string): Observable<unknown> {
    return this.http.delete(`${this.projectsUrl}/${id}`).pipe(
      tap(() => {
        this.progress.refresh();
        this._projects.update((list) => list.filter((p) => p.id !== id));
      }),
    );
  }

  private fetchProjectPage(page?: number): Observable<ProjectPage> {
    return this.http.get<ProjectPage>(this.projectsUrl, {
      params: page === undefined ? {} : { page },
    });
  }

  private mapProject(raw: ApiProject): Project {
    return {
      id: String(raw.id),
      ownerId: raw.owner?.id ?? raw.owner_id ?? null,
      name: raw.name,
      description: raw.description ?? '',
      owner: raw.owner?.name ?? 'Unassigned',
      counts:
        raw.tasks_count != null && raw.done_tasks_count != null
          ? { total: raw.tasks_count, done: raw.done_tasks_count }
          : undefined,
      memberCount: 1,
      status: 'active',
    };
  }
}
