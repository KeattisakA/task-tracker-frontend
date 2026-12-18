import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { finalize } from 'rxjs';
import { AuthUser } from '../../../core/auth/auth.service';
import { Project } from '../../../shared/models/project';
import { Task, TaskStatus } from '../../../shared/models/task';
import { TaskStore } from '../task.store';

@Component({
  imports: [ReactiveFormsModule],
  selector: 'app-task-form',
  styleUrl: './task-form.css',
  templateUrl: './task-form.html',
})
export class TaskForm {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly store = inject(TaskStore);

  projectId = input<number | null>(null);
  projects = input<Project[]>([]);
  task = input<Task | null>(null);
  users = input<AuthUser[]>([]);

  saved = output<Task>();
  cancelled = output<void>();

  readonly saving = signal(false);
  readonly formError = signal<string | null>(null);
  readonly showProjectPicker = computed(() => !this.task() && this.projectId() === null);

  readonly form = this.fb.group({
    project_id: ['', [Validators.required]],
    title: ['', [Validators.required, Validators.maxLength(255)]],
    status: ['todo' as TaskStatus],
    due_date: [''],
    assignee_id: [''],
    description: [''],
  });

  constructor() {
    effect(() => {
      const current = this.task();
      this.form.reset({
        project_id: { value: '', disabled: !this.showProjectPicker() },
        title: current?.title ?? '',
        status: current?.status ?? 'todo',
        due_date: { value: '', disabled: !!current },
        assignee_id: { value: '', disabled: !!current },
        description: current?.description ?? '',
      });
      this.formError.set(null);
    });
  }

  submit(): void {
    if (this.saving()) {
      return;
    }

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.saving.set(true);
    this.formError.set(null);

    const raw = this.form.getRawValue();
    const current = this.task();

    const request$ = current
      ? this.store.updateTask(current.id, {
          title: raw.title,
          description: raw.description || null,
          status: raw.status,
        })
      : this.store.createTask({
          project_id: this.projectId() ?? Number(raw.project_id),
          assignee_id: raw.assignee_id ? Number(raw.assignee_id) : null,
          title: raw.title,
          description: raw.description || undefined,
          status: raw.status,
          due_date: raw.due_date || undefined,
        });

    request$.pipe(finalize(() => this.saving.set(false))).subscribe({
      next: (savedTask) => {
        if (!current) {
          this.form.reset();
        }
        this.saved.emit(savedTask);
      },
      error: (err: HttpErrorResponse) => {
        if (err.status === 422 && err.error?.errors) {
          const errors = err.error.errors as Record<string, string[]>;
          const formMessages: string[] = [];
          for (const [field, messages] of Object.entries(errors)) {
            const control = this.form.get(field);
            if (control?.enabled) {
              control.setErrors({ ...control.errors, server: messages[0] });
            } else {
              formMessages.push(...messages);
            }
          }
          if (formMessages.length > 0) {
            this.formError.set(formMessages.join(' '));
          }
        } else {
          this.formError.set(
            err.error?.message ?? 'Failed to save task. Please try again.',
          );
        }
      },
    });
  }
}


