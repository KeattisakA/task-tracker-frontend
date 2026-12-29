import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { TaskAttachment } from '@shared/models/task';
import { interval, map, takeWhile } from 'rxjs';
import { TaskStore } from '../task.store';

@Component({
  selector: 'app-share-link-dialog',
  imports: [
    DatePipe,
    MatDialogModule,
    MatButtonModule,
    MatIconModule,
    MatFormFieldModule,
    MatInputModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './share-link-dialog.html',
  styles: `
    .filename {
      overflow-wrap: anywhere;
      color: var(--mat-sys-on-surface);
      font: var(--mat-sys-title-small);
    }
    mat-form-field {
      display: block;
      margin: 18px 0 12px;
    }
    textarea {
      overflow-wrap: anywhere;
      resize: vertical;
    }
    .expiry {
      font-variant-numeric: tabular-nums;
      color: var(--primary);
    }
    [role='alert'] {
      color: var(--mat-sys-error);
    }
  `,
})
export class ShareLinkDialog {
  private readonly store = inject(TaskStore);
  private readonly destroyRef = inject(DestroyRef);
  private readonly field = viewChild<ElementRef<HTMLTextAreaElement>>('linkField');
  readonly file = inject<TaskAttachment>(MAT_DIALOG_DATA);
  readonly link = signal<{ url: string; expiresAt: number } | null>(null);
  readonly error = signal<string | null>(null);
  readonly copyState = signal<'idle' | 'copying' | 'copied' | 'manual'>('idle');
  readonly seconds = signal(0);
  readonly countdown = computed(() => {
    const seconds = this.seconds();
    return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  });

  constructor() {
    this.generate();
  }

  generate(): void {
    this.error.set(null);
    this.link.set(null);
    this.copyState.set('idle');
    this.store
      .shareAttachment(this.file.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (link) => {
          this.link.set(link);
          const remaining = () => Math.max(0, Math.ceil((link.expiresAt - Date.now()) / 1000));
          this.seconds.set(remaining());
          if (!this.seconds()) return;
          interval(1000)
            .pipe(
              map(remaining),
              takeWhile((seconds) => seconds > 0, true),
              takeUntilDestroyed(this.destroyRef),
            )
            .subscribe((seconds) => this.seconds.set(seconds));
        },
        error: (err: HttpErrorResponse) => {
          const messages: Record<number, string> = {
            401: 'Please sign in again to share this file.',
            403: 'You do not have permission to share this file.',
            404: 'File not found.',
          };
          this.error.set(
            messages[err.status] ?? 'Could not create a share link. Please try again.',
          );
        },
      });
  }

  async copy(): Promise<void> {
    const link = this.link();
    if (!link || this.copyState() === 'copying') return;
    if (Date.now() >= link.expiresAt) {
      this.seconds.set(0);
      return;
    }
    this.copyState.set('copying');
    try {
      await navigator.clipboard.writeText(link.url);
      if (this.link() === link) this.copyState.set('copied');
    } catch {
      if (this.link() !== link) return;
      this.copyState.set('manual');
      this.field()?.nativeElement.select();
    }
  }
}
