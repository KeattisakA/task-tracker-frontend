import { EmptyState, ErrorState } from '@shared/ui/states';
import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  ChangeDetectionStrategy,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';
import { Project } from '@shared/models/project';
import { Task } from '@shared/models/task';
import { ProjectStore } from '@features/projects/project.store';
import { TaskForm } from '../task-form/task-form';
import { TaskStore } from '../task.store';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [EmptyState, ErrorState, RouterLink, TaskForm, MatButtonModule],
  templateUrl: './task-editor.html',
  styleUrl: './task-editor.css',
})
export class TaskEditor {
  private readonly auth = inject(AuthService);
  private readonly taskStore = inject(TaskStore);
  private readonly projectStore = inject(ProjectStore);
  private readonly attempts = signal(0);
  readonly retryable = signal(false);
  private readonly router = inject(Router);

  readonly id = input<string>();
  readonly task = signal<Task | null>(null);
  readonly projects = signal<Project[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly profileState = this.auth.profileState;
  readonly user = this.auth.user;
  readonly assignableUsers = computed(() =>
    this.taskStore.users().filter((user) => user.role !== 'admin'),
  );
  readonly allowedProjects = computed(() => {
    const user = this.user();
    return user
      ? this.projects().filter((project) => user.role === 'admin' || project.ownerId === user.id)
      : [];
  });
  readonly canEdit = computed(() => {
    const user = this.user();
    return !!user && (user.role === 'admin' || this.task()?.projectOwnerId === user.id);
  });

  constructor() {
    effect((onCleanup) => {
      const id = this.id();
      this.attempts();
      const request = untracked(() => this.load(id));
      onCleanup(() => request.unsubscribe());
    });
  }

  retryProfile(): void {
    this.auth.loadCurrentUser();
  }

  retry(): void {
    this.attempts.update((count) => count + 1);
  }

  private load(id?: string) {
    this.loading.set(true);
    this.loadError.set(null);
    this.task.set(null);
    const onError = (err: HttpErrorResponse) => {
      this.retryable.set(err.status === 0 || err.status === 429 || err.status >= 500);
      const fallback = id ? 'Failed to load task.' : 'Failed to load projects.';
      this.loadError.set(
        id && err.status === 403
          ? 'You do not have permission to edit this task.'
          : (err.error?.message ?? fallback),
      );
    };
    const finish = () => this.loading.set(false);
    if (id) {
      return this.taskStore
        .loadTaskById(id)
        .pipe(finalize(finish))
        .subscribe({
          next: (task) => this.task.set(task),
          error: onError,
        });
    }
    if (!this.taskStore.users().length && !this.taskStore.usersFailed()) {
      this.taskStore.loadUsers();
    }
    return this.projectStore
      .listProjectOptions()
      .pipe(finalize(finish))
      .subscribe({
        next: (projects) => this.projects.set(projects),
        error: onError,
      });
  }

  backToTasks(): void {
    void this.router.navigate(['/tasks']);
  }
}
