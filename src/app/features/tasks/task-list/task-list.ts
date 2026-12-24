import { TaskDueDate } from '../task-due-date';
import { EmptyState, ErrorState } from '../../../shared/ui/states';
import { HttpErrorResponse } from '@angular/common/http';
import { BreakpointObserver } from '@angular/cdk/layout';
import { ChangeDetectionStrategy, Component, inject, isDevMode, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  EMPTY,
  Subject,
  catchError,
  combineLatest,
  debounceTime,
  distinctUntilChanged,
  finalize,
  map,
  startWith,
  switchMap,
  tap,
} from 'rxjs';
import { TaskPage, TaskStatus } from '../../../shared/models/task';
import { TaskCard } from '../task-card/task-card';
import { TaskStore } from '../task.store';

@Component({
  imports: [
    TaskDueDate,
    EmptyState,
    ErrorState,
    ReactiveFormsModule,
    RouterLink,
    TaskCard,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatPaginatorModule,
    MatSelectModule,
    MatTableModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-task-list',
  styleUrls: ['./task-list.css', '../task-status.css'],
  templateUrl: './task-list.html',
})
export class TaskList {
  private readonly store = inject(TaskStore);
  private readonly pageRequests = new Subject<number>();
  private requestedPage = 1;
  readonly columns = ['title', 'project', 'status', 'assignee', 'dueDate', 'actions'];
  readonly isDesktop = toSignal(
    inject(BreakpointObserver)
      .observe('(min-width: 1024px)')
      .pipe(map((state) => state.matches)),
    { initialValue: false },
  );

  readonly search = new FormControl('', { nonNullable: true });
  readonly status = new FormControl<TaskStatus | ''>('', { nonNullable: true });
  readonly result = signal<TaskPage | null>(null);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);

  constructor() {
    const trace = isDevMode(); //traceจะเป็นfalseถ้าไม่เปิดDevMode เปิดdevmode เพื่อดูlog
    const searchTerms = this.search.valueChanges.pipe(
      tap((input) => {
        if (trace) {
          console.log(`[Tasks] Search input · value=${JSON.stringify(input)}`);
        }
      }),
      map((term) => term.trim()),
      debounceTime(300),
      startWith(this.search.value),
      distinctUntilChanged(),
      tap((search) => {
        if (trace) {
          console.log(`[Tasks] Search applied · search=${JSON.stringify(search)}`);
        }
      }),
    );
    const statuses = this.status.valueChanges.pipe(
      startWith(this.status.value),
      distinctUntilChanged(),
      tap((status) => {
        if (trace) {
          console.log(`[Tasks] Status applied · status=${status || 'all'}`);
        }
      }),
    );

    combineLatest([searchTerms, statuses])
      .pipe(
        switchMap(([search, status]) => {
          if (trace) {
            console.log(
              `[Tasks] Filters start at page 1 · search=${JSON.stringify(search)} · status=${status || 'all'}`,
            );
          }
          return this.pageRequests.pipe(
            startWith(1),
            switchMap((page) => {
              if (trace) {
                console.log(
                  `[Tasks] Load page · page=${page} · search=${JSON.stringify(search)} · status=${status || 'all'}`,
                );
              }
              this.requestedPage = page;
              this.loading.set(true);
              this.error.set(null);
              this.result.set(null);

              return this.store.listTasks(page, search, status).pipe(
                catchError((err: HttpErrorResponse) => {
                  if (trace) {
                    console.log(
                      `[Tasks] Request failed · page=${page} · HTTP status=${err.status}`,
                    );
                  }
                  this.error.set(err.error?.message ?? 'Failed to load tasks.');
                  return EMPTY;
                }),
                finalize(() => this.loading.set(false)),
              );
            }),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe((result) => {
        this.result.set(result);
        if (trace) {
          const { data, meta } = result;
          console.log(
            `[Tasks] Result saved for template · page=${meta?.current_page ?? '?'}/${meta?.last_page ?? '?'} · rows=${data.length} · total=${meta?.total ?? '?'}`,
          );
        }
      });
  }

  goToPage(page: number): void {
    if (isDevMode()) {
      const meta = this.result()?.meta;
      console.log(
        `[Tasks] Page requested · current_page=${meta?.current_page ?? '?'} · last_page=${meta?.last_page ?? '?'} · total=${meta?.total ?? '?'} · targetPage=${page}`,
      );
    }
    this.pageRequests.next(page);
  }

  retry(): void {
    this.goToPage(this.requestedPage);
  }
}
