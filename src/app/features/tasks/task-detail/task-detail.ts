import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { EMPTY, catchError, finalize, switchMap } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { TaskStatus } from '../../../shared/models/task';
import { TaskStore } from '../task.store';

@Component({
  imports: [RouterLink, ReactiveFormsModule],
  selector: 'app-task-detail',
  styleUrl: './task-detail.css',
  templateUrl: './task-detail.html',
})
export class TaskDetail implements OnInit {
  private readonly store = inject(TaskStore);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly router = inject(Router);

  id = input.required<string>();
  task = computed(() => this.store.getById(this.id()));
  canManageTask = computed(() => {
    const user = this.auth.user();
    const current = this.task();
    return (
      !!user &&
      !!current &&
      (user.role === 'admin' || user.id === current.projectOwnerId)
    );
  });
  assignableUsers = computed(() => {
    const currentAssigneeId = this.task()?.assigneeId;
    return this.store
      .users()
      .filter((u) => u.role !== 'admin' && u.id !== currentAssigneeId);
  });
  error = this.store.error;

  readonly loading = signal(true);
  readonly loadError = signal<HttpErrorResponse | null>(null);
  readonly assigning = signal(false);
  readonly deleting = signal(false);
  readonly actionError = signal<string | null>(null);
  readonly assignSuccess = signal<string | null>(null);
  readonly assignError = signal<string | null>(null);

  readonly assignForm = this.fb.group({
    assignee_id: ['', [Validators.required]],
  });

  constructor() {
    toObservable(this.id)
      .pipe(
        switchMap((id) => {
          this.loading.set(true);
          this.loadError.set(null);

          return this.store.loadTaskById(id).pipe(
            catchError((error: HttpErrorResponse) => {
              this.loadError.set(error);
              return EMPTY;
            }),
            finalize(() => this.loading.set(false)),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe();
  }

  ngOnInit(): void {
    if (this.store.users().length === 0) {
      this.store.loadUsers();
    }
  }

  changeStatus(status: TaskStatus): void {
    this.store.updateStatus(this.id(), status);
  }

  onAssign(): void {
    if (this.assignForm.invalid) {
      this.assignForm.markAllAsTouched();
      return;
    }

    this.assigning.set(true);
    this.actionError.set(null);
    this.assignSuccess.set(null);
    this.assignError.set(null);

    const assigneeId = Number(this.assignForm.getRawValue().assignee_id);
    this.store
      .assignTask(this.id(), assigneeId)
      .pipe(finalize(() => this.assigning.set(false)))
      .subscribe({
        next: (updated) => {
          this.assignForm.reset({ assignee_id: '' });
          this.assignSuccess.set(`Assign งานให้ ${updated.assignee} สำเร็จแล้ว`);
        },
        error: (err: HttpErrorResponse) => {
          if (err.status === 422 && err.error?.errors) {
            const errors = err.error.errors as Record<string, string[]>;
            for (const [field, messages] of Object.entries(errors)) {
              this.assignForm.get(field)?.setErrors({ server: messages[0] });
            }
          } else {
            this.assignError.set(
              err.error?.message ??
                'Assign งานไม่สำเร็จ (ไม่มีสิทธิ์หรือเกิดข้อผิดพลาด)',
            );
          }
        },
      });
  }

  onDelete(): void {
    if (!confirm('Are you sure you want to delete this task?')) {
      return;
    }

    this.deleting.set(true);
    this.actionError.set(null);

    this.store
      .deleteTask(this.id())
      .pipe(finalize(() => this.deleting.set(false)))
      .subscribe({
        next: () => {
          this.router.navigate(['/tasks']);
        },
        error: (err: HttpErrorResponse) => {
          this.actionError.set(
            err.error?.message ?? 'You are not allowed to delete this task.',
          );
        },
      });
  }
}
