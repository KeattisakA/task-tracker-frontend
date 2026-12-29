import { EmptyState, ErrorState } from '@shared/ui/states';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { Router, RouterLink } from '@angular/router';
import { EMPTY, Subject, catchError, finalize, startWith, switchMap } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';
import { Project } from '@shared/models/project';
import { Task } from '@shared/models/task';
import { ConfirmDialog } from '@shared/ui/confirm-dialog/confirm-dialog';
import { TaskCard } from '@features/tasks/task-card/task-card';
import { TaskForm } from '@features/tasks/task-form/task-form';
import { TaskStore } from '@features/tasks/task.store';
import { ProjectStore } from '../project.store';
import { ProjectReport } from '../project-report/project-report';

@Component({
  imports: [
    EmptyState,
    ErrorState,
    ProjectReport,
    RouterLink,
    TaskCard,
    TaskForm,
    ReactiveFormsModule,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressBarModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-project-detail',
  styleUrl: './project-detail.css',
  templateUrl: './project-detail.html',
})
export class ProjectDetail {
  private readonly store = inject(ProjectStore);
  private readonly taskStore = inject(TaskStore);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialog = inject(MatDialog);
  private readonly refreshProject = new Subject<void>();
  private readonly refreshTasks = new Subject<void>();

  readonly id = input.required<string>();
  readonly project = signal<Project | null>(null);
  readonly projectTasks = signal<Task[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly tasksLoading = signal(false);
  readonly tasksError = signal<string | null>(null);
  readonly assignableUsers = computed(() =>
    this.taskStore.users().filter((u) => u.role !== 'admin'),
  );
  readonly canManageProject = computed(() => {
    const user = this.auth.user();
    const current = this.project();
    return !!user && !!current && (user.role === 'admin' || user.id === current.ownerId);
  });
  readonly editing = signal(false);
  readonly saving = signal(false);
  readonly deleting = signal(false);
  readonly actionError = signal<string | null>(null);
  readonly showTaskForm = signal(false);
  readonly doneCount = computed(
    () => this.projectTasks().filter((t) => t.status === 'done').length,
  );
  readonly progress = computed(() => {
    const total = this.projectTasks().length;
    return total ? Math.floor((this.doneCount() * 100) / total) : 0;
  });

  readonly editForm = this.fb.group({
    name: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(255)]],
    description: [''],
  });

  constructor() {
    toObservable(this.id)
      .pipe(
        switchMap((id) =>
          this.refreshProject.pipe(
            startWith(undefined),
            switchMap(() => this.loadProject(id)),
            switchMap((project) => {
              this.project.set(project);
              return this.refreshTasks.pipe(
                startWith(undefined),
                switchMap(() => this.loadTasks(project.id)),
              );
            }),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((tasks) => this.projectTasks.set(tasks));
  }

  private loadProject(id: string) {
    this.loading.set(true);
    this.loadError.set(null);
    this.project.set(null);
    this.projectTasks.set([]);
    this.editing.set(false);
    this.showTaskForm.set(false);
    this.actionError.set(null);
    return this.store.loadProjectById(id).pipe(
      catchError((err: HttpErrorResponse) => {
        this.loadError.set(err.error?.message ?? 'Failed to load this project.');
        return EMPTY;
      }),
      finalize(() => this.loading.set(false)),
    );
  }

  private loadTasks(id: string) {
    this.tasksLoading.set(true);
    this.tasksError.set(null);
    return this.taskStore.listProjectTasks(id).pipe(
      catchError((err: HttpErrorResponse) => {
        this.tasksError.set(err.error?.message ?? 'Failed to load project tasks.');
        return EMPTY;
      }),
      finalize(() => this.tasksLoading.set(false)),
    );
  }

  retryProject(): void {
    this.refreshProject.next();
  }
  retryTasks(): void {
    this.refreshTasks.next();
  }

  toggleEdit(): void {
    const current = this.project();
    if (!current || !this.canManageProject() || this.saving() || this.deleting()) return;
    this.actionError.set(null);
    if (!this.editing()) {
      this.editForm.reset({ name: current.name, description: current.description });
    }
    this.editing.update((open) => !open);
  }

  onSaveEdit(): void {
    if (!this.canManageProject() || !this.editing() || this.saving() || this.deleting()) return;
    if (this.editForm.invalid) {
      this.editForm.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.actionError.set(null);
    const id = this.id();
    const raw = this.editForm.getRawValue();
    this.store
      .updateProject(id, {
        name: raw.name.trim(),
        description: raw.description.trim() || null,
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
          if (id !== this.id()) return;
          if (err.status === 422 && err.error?.errors) {
            const errors = err.error.errors as Record<string, string[]>;
            for (const [field, messages] of Object.entries(errors)) {
              this.editForm.get(field)?.setErrors({ server: messages[0] });
            }
          } else {
            this.actionError.set(err.error?.message ?? 'Failed to save this project.');
          }
        },
      });
  }

  openTaskForm(): void {
    if (!this.canManageProject() || this.deleting()) return;
    if (!this.taskStore.users().length) this.taskStore.loadUsers();
    this.showTaskForm.set(true);
  }

  onTaskSaved(task: Task): void {
    if (String(task.projectId) === this.id()) {
      this.projectTasks.update((tasks) => [task, ...tasks]);
      this.showTaskForm.set(false);
    }
  }

  onDelete(): void {
    const project = this.project();
    if (!project || !this.canManageProject() || this.deleting() || this.saving()) return;
    this.dialog
      .open(ConfirmDialog, {
        data: {
          title: 'Delete project?',
          message: 'Delete "' + project.name + '"? This action cannot be undone.',
          confirmLabel: 'Delete Project',
        },
        width: '420px',
      })
      .afterClosed()
      .pipe(
        switchMap((confirmed) => {
          if (
            confirmed !== true ||
            project.id !== this.id() ||
            !this.canManageProject() ||
            this.deleting()
          )
            return EMPTY;
          this.deleting.set(true);
          this.actionError.set(null);
          return this.store
            .deleteProject(project.id)
            .pipe(finalize(() => this.deleting.set(false)));
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          if (project.id === this.id()) void this.router.navigate(['/projects']);
        },
        error: (err: HttpErrorResponse) => {
          if (project.id === this.id())
            this.actionError.set(err.error?.message ?? 'Failed to delete this project.');
        },
      });
  }
}
