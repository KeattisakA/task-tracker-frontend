import { DOCUMENT } from '@angular/common';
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
import { MatIconModule } from '@angular/material/icon';
import { Subject, TimeoutError, of, switchMap, takeUntil } from 'rxjs';
import { ProjectStore } from '../project.store';

@Component({
  selector: 'app-project-report',
  imports: [MatButtonModule, MatCardModule, MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './project-report.html',
  styleUrl: './project-report.css',
})
export class ProjectReport implements OnChanges {
  private readonly store = inject(ProjectStore);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly projectChanged = new Subject<void>();
  readonly projectId = input.required<string>();
  readonly fullProject = input.required<boolean>();
  readonly pending = signal(false);
  readonly error = signal<string | null>(null);
  readonly pendingId = signal<string | null>(null);
  readonly ready = signal<{ file: Blob; name: string } | null>(null);

  ngOnChanges(): void {
    this.projectChanged.next();
    this.pending.set(false);
    this.pendingId.set(null);
    this.ready.set(null);
    this.error.set(null);
  }

  generate(): void {
    if (this.pending()) return;
    const projectId = this.projectId();
    const existingId = this.pendingId();
    this.pending.set(true);
    this.error.set(null);
    this.ready.set(null);

    // On a temporary failure, resume the existing job instead of queuing a duplicate.
    const request = existingId ? of(existingId) : this.store.requestReport(projectId);
    request
      .pipe(
        switchMap((id) => {
          this.pendingId.set(id);
          return this.store.waitForReport(projectId, id);
        }),
        takeUntil(this.projectChanged),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (file) => {
          this.ready.set({ file, name: `project-${projectId}-${this.pendingId()}.csv` });
          this.pendingId.set(null);
          this.pending.set(false);
        },
        error: (error: unknown) => {
          this.pending.set(false);
          const status = error instanceof HttpErrorResponse ? error.status : null;
          if (
            status === 0 ||
            status === 429 ||
            (status !== null && status >= 500) ||
            error instanceof TimeoutError
          ) {
            this.error.set(
              this.pendingId()
                ? 'The report is taking longer than expected or the connection was interrupted. Check again.'
                : 'Could not request the report. Please try again.',
            );
            return;
          }
          this.pendingId.set(null);
          const messages: Record<number, string> = {
            401: 'Sign in again to request a report.',
            403: 'You do not have permission to access this report.',
            404: 'The project or report is no longer available.',
            409: 'Report generation failed. Generate a new report.',
          };
          this.error.set(
            messages[status ?? -1] ?? 'Could not get a valid CSV report. Please try again.',
          );
        },
      });
  }

  download(): void {
    const report = this.ready();
    if (!report) return;
    const link = this.document.createElement('a');
    const url = URL.createObjectURL(report.file);
    link.href = url;
    link.download = report.name;
    this.document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
}
