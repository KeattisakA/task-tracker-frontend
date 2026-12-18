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

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TaskList],
      providers: [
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
    const pagingButtons = fixture.nativeElement.querySelectorAll('nav button');
    expect(pagingButtons[0].disabled).toBe(true);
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
    expect(fixture.nativeElement.querySelectorAll('nav button')[1].disabled).toBe(true);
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
});
