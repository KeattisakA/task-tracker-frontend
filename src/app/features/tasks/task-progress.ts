import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Subject, catchError, map, of, startWith, switchMap, timeout } from 'rxjs';
import { environment } from '../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class TaskProgress {
  private readonly http = inject(HttpClient);
  private readonly refreshes = new Subject<void>();

  readonly doneCount$ = this.refreshes.pipe(
    startWith(undefined),
    switchMap(() =>
      this.http.get<{ done_count: number }>(environment.apiUrl + '/tasks/done-count').pipe(
        timeout(15_000),
        map(({ done_count }) => done_count ?? null),
        catchError(() => of(null)),
        startWith(undefined),
      ),
    ),
  );

  refresh(): void {
    this.refreshes.next();
  }
}
