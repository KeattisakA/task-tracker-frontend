import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { EMPTY, catchError, finalize, map, switchMap } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { Project } from '../../../shared/models/project';
import { Task } from '../../../shared/models/task';
import { TaskCard } from '../../tasks/task-card/task-card';
import { TaskForm } from '../../tasks/task-form/task-form';
import { TaskStore } from '../../tasks/task.store';
import { ProjectStore } from '../project.store';

@Component({
  imports: [RouterLink, TaskCard, TaskForm, ReactiveFormsModule],
  selector: 'app-project-detail',
  styleUrl: './project-detail.css',
  templateUrl: './project-detail.html',
})
export class ProjectDetail implements OnInit {
  private readonly store = inject(ProjectStore);
  private readonly taskStore = inject(TaskStore);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly router = inject(Router);

  id = input.required<string>();
  readonly project = signal<Project | null>(null);
  readonly projectTasks = signal<Task[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  assignableUsers = computed(() =>
    this.taskStore.users().filter((u) => u.role !== 'admin'),
  );
  canManageProject = computed(() => {
    const user = this.auth.user();
    const current = this.project();
    return (
      !!user && !!current && (user.role === 'admin' || user.id === current.ownerId)
    );
  });

  readonly editing = signal(false);
  readonly saving = signal(false);
  readonly deleting = signal(false);
  readonly actionError = signal<string | null>(null);
  readonly showTaskForm = signal(false);

  readonly editForm = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(255)]],
    description: [''],
  });

  constructor() {
    toObservable(this.id)
      .pipe(
        switchMap((id) => {
          this.loading.set(true);
          this.loadError.set(null);
          this.project.set(null);
          this.projectTasks.set([]);
          this.editing.set(false);
          this.showTaskForm.set(false);
          this.actionError.set(null);

          return this.store.loadProjectById(id).pipe(
            switchMap((project) =>
              this.taskStore.listProjectTasks(id).pipe(map((tasks) => ({ project, tasks }))),
            ),
            catchError((err: HttpErrorResponse) => {
              this.loadError.set(err.error?.message ?? 'Failed to load this project.');
              return EMPTY;
            }),
            finalize(() => this.loading.set(false)),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe(({ project, tasks }) => {
        this.project.set(project);
        this.projectTasks.set(tasks);
      });
  }

  ngOnInit(): void {
    // Keep the shared header's completed-task count populated on a direct visit.
    this.taskStore.loadTasks();
    if (this.taskStore.users().length === 0) {
      this.taskStore.loadUsers();
    }
  }

  doneCount = computed(
    () => this.projectTasks().filter((t) => t.status === 'done').length,
  );

  toggleEdit(): void {
    const current = this.project();
    if (!current) {
      return;
    }
    this.actionError.set(null);

    if (!this.editing()) {
      this.editForm.reset({
        name: current.name,
        description: current.description,
      });
    }
    this.editing.update((open) => !open);
  }

  onSaveEdit(): void {
    if (this.editForm.invalid) {
      this.editForm.markAllAsTouched();
      return;
    }

    this.saving.set(true);
    this.actionError.set(null);

    const raw = this.editForm.getRawValue();
    this.store
      .updateProject(this.id(), {
        name: raw.name,
        description: raw.description || undefined,
      })
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (updated) => {
          if (updated.id === this.id()) {
            this.project.set(updated);
            this.editing.set(false);
          }
        },
        error: (err: HttpErrorResponse) => {
          if (err.status === 422 && err.error?.errors) {
            const errors = err.error.errors as Record<string, string[]>;
            for (const [field, messages] of Object.entries(errors)) {
              this.editForm.get(field)?.setErrors({ server: messages[0] });
            }
          } else {
            this.actionError.set(
              err.error?.message ?? 'You are not allowed to edit this project.',
            );
          }
        },
      });
  }

  toggleTaskForm(): void {
    this.showTaskForm.update((open) => !open);
  }

  onTaskSaved(task: Task): void {
    if (String(task.projectId) === this.id()) {
      this.projectTasks.update((tasks) => [task, ...tasks]);
      this.showTaskForm.set(false);
    }
  }

  onDelete(): void {
    if (!confirm('Are you sure you want to delete this project?')) {
      return;
    }

    this.deleting.set(true);
    this.actionError.set(null);

    this.store
      .deleteProject(this.id())
      .pipe(finalize(() => this.deleting.set(false)))
      .subscribe({
        next: () => {
          this.router.navigate(['/projects']);
        },
        error: (err: HttpErrorResponse) => {
          this.actionError.set(
            err.error?.message ?? 'You are not allowed to delete this project.',
          );
        },
      });
  }
}
