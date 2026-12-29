import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnChanges,
  SimpleChanges,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FormGroupDirective,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule } from '@angular/material/paginator';
import { AuthService } from '@core/auth/auth.service';
import { CommentPage, TaskComment } from '@shared/models/task';
import { ConfirmDialog } from '@shared/ui/confirm-dialog/confirm-dialog';
import { ErrorState } from '@shared/ui/states';
import { Subject, takeUntil } from 'rxjs';
import { TaskStore } from '../task.store';

@Component({
  selector: 'app-task-comments',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatPaginatorModule,
    ErrorState,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './task-comments.html',
  styleUrl: './task-comments.css',
})
export class TaskComments implements OnChanges {
  private readonly store = inject(TaskStore);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  private readonly taskChanged = new Subject<void>();

  readonly taskId = input.required<string>();
  readonly canManage = input.required<boolean>();
  readonly result = signal<CommentPage | null>(null);
  readonly pending = signal<'load' | 'post' | number | null>(null);
  readonly error = signal<string | null>(null);
  readonly maxLength = 1000;
  readonly form = inject(NonNullableFormBuilder).group({
    body: [
      '',
      [Validators.required, Validators.pattern(/\S/), Validators.maxLength(this.maxLength)],
    ],
  });
  readonly body = this.form.controls.body;
  private requestedPage = 1;

  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['taskId']) return;
    this.taskChanged.next();
    this.form.reset();
    this.result.set(null);
    this.pending.set(null);
    this.load(1);
  }

  canDelete(comment: TaskComment): boolean {
    const user = this.auth.user();
    return !!user && (this.canManage() || user.id === comment.author?.id);
  }

  load(page = this.requestedPage): void {
    if (this.pending() !== null) return;
    this.requestedPage = page;
    this.pending.set('load');
    this.error.set(null);
    this.store
      .listComments(this.taskId(), page)
      .pipe(takeUntil(this.taskChanged), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.pending.set(null);
          if (page > result.meta.last_page && result.meta.last_page > 0) {
            this.load(result.meta.last_page);
            return;
          }
          this.result.set(result);
        },
        error: (err: HttpErrorResponse) => {
          this.pending.set(null);
          this.result.set(null);
          this.error.set(
            err.status === 403
              ? 'You do not have access to these comments.'
              : 'Could not load comments.',
          );
        },
      });
  }

  post(editor: FormGroupDirective): void {
    if (this.pending() !== null || !this.result()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.pending.set('post');
    this.error.set(null);
    this.store
      .addComment(this.taskId(), this.body.value.trim())
      .pipe(takeUntil(this.taskChanged), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          editor.resetForm({ body: '' });
          this.pending.set(null);
          this.load(1);
        },
        error: (err: HttpErrorResponse) => {
          this.pending.set(null);
          const message = err.error?.errors?.body?.[0];
          if (err.status === 422 && message) this.body.setErrors({ server: message });
          else
            this.error.set(
              err.status === 403
                ? 'You cannot comment on this task.'
                : 'Could not post your comment. Please try again.',
            );
        },
      });
  }

  confirmDelete(comment: TaskComment): void {
    if (this.pending() !== null || !this.canDelete(comment)) return;
    this.dialog
      .open(ConfirmDialog, {
        width: '420px',
        data: {
          title: 'Delete comment?',
          message: 'This comment will be permanently removed from the task.',
          confirmLabel: 'Delete comment',
        },
      })
      .afterClosed()
      .pipe(takeUntil(this.taskChanged), takeUntilDestroyed(this.destroyRef))
      .subscribe((confirmed) => {
        const page = this.result();
        if (confirmed !== true || !page || !this.canDelete(comment) || this.pending() !== null)
          return;
        const target =
          page.data.length === 1 ? Math.max(1, page.meta.current_page - 1) : page.meta.current_page;
        this.remove(comment.id, target);
      });
  }

  private remove(id: number, target: number): void {
    this.error.set(null);
    this.pending.set(id);
    this.store
      .deleteComment(id)
      .pipe(takeUntil(this.taskChanged), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.pending.set(null);
          this.load(target);
        },
        error: (err: HttpErrorResponse) => {
          this.pending.set(null);
          if (err.status === 404) {
            this.load(target);
            return;
          }
          this.error.set(
            err.status === 403
              ? 'You cannot delete this comment.'
              : 'Could not delete this comment. Please try again.',
          );
        },
      });
  }
}
