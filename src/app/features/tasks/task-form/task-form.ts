import { TaskDueDate } from '../task-due-date';
import { ErrorState } from '../../../shared/ui/states';
import { HttpErrorResponse } from '@angular/common/http';
import { formatDate } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FormControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { StrictDateAdapter } from './strict-date-adapter';
import { DateAdapter, MAT_NATIVE_DATE_FORMATS, provideNativeDateAdapter } from '@angular/material/core';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { finalize } from 'rxjs';
import { AuthUser } from '../../../core/auth/auth.service';
import { Project } from '../../../shared/models/project';
import { Task, TaskStatus } from '../../../shared/models/task';
import { TaskStore } from '../task.store';

@Component({
  imports: [
    TaskDueDate,
    ErrorState,
    ReactiveFormsModule,
    MatAutocompleteModule,
    MatButtonModule,
    MatDatepickerModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
  ],
  providers: [
    provideNativeDateAdapter({
      ...MAT_NATIVE_DATE_FORMATS,
      display: {
        ...MAT_NATIVE_DATE_FORMATS.display,
        dateInput: { year: 'numeric', month: '2-digit', day: '2-digit' },
      },
    }),
    { provide: DateAdapter, useClass: StrictDateAdapter },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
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

  readonly usersLoading = this.store.usersLoading;
  readonly usersFailed = this.store.usersFailed;

  retryUsers(): void {
    this.store.loadUsers();
  }

  readonly saving = signal(false);
  readonly allowedDate = computed(() => {
    const original = this.task()?.dueDate;
    const today = formatDate(new Date(), 'yyyy-MM-dd', 'en-US');
    return (date: Date | null) => {
      if (!date) return true;
      const value = formatDate(date, 'yyyy-MM-dd', 'en-US');
      return value === original || value >= today;
    };
  });
  readonly formError = signal<string | null>(null);
  readonly showProjectPicker = computed(() => !this.task() && this.projectId() === null);

  readonly form = this.fb.group({
    project_id: ['', [Validators.required]],
    title: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(255)]],
    status: ['todo' as TaskStatus],
    due_date: new FormControl<Date | null>(null),
    assignee_id: new FormControl<AuthUser | string | null>(null, (control) =>
      typeof control.value === 'string' && control.value ? { selection: true } : null,
    ),
    description: [''],
  });

  private readonly date = toSignal(this.form.controls.due_date.valueChanges);
  private readonly status = toSignal(this.form.controls.status.valueChanges);
  readonly datePreview = computed(() => {
    const date = this.date();
    if (!date || !this.allowedDate()(date)) return null;
    return { dueDate: formatDate(date, 'yyyy-MM-dd', 'en-US'), status: this.status() ?? 'todo' };
  });

  private readonly assignee = toSignal(this.form.controls.assignee_id.valueChanges);
  readonly filteredUsers = computed(() => {
    const value = this.assignee();
    const query = typeof value === 'string' ? value.trim().toLowerCase() : '';
    return this.users().filter((user) =>
      (user.name + ' ' + user.email).toLowerCase().includes(query),
    );
  });

  displayUser(value: AuthUser | string | null): string {
    return typeof value === 'string' ? value : (value?.name ?? '');
  }

  constructor() {
    effect(() => {
      const current = this.task();
      this.form.reset({
        project_id: { value: '', disabled: !this.showProjectPicker() },
        title: current?.title ?? '',
        status: current?.status ?? 'todo',
        due_date:
          current?.dueDate && current.dueDate !== '-'
            ? new Date(current.dueDate + 'T00:00:00')
            : null,
        assignee_id: { value: null, disabled: !!current },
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
    const dueDate = raw.due_date ? formatDate(raw.due_date, 'yyyy-MM-dd', 'en-US') : null;

    const request$ = current
      ? this.store.updateTask(current.id, {
          ...(dueDate !== (current.dueDate === '-' ? null : current.dueDate)
            ? { due_date: dueDate }
            : {}),
          title: raw.title.trim(),
          description: raw.description || null,
          status: raw.status,
        })
      : this.store.createTask({
          project_id: this.projectId() ?? Number(raw.project_id),
          assignee_id:
            raw.assignee_id && typeof raw.assignee_id !== 'string' ? raw.assignee_id.id : null,
          title: raw.title.trim(),
          description: raw.description || undefined,
          status: raw.status,
          due_date: dueDate ?? undefined,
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
          this.formError.set(err.error?.message ?? 'Failed to save task. Please try again.');
        }
      },
    });
  }
}
