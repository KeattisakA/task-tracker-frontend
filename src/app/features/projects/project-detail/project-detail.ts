import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { TaskStatus } from '../../../shared/models/task';
import { TaskCard } from '../../tasks/task-card/task-card';
import { TaskStore } from '../../tasks/task.store';
import { ProjectStore } from '../project.store';

@Component({
  imports: [RouterLink, TaskCard, ReactiveFormsModule],
  selector: 'app-project-detail',
  styleUrl: './project-detail.css',
  templateUrl: './project-detail.html',
})
export class ProjectDetail implements OnInit {
  private readonly store = inject(ProjectStore);
  private readonly taskStore = inject(TaskStore);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly router = inject(Router);

  id = input.required<string>();
  project = computed(() => this.store.getById(this.id()));
  canManageProject = computed(() => {
    const user = this.auth.user();
    const current = this.project();
    return !!user && !!current && (user.role === 'admin' || user.id === current.ownerId);
  });
  assignableUsers = computed(() =>
    this.taskStore.users().filter((u) => u.role !== 'admin'),
  );

  readonly editing = signal(false);
  readonly saving = signal(false);
  readonly deleting = signal(false);
  readonly actionError = signal<string | null>(null);
  readonly fieldErrors = signal<Record<string, string[]>>({});

  readonly showTaskForm = signal(false);
  readonly creatingTask = signal(false);
  readonly taskFormError = signal<string | null>(null);
  readonly taskFieldErrors = signal<Record<string, string[]>>({});

  readonly editForm = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(255)]],
    description: [''],
  });

  readonly taskForm = this.fb.nonNullable.group({
    title: ['', [Validators.required, Validators.maxLength(255)]],
    status: ['todo' as TaskStatus],
    due_date: [''],
    assignee_id: [''],
    description: [''],
  });

  ngOnInit(): void {
    if (this.store.projects().length === 0) {
      this.store.loadProjects();
    }
    if (this.taskStore.tasks().length === 0) {
      this.taskStore.loadTasks();
    }
    if (this.taskStore.users().length === 0) {
      this.taskStore.loadUsers();
    }
  }

  projectTasks = computed(() => {
    const current = this.project();
    return current ? this.store.getTasksByProjectName(current.name) : [];
  });

  doneCount = computed(
    () => this.projectTasks().filter((t) => t.status === 'done').length,
  );

  toggleEdit(): void {
    const current = this.project();
    if (!current) {
      return;
    }
    this.actionError.set(null);
    this.fieldErrors.set({});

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
    this.fieldErrors.set({});

    const raw = this.editForm.getRawValue();
    this.store
      .updateProject(this.id(), {
        name: raw.name,
        description: raw.description || undefined,
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.editing.set(false);
        },
        error: (err: HttpErrorResponse) => {
          this.saving.set(false);
          if (err.status === 422 && err.error?.errors) {
            this.fieldErrors.set(err.error.errors);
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
    this.taskFormError.set(null);
    this.taskFieldErrors.set({});
  }

  onCreateTask(): void {
    if (this.taskForm.invalid) {
      this.taskForm.markAllAsTouched();
      return;
    }

    this.creatingTask.set(true);
    this.taskFormError.set(null);
    this.taskFieldErrors.set({});

    const raw = this.taskForm.getRawValue();
    this.taskStore
      .createTask({
        project_id: Number(this.id()),
        assignee_id: raw.assignee_id ? Number(raw.assignee_id) : null,
        title: raw.title,
        description: raw.description || undefined,
        status: raw.status,
        due_date: raw.due_date || undefined,
      })
      .subscribe({
        next: () => {
          this.creatingTask.set(false);
          this.taskForm.reset({
            title: '',
            status: 'todo',
            due_date: '',
            assignee_id: '',
            description: '',
          });
          this.showTaskForm.set(false);
        },
        error: (err: HttpErrorResponse) => {
          this.creatingTask.set(false);
          if (err.status === 422 && err.error?.errors) {
            this.taskFieldErrors.set(err.error.errors);
          } else {
            this.taskFormError.set(
              err.error?.message ?? 'You are not allowed to create tasks in this project.',
            );
          }
        },
      });
  }

  onDelete(): void {
    if (!confirm('Are you sure you want to delete this project?')) {
      return;
    }

    this.deleting.set(true);
    this.actionError.set(null);

    this.store.deleteProject(this.id()).subscribe({
      next: () => {
        this.deleting.set(false);
        this.router.navigate(['/projects']);
      },
      error: (err: HttpErrorResponse) => {
        this.deleting.set(false);
        this.actionError.set(
          err.error?.message ?? 'You are not allowed to delete this project.',
        );
      },
    });
  }
}
