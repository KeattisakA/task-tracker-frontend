import { DatePipe, DOCUMENT } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnChanges,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatPaginatorModule } from '@angular/material/paginator';
import { AttachmentPage, TaskAttachment } from '@shared/models/task';
import { ConfirmDialog } from '@shared/ui/confirm-dialog/confirm-dialog';
import { ErrorState } from '@shared/ui/states';
import { Subject, takeUntil } from 'rxjs';
import { TaskStore } from '../task.store';
import { ShareLinkDialog } from './share-link-dialog';

@Component({
  selector: 'app-task-attachments',
  imports: [
    DatePipe,
    MatButtonModule,
    MatCardModule,
    MatIconModule,
    MatPaginatorModule,
    ErrorState,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './task-attachments.html',
  styleUrl: './task-attachments.css',
})
export class TaskAttachments implements OnChanges {
  private readonly store = inject(TaskStore);
  private readonly dialog = inject(MatDialog);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly taskChanged = new Subject<void>();
  private shareDialog?: MatDialogRef<ShareLinkDialog>;
  private requestedPage = 1;
  readonly taskId = input.required<string>();
  readonly result = signal<AttachmentPage | null>(null);
  readonly selected = signal<File | null>(null);
  readonly pending = signal<'load' | 'upload' | 'download' | 'delete' | null>(null);
  readonly error = signal<string | null>(null);

  constructor() {
    this.destroyRef.onDestroy(() => this.shareDialog?.close());
  }

  ngOnChanges(): void {
    this.shareDialog?.close();
    this.taskChanged.next();
    this.pending.set(null);
    this.result.set(null);
    this.selected.set(null);
    this.load(1);
  }

  load(page = this.requestedPage): void {
    if (this.pending()) return;
    this.requestedPage = page;
    this.error.set(null);
    this.pending.set('load');
    this.store
      .listAttachments(this.taskId(), page)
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
          this.result.set(null);
          this.fail(err, 'Could not load attachments.');
        },
      });
  }

  select(input: HTMLInputElement): void {
    const file = input.files?.[0];
    input.value = '';
    if (!file || this.pending()) return;
    this.selected.set(null);
    if (!/\.(pdf|jpe?g|png|docx)$/i.test(file.name)) {
      this.error.set('Choose a PDF, JPG, PNG or DOCX file.');
    } else if (file.size === 0 || file.size > 5 * 1024 * 1024) {
      this.error.set('Choose a non-empty file up to 5 MB.');
    } else {
      this.error.set(null);
      this.selected.set(file);
    }
  }

  upload(): void {
    const file = this.selected();
    if (!file || this.pending() || !this.result()) return;
    this.pending.set('upload');
    this.error.set(null);
    this.store
      .uploadAttachment(this.taskId(), file)
      .pipe(takeUntil(this.taskChanged), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.selected.set(null);
          this.pending.set(null);
          this.load(1);
        },
        error: (err: HttpErrorResponse) => {
          const message = err.status === 422 ? err.error?.errors?.file?.[0] : null;
          this.fail(
            err,
            message ||
              (err.status === 413
                ? 'File too large. Maximum size is 5 MB.'
                : 'Upload failed. Please try again.'),
          );
        },
      });
  }

  share(file: TaskAttachment): void {
    if (this.pending() || this.shareDialog) return;
    this.shareDialog = this.dialog.open(ShareLinkDialog, {
      width: '520px',
      maxWidth: '94vw',
      data: file,
      autoFocus: 'first-heading',
    });
    this.shareDialog.afterClosed().subscribe(() => (this.shareDialog = undefined));
  }

  download(file: TaskAttachment): void {
    if (this.pending()) return;
    this.error.set(null);
    this.pending.set('download');
    this.store
      .downloadAttachment(file.id)
      .pipe(takeUntil(this.taskChanged), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (content) => {
          this.pending.set(null);
          const link = this.document.createElement('a');
          const href = content instanceof URL ? content.href : URL.createObjectURL(content);
          link.href = href;
          link.download = file.original_name;
          link.rel = 'noopener noreferrer';
          this.document.body.append(link);
          link.click();
          link.remove();
          if (!(content instanceof URL)) setTimeout(() => URL.revokeObjectURL(href), 30000);
        },
        error: (err: HttpErrorResponse) =>
          this.fail(
            err,
            err.status === 404 ? 'File not found.' : 'Download failed. Please try again.',
          ),
      });
  }

  confirmDelete(file: TaskAttachment): void {
    if (!file.can_delete || this.pending()) return;
    this.dialog
      .open(ConfirmDialog, {
        width: '420px',
        data: {
          title: 'Delete attachment?',
          message: 'Delete "' + file.original_name + '"? This action cannot be undone.',
          confirmLabel: 'Delete file',
        },
      })
      .afterClosed()
      .pipe(takeUntil(this.taskChanged), takeUntilDestroyed(this.destroyRef))
      .subscribe((confirmed) => {
        const page = this.result();
        if (
          confirmed !== true ||
          !page ||
          this.pending() ||
          !page.data.some((f) => f.id === file.id && f.can_delete)
        )
          return;
        const target =
          page.data.length === 1 ? Math.max(1, page.meta.current_page - 1) : page.meta.current_page;
        this.remove(file.id, target);
      });
  }

  private remove(id: number, target: number): void {
    this.pending.set('delete');
    this.error.set(null);
    this.store
      .deleteAttachment(id)
      .pipe(takeUntil(this.taskChanged), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.pending.set(null);
          this.load(target);
        },
        error: (err: HttpErrorResponse) => {
          if (err.status === 404) {
            this.pending.set(null);
            this.load(target);
            return;
          }
          this.fail(err, 'Could not delete this file. Please try again.');
        },
      });
  }

  private fail(err: HttpErrorResponse, message: string): void {
    this.pending.set(null);
    this.error.set(err.status === 403 ? 'You do not have permission for this action.' : message);
  }

  formatSize(bytes: number): string {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return Math.ceil(bytes / 1024) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  }
}
