import { TaskDueDate } from '../task-due-date';
import { ErrorState } from '@shared/ui/states';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { Router, RouterLink } from '@angular/router';
import { EMPTY, Subject, catchError, finalize, startWith, switchMap } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';
import { TaskStatus } from '@shared/models/task';
import { ConfirmDialog } from '@shared/ui/confirm-dialog/confirm-dialog';
import { TaskStore } from '../task.store';
import { TaskComments } from '../task-comments/task-comments';
import { TaskAttachments } from '../task-attachments/task-attachments';

@Component({
  imports: [
    TaskAttachments,
    TaskComments,
    TaskDueDate,
    ErrorState,
    RouterLink,
    ReactiveFormsModule,
    MatButtonModule,
    MatCardModule,
    MatIconModule,
    MatFormFieldModule,
    MatSelectModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-task-detail',
  styleUrls: ['./task-detail.css', '../task-status.css'],
  templateUrl: './task-detail.html',
})
export class TaskDetail {
  private readonly store = inject(TaskStore);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  private readonly refresh = new Subject<void>();

  readonly id = input.required<string>();
  readonly task = computed(() => this.store.getById(this.id()));
  readonly canManageTask = computed(() => {
    const user = this.auth.user();
    const task = this.task();
    return !!user && !!task && (user.role === 'admin' || user.id === task.projectOwnerId);
  });
  readonly canChangeStatus = computed(() => {
    const user = this.auth.user();
    return this.canManageTask() || (!!user && user.id === this.task()?.assigneeId);
  });
  readonly assignableUsers = computed(() =>
    this.store.users().filter((u) => u.role !== 'admin' && u.id !== this.task()?.assigneeId),
  );
  readonly usersLoading = this.store.usersLoading;
  readonly usersFailed = this.store.usersFailed;
  readonly statuses = ['todo', 'doing', 'done'] as const;
  readonly loading = signal(true);
  readonly loadError = signal<HttpErrorResponse | null>(null);
  readonly pending = signal<'assign' | 'delete' | 'status' | null>(null);
  readonly actionError = signal<string | null>(null);
  readonly assignForm = inject(NonNullableFormBuilder).group({
    assignee_id: ['', Validators.required],
  });

  constructor() {
    toObservable(this.id)
      .pipe(
        switchMap((id) =>
          this.refresh.pipe(
            startWith(undefined),
            switchMap(() => {
              this.loading.set(true);
              this.loadError.set(null);
              this.actionError.set(null);
              this.assignForm.reset();
              return this.store.loadTaskById(id).pipe(
                catchError((error: HttpErrorResponse) => {
                  this.loadError.set(error);
                  return EMPTY;
                }),
                finalize(() => this.loading.set(false)),
              );
            }),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe();

    effect(() => {
      if (!this.loading() && !this.loadError() && this.canManageTask()) {
        untracked(() => {
          if (!this.store.users().length) this.store.loadUsers();
        });
      }
    });
  }

  retry(): void {
    this.refresh.next();
  }
  retryUsers(): void {
    this.store.loadUsers();
  }

  changeStatus(status: TaskStatus): void {
    if (this.pending() || !this.canChangeStatus() || status === this.task()?.status) return;
    const id = this.id();
    this.pending.set('status');
    this.actionError.set(null);
    this.store
      .updateStatus(id, status)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.pending.set(null)),
      )
      .subscribe({
        error: (err: HttpErrorResponse) => {
          if (id === this.id())
            this.actionError.set(err.error?.message ?? 'Failed to change status.');
        },
      });
  }

  onAssign(): void {
    if (this.pending() || !this.canManageTask()) return;
    if (this.assignForm.invalid) {
      this.assignForm.markAllAsTouched();
      return;
    }
    const id = this.id();
    this.pending.set('assign');
    this.actionError.set(null);
    const control = this.assignForm.controls.assignee_id;
    this.store
      .assignTask(id, Number(control.value))
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.pending.set(null)),
      )
      .subscribe({
        next: () => {
          if (id === this.id()) this.assignForm.reset();
        },
        error: (err: HttpErrorResponse) => {
          if (id !== this.id()) return;
          const message = err.error?.errors?.assignee_id?.[0];
          if (err.status === 422 && message) control.setErrors({ server: message });
          else this.actionError.set(err.error?.message ?? 'Failed to assign this task.');
        },
      });
  }

  onDelete(): void {
    const task = this.task();
    if (!task || this.pending() || !this.canManageTask()) return;
    this.dialog
      .open(ConfirmDialog, {
        width: '420px',
        data: {
          title: 'Delete task?',
          message: 'Delete "' + task.title + '"? This action cannot be undone.',
          confirmLabel: 'Delete Task',
        },
      })
      .afterClosed()
      .pipe(
        switchMap((confirmed) => {
          if (
            confirmed !== true ||
            task.id !== this.id() ||
            !this.canManageTask() ||
            this.pending()
          )
            return EMPTY;
          this.pending.set('delete');
          this.actionError.set(null);
          return this.store.deleteTask(task.id).pipe(finalize(() => this.pending.set(null)));
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          if (task.id === this.id()) void this.router.navigate(['/tasks']);
        },
        error: (err: HttpErrorResponse) => {
          if (task.id === this.id())
            this.actionError.set(err.error?.message ?? 'Failed to delete this task.');
        },
      });
  }
}
