import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { defer, map, repeat, shareReplay, startWith, timer } from 'rxjs';
import { Task } from '@shared/models/task';

// One timer shared by all visible dates, recalculated at each local midnight.
const today$ = defer(() => {
  const midnight = new Date();
  midnight.setHours(24, 0, 0, 0);
  return timer(midnight);
}).pipe(
  repeat(),
  startWith(0),
  map(() => {
    const now = new Date();
    return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  }),
  shareReplay({ bufferSize: 1, refCount: true }),
);

@Component({
  selector: 'app-task-due-date',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (state(); as due) {
      <span [attr.data-due]="due.kind">
        @if (!compact() && due.kind !== 'none') {
          <time [attr.datetime]="task().dueDate">{{ task().dueDate }}</time>
        }
        <strong>{{ due.label }}</strong>
      </span>
    }
  `,
  styles: `
    :host {
      display: inline-block;
      max-width: 100%;
    }
    span {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0 8px;
      max-width: 100%;
      padding: 4px 9px;
      border-radius: var(--radius-sm);
      color: var(--primary);
      background: var(--primary-soft);
      font: var(--mat-sys-label-medium);
      overflow-wrap: anywhere;
    }
    time {
      font: var(--mat-sys-label-large);
      font-variant-numeric: tabular-nums;
    }
    strong {
      font-weight: 600;
    }
    [data-due='overdue'] {
      color: #991b1b;
      background: #fee2e2;
    }
    [data-due='today'] {
      color: #9a3412;
      background: #ffedd5;
    }
    [data-due='soon'] {
      color: #765000;
      background: #fff2c7;
    }
    [data-due='done'] {
      color: #166534;
      background: #dcfce7;
    }
    [data-due='none'] {
      color: #475569;
      background: #eef2f7;
    }
  `,
})
export class TaskDueDate {
  readonly compact = input(false);
  readonly task = input.required<Pick<Task, 'dueDate' | 'status'>>();
  private readonly today = toSignal(today$, { requireSync: true });

  readonly state = computed(() => {
    const { dueDate, status } = this.task();
    if (!dueDate || dueDate === '-') return { kind: 'none', label: 'No due date' };
    if (status === 'done') return { kind: 'done', label: 'Completed' };

    // Compare calendar days without shifting the API's YYYY-MM-DD across time zones.
    const days = (Date.parse(dueDate) - this.today()) / 86_400_000;
    if (days < 0) return { kind: 'overdue', label: 'Overdue' };
    if (days === 0) return { kind: 'today', label: 'Due today' };
    if (days === 1) return { kind: 'soon', label: 'Tomorrow' };
    if (days <= 3) return { kind: 'soon', label: 'In ' + days + ' days' };
    return { kind: 'upcoming', label: 'Upcoming' };
  });
}
