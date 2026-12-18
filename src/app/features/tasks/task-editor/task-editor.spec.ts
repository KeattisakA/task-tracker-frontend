import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthService } from '../../../core/auth/auth.service';
import { TASKS_ROUTES } from '../tasks.routes';
import { TaskEditor } from './task-editor';

describe('TaskEditor routes', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;
  const owner = { id: 3, name: 'Owner', email: 'owner@example.com', role: 'member' };
  const task = {
    id: 7,
    title: 'Existing task',
    status: 'todo',
    project: { id: 2, name: 'Project B', owner },
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'tasks', children: TASKS_ROUTES }], withComponentInputBinding()),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: { user: signal(owner), isAuthenticated: signal(true) },
        },
      ],
    });
    harness = await RouterTestingHarness.create();
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('creates in a selected project, displays a 422, then returns to the list on retry', async () => {
    await harness.navigateByUrl('/tasks/new', TaskEditor);
    http.expectOne('/api/users').flush({ data: [] });
    http.expectOne('/api/projects').flush({
      data: [{ id: 1, name: 'Other project', owner: { id: 9 } }],
      meta: { current_page: 1, last_page: 2 },
    });
    http.expectOne('/api/projects?page=2').flush({ data: [task.project] });
    harness.detectChanges();

    const page = harness.routeNativeElement!;
    const project = page.querySelector<HTMLSelectElement>('#tf-project')!;
    expect(Array.from(project.options, (option) => option.value)).toEqual(['', '2']);
    project.value = '2';
    project.dispatchEvent(new Event('change'));
    fillInput(page, '#tf-title', 'New task');
    fillInput(page, '#tf-due-date', '2000-01-01');
    submit(page);

    const rejected = http.expectOne({ method: 'POST', url: '/api/tasks' });
    expect(rejected.request.body).toMatchObject({ project_id: 2, title: 'New task' });
    rejected.flush(
      { errors: { due_date: ['Due date must be today or later.'] } },
      { status: 422, statusText: 'Unprocessable Entity' },
    );
    harness.detectChanges();
    expect(page.querySelector('#tf-due-date + .field-error')?.textContent)
      .toContain('Due date must be today or later.');
    expect(TestBed.inject(Router).url).toBe('/tasks/new');

    fillInput(page, '#tf-due-date', '');
    submit(page);
    http.expectOne({ method: 'POST', url: '/api/tasks' }).flush({ ...task, title: 'New task' });
    await expectReturnToList();
  });

  it('opens the edit route with existing values and returns to the list after a PUT', async () => {
    await harness.navigateByUrl('/tasks/7/edit', TaskEditor);
    http.expectOne({ method: 'GET', url: '/api/tasks/7' }).flush({ data: task });
    harness.detectChanges();

    const page = harness.routeNativeElement!;
    expect(page.querySelector<HTMLInputElement>('#tf-title')?.value).toBe('Existing task');
    fillInput(page, '#tf-title', 'Updated title');
    submit(page);

    const update = http.expectOne({ method: 'PUT', url: '/api/tasks/7' });
    expect(update.request.body).toMatchObject({ title: 'Updated title' });
    update.flush({ ...task, title: 'Updated title' });
    await expectReturnToList();
  });

  it('shows a permission alert when a member opens another member’s edit route', async () => {
    await harness.navigateByUrl('/tasks/8/edit', TaskEditor);
    http.expectOne('/api/tasks/8').flush(
      { message: 'This action is unauthorized.' },
      { status: 403, statusText: 'Forbidden' },
    );
    harness.detectChanges();

    expect(harness.routeNativeElement?.querySelector('[role="alert"]')?.textContent)
      .toContain('You do not have permission to edit this task.');
    expect(harness.routeNativeElement?.querySelector('form')).toBeNull();
  });

  async function expectReturnToList(): Promise<void> {
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/tasks');
    http.expectOne({ method: 'GET', url: '/api/tasks' }).flush({
      data: [],
      meta: { current_page: 1, last_page: 1, total: 0 },
    });
  }

  function fillInput(page: HTMLElement, selector: string, value: string): void {
    const input = page.querySelector<HTMLInputElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }

  function submit(page: HTMLElement): void {
    page.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
  }
});
