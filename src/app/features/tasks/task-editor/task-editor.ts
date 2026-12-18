import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  DestroyRef,
  OnInit,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { Project } from '../../../shared/models/project';
import { Task } from '../../../shared/models/task';
import { ProjectStore } from '../../projects/project.store';
import { TaskForm } from '../task-form/task-form';
import { TaskStore } from '../task.store';

@Component({
  imports: [RouterLink, TaskForm],
  templateUrl: './task-editor.html',
  styleUrl: './task-editor.css',
})
export class TaskEditor implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly taskStore = inject(TaskStore);
  private readonly projectStore = inject(ProjectStore);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);

  readonly id = input<string>();
  readonly task = signal<Task | null>(null);
  readonly projects = signal<Project[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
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
      if (!id) {
        return;
      }

      this.loading.set(true);
      this.loadError.set(null);
      this.task.set(null);
      const request = untracked(() =>
        this.taskStore
          .loadTaskById(id)
          .pipe(finalize(() => this.loading.set(false)))
          .subscribe({
            next: (task) => this.task.set(task),
            error: (err: HttpErrorResponse) => {
              this.loadError.set(
                err.status === 403
                  ? 'You do not have permission to edit this task.'
                  : (err.error?.message ?? 'Failed to load task.'),
              );
            },
          }),
      );
      onCleanup(() => request.unsubscribe());
    });
  }

  ngOnInit(): void {
    if (this.id()) {
      return;
    }

    if (this.taskStore.users().length === 0) {
      this.taskStore.loadUsers();
    }
    this.projectStore
      .listProjectOptions()
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.loading.set(false)))
      .subscribe({
        next: (projects) => this.projects.set(projects),
        error: (err: HttpErrorResponse) =>
          this.loadError.set(err.error?.message ?? 'Failed to load projects.'),
      });
  }

  backToTasks(): void {
    void this.router.navigate(['/tasks']);
  }
}
