import { BreakpointObserver } from '@angular/cdk/layout';
import { BehaviorSubject } from 'rxjs';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { TaskList } from './task-list';

describe('TaskList', () => {
  let component: TaskList;
  let fixture: ComponentFixture<TaskList>;
  let http: HttpTestingController;
  let desktop: BehaviorSubject<{ matches: boolean }>;

  beforeEach(async () => {
    desktop = new BehaviorSubject<{ matches: boolean }>({ matches: true });
    await TestBed.configureTestingModule({
      imports: [TaskList],
      providers: [
        { provide: BreakpointObserver, useValue: { observe: () => desktop } },
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { isAuthenticated: signal(true) } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TaskList);
    component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    http.verify();
  });

  it('debounces search, ignores duplicates, and cancels an older request', () => {
    vi.useFakeTimers();
    const logs = vi.spyOn(console, 'log').mockImplementation(() => {});
    http.expectOne('/api/tasks').flush({
      data: [],
      meta: { current_page: 1, last_page: 1, total: 0 },
    });

    component.search.setValue('l');
    vi.advanceTimersByTime(100);
    component.search.setValue('lo');
    component.search.setValue('login');
    vi.advanceTimersByTime(299);
    expect(logs).toHaveBeenCalledWith('[Tasks] Search input · value="login"');
    expect(logs).not.toHaveBeenCalledWith('[Tasks] Search applied · search="login"');
    http.expectNone((req) => req.params.has('search'));
    vi.advanceTimersByTime(1);
    expect(logs).toHaveBeenCalledWith('[Tasks] Search applied · search="login"');
    const older = http.expectOne('/api/tasks?search=login');

    component.search.setValue('deploy');
    vi.advanceTimersByTime(300);
    expect(older.cancelled).toBe(true);
    http.expectOne('/api/tasks?search=deploy').flush({
      data: [{ id: 7, title: 'Deploy API', status: 'doing' }],
      meta: { current_page: 1, last_page: 1, total: 1 },
    });
    expect(component.result()?.data[0].title).toBe('Deploy API');

    component.search.setValue(' deploy ');
    vi.advanceTimersByTime(300);
    http.expectNone((req) => req.params.has('search'));
  });

  it('takes the next page from meta and resets to page one when status changes', () => {
    const logs = vi.spyOn(console, 'log').mockImplementation(() => {});
    http.expectOne('/api/tasks').flush({
      data: [{ id: 1, title: 'Page one', status: 'todo' }],
      meta: { current_page: 1, last_page: 2, total: 21 },
    });
    fixture.detectChanges();
    const pagingButtons = fixture.nativeElement.querySelectorAll('mat-paginator button');
    expect(pagingButtons[0].getAttribute('aria-disabled')).toBe('true');
    pagingButtons[0].click();
    http.expectNone(req => req.url === '/api/tasks');
    pagingButtons[1].click();
    expect(logs).toHaveBeenCalledWith(
      '[Tasks] Page requested · current_page=1 · last_page=2 · total=21 · targetPage=2',
    );
    expect(logs).toHaveBeenCalledWith('[Tasks][HTTP] GET prepared · GET /api/tasks?page=2');

    http.expectOne('/api/tasks?page=2').flush({
      data: [{ id: 21, title: 'Page two', status: 'done' }],
      meta: { current_page: 2, last_page: 2, total: 21 },
    });
    fixture.detectChanges();
    const next = fixture.nativeElement.querySelectorAll('mat-paginator button')[1];
    expect(next.getAttribute('aria-disabled')).toBe('true');
    next.click();
    http.expectNone(req => req.url === '/api/tasks');
    expect(logs).toHaveBeenCalledWith(
      '[Tasks][HTTP] Response mapped · page=2/2 · rows=1 · total=21\n' +
        '  #21 · title="Page two" · status=done',
    );

    component.status.setValue('done');
    expect(logs).toHaveBeenCalledWith('[Tasks] Status applied · status=done');
    expect(logs).toHaveBeenCalledWith('[Tasks] Filters start at page 1 · search="" · status=done');
    http.expectOne('/api/tasks?status=done').flush({
      data: [{ id: 21, title: 'Page two', status: 'done' }],
      meta: { current_page: 1, last_page: 1, total: 1 },
    });
    expect(component.result()?.meta.current_page).toBe(1);
  });

  it('switches between table and cards without fetching the page again', () => {
    http.expectOne('/api/tasks').flush({
      data: [
        {
          id: 9,
          title: 'Review',
          status: 'doing',
          project: { name: 'Website' },
          assignee: { name: 'Ada' },
          due_date: '2030-06-01',
        },
      ],
      meta: { current_page: 1, last_page: 1, total: 1 },
    });
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const table = root.querySelector('table')!;
    expect(table.textContent).toContain('Ada');
    expect(table.textContent).toContain('2030-06-01');
    expect(table.querySelector('a')?.getAttribute('href')).toBe('/tasks/9');
    expect(root.querySelector('app-task-card')).toBeNull();
    desktop.next({ matches: false });
    fixture.detectChanges();
    expect(root.querySelector('table')).toBeNull();
    expect(root.querySelector('app-task-card')?.textContent).toContain('Review');
    expect(root.querySelector('mat-paginator')).toBeNull();
  });

  it('retries a failed filter and shows the filtered empty state', () => {
    const root: HTMLElement = fixture.nativeElement;
    fixture.detectChanges();
    expect(root.textContent).toContain('Loading tasks');
    http
      .expectOne('/api/tasks')
      .flush({ data: [], meta: { current_page: 1, last_page: 1, total: 0 } });
    fixture.detectChanges();
    expect(root.textContent).toContain('No tasks yet');
    component.status.setValue('doing');
    http
      .expectOne('/api/tasks?status=doing')
      .flush({ message: 'Unavailable' }, { status: 500, statusText: 'Error' });
    fixture.detectChanges();
    expect(root.querySelector('[role="alert"]')?.textContent).toContain('Unavailable');
    root.querySelector<HTMLButtonElement>('.alert button')!.click();
    http
      .expectOne('/api/tasks?status=doing')
      .flush({ data: [], meta: { current_page: 1, last_page: 1, total: 0 } });
    fixture.detectChanges();
    expect(root.textContent).toContain('No matching tasks.');
  });
});
