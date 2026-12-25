import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

@Component({
  selector: 'app-empty-state',
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="empty" role="status">
      <mat-icon fontSet="material-symbols-outlined">{{ icon() }}</mat-icon>
      <h2>{{ title() }}</h2>
      @if (message()) {
        <p>{{ message() }}</p>
      }
      <ng-content />
    </div>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    .empty {
      display: grid;
      justify-items: center;
      gap: 8px;
      padding: 32px 16px;
      text-align: center;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      overflow-wrap: anywhere;
    }
    h2 {
      font: var(--mat-sys-title-medium);
    }
    p {
      color: var(--text-muted);
    }
    mat-icon {
      color: var(--primary);
    }
  `,
})
export class EmptyState {
  readonly title = input.required<string>();
  readonly message = input('');
  readonly icon = input('task_alt');
}

@Component({
  selector: 'app-error-state',
  imports: [MatButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="alert" role="alert">
      <div>
        @if (title()) {
          <h1>{{ title() }}</h1>
        }
        @if (message()) {
          <p>{{ message() }}</p>
        }
      </div>
      @if (retryable()) {
        <button matButton="text" type="button" (click)="retry.emit()">Retry</button>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    .alert {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 12px 16px;
      border-radius: var(--radius-sm);
      background: var(--mat-sys-error-container);
      color: var(--mat-sys-on-error-container);
      overflow-wrap: anywhere;
    }
    h1 {
      font: var(--mat-sys-title-large);
    }
  `,
})
export class ErrorState {
  readonly title = input('');
  readonly message = input('');
  readonly retryable = input(false);
  readonly retry = output<void>();
}
