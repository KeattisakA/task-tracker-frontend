import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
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
  private readonly fb = inject(FormBuilder);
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
  readonly editing = signal(false);
  readonly saving = signal(false);
  readonly assigning = signal(false);
  readonly deleting = signal(false);
  readonly actionError = signal<string | null>(null);
  readonly assignSuccess = signal<string | null>(null);
  readonly assignError = signal<string | null>(null);
  readonly fieldErrors = signal<Record<string, string[]>>({});

  readonly editForm = this.fb.nonNullable.group({
    title: ['', [Validators.required, Validators.maxLength(255)]],
    description: [''],
    status: ['todo' as TaskStatus],
  });

  readonly assignForm = this.fb.nonNullable.group({
    assignee_id: ['', [Validators.required]],
  });

  ngOnInit(): void {
    this.loading.set(true);
    this.store.loadTaskById(this.id()).subscribe({
      next: () => this.loading.set(false),
      error: () => this.loading.set(false),
    });

    if (this.store.users().length === 0) {
      this.store.loadUsers();
    }
  }

  changeStatus(status: TaskStatus): void {
    this.store.updateStatus(this.id(), status);
  }

  toggleEdit(): void {
    const current = this.task();
    if (!current) {
      return;
    }
    this.actionError.set(null);
    this.fieldErrors.set({});

    if (!this.editing()) {
      this.editForm.reset({
        title: current.title,
        description: current.description,
        status: current.status,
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
      .updateTask(this.id(), {
        title: raw.title,
        description: raw.description || null,
        status: raw.status,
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
              err.error?.message ?? 'You are not allowed to edit this task.',
            );
          }
        },
      });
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
    this.fieldErrors.set({});

    const assigneeId = Number(this.assignForm.getRawValue().assignee_id);
    this.store.assignTask(this.id(), assigneeId).subscribe({
      next: (updated) => {
        this.assigning.set(false);
        this.assignForm.reset({ assignee_id: '' });
        this.assignSuccess.set(`Assign งานให้ ${updated.assignee} สำเร็จแล้ว`);
      },
      error: (err: HttpErrorResponse) => {
        this.assigning.set(false);
        if (err.status === 422 && err.error?.errors) {
          this.fieldErrors.set(err.error.errors);
        } else {
          this.assignError.set(
            err.error?.message ?? 'Assign งานไม่สำเร็จ (ไม่มีสิทธิ์หรือเกิดข้อผิดพลาด)',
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

    this.store.deleteTask(this.id()).subscribe({
      next: () => {
        this.deleting.set(false);
        this.router.navigate(['/tasks']);
      },
      error: (err: HttpErrorResponse) => {
        this.deleting.set(false);
        this.actionError.set(
          err.error?.message ?? 'You are not allowed to delete this task.',
        );
      },
    });
  }
}
