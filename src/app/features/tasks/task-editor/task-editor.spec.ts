import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthService } from '@core/auth/auth.service';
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
          useValue: {
            user: signal(owner),
            profileState: signal('ready'),
            isAuthenticated: signal(true),
          },
        },
      ],
    });
    harness = await RouterTestingHarness.create();
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('creates in a selected project, displays a 422, then returns to the list on retry', async () => {
    await harness.navigateByUrl('/tasks/new', TaskEditor);
    http.expectOne('/api/users').flush({ data: [owner, { ...owner, id: 8, role: 'admin' }] });
    http.expectOne('/api/projects').flush({
      data: [{ id: 1, name: 'Other project', owner: { id: 9 } }],
      meta: { current_page: 1, last_page: 2 },
    });
    http.expectOne('/api/projects?page=2').flush({ data: [task.project] });
    harness.detectChanges();

    const page = harness.routeNativeElement!;
    page.querySelector<HTMLElement>('#tf-project')!.click();
    harness.detectChanges();
    const options = document.querySelectorAll<HTMLElement>('mat-option');
    expect(Array.from(options, (option) => option.textContent.trim())).toEqual(['Project B']);
    options[0].click();
    await harness.fixture.whenStable();
    fillInput(page, '#tf-title', 'New task');
    fillInput(page, '#tf-due-date', '12/31/2099');
    submit(page);

    const rejected = http.expectOne({ method: 'POST', url: '/api/tasks' });
    expect(rejected.request.body).toMatchObject({
      project_id: 2,
      title: 'New task',
      due_date: '2099-12-31',
      assignee_id: null,
    });
    rejected.flush(
      { errors: { due_date: ['Date rejected by server.'] } },
      { status: 422, statusText: 'Unprocessable Entity' },
    );
    harness.detectChanges();
    expect(page.querySelector('#tf-due-date')?.closest('mat-form-field')?.textContent).toContain(
      'Date rejected by server.',
    );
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
    expect(update.request.body).toEqual({
      title: 'Updated title',
      status: 'todo',
      description: null,
    });
    update.flush({ ...task, title: 'Updated title' });
    await expectReturnToList();
  });

  it('shows a permission alert when a member opens another member’s edit route', async () => {
    await harness.navigateByUrl('/tasks/8/edit', TaskEditor);
    http
      .expectOne('/api/tasks/8')
      .flush({ message: 'This action is unauthorized.' }, { status: 403, statusText: 'Forbidden' });
    harness.detectChanges();

    expect(harness.routeNativeElement?.querySelector('[role="alert"]')?.textContent).toContain(
      'You do not have permission to edit this task.',
    );
    expect(harness.routeNativeElement?.querySelector('form')).toBeNull();
  });

  it.each([
    ['12/31/2099', '2099-12-31'],
    ['02/29/2096', '2096-02-29'],
    ['', null],
  ])('edits an existing due date using %s', async (value, expected) => {
    await harness.navigateByUrl('/tasks/7/edit', TaskEditor);
    http.expectOne('/api/tasks/7').flush({ data: { ...task, due_date: '2099-01-20' } });
    harness.detectChanges();
    const page = harness.routeNativeElement!;
    expect(page.querySelector<HTMLInputElement>('#tf-due-date')!.value).toContain('2099');
    fillInput(page, '#tf-due-date', value);
    submit(page);
    const update = http.expectOne({ method: 'PUT', url: '/api/tasks/7' });
    expect(update.request.body.due_date).toBe(expected);
    update.flush({ ...task, due_date: expected });
    await expectReturnToList();
  });

  it('allows edits to an overdue task without resubmitting the old date', async () => {
    await harness.navigateByUrl('/tasks/7/edit', TaskEditor);
    http.expectOne('/api/tasks/7').flush({ data: { ...task, due_date: '2000-01-01' } });
    harness.detectChanges();
    const page = harness.routeNativeElement!;
    fillInput(page, '#tf-title', 'Still working');
    submit(page);
    const update = http.expectOne({ method: 'PUT', url: '/api/tasks/7' });
    expect(update.request.body).not.toHaveProperty('due_date');
    update.flush({ ...task, due_date: '2000-01-01' });
    await expectReturnToList();
  });

  it('retries just the assignee list and preserves the draft', async () => {
    await harness.navigateByUrl('/tasks/new', TaskEditor);
    http.expectOne('/api/projects').flush({ data: [task.project] });
    harness.detectChanges();
    const page = harness.routeNativeElement!;
    expect(page.textContent).toContain('Loading users');
    fillInput(page, '#tf-title', 'Draft');
    http.expectOne('/api/users').flush({}, { status: 500, statusText: 'Error' });
    harness.detectChanges();
    expect(page.textContent).toContain('Failed to load users');
    expect(page.querySelector('#tf-assignee')).toBeNull();
    page.querySelector<HTMLButtonElement>('[role=alert] button')!.click();
    http.expectOne('/api/users').flush({ data: [owner] });
    harness.detectChanges();
    expect(page.querySelector('#tf-assignee')).toBeTruthy();
    expect(page.querySelector<HTMLInputElement>('#tf-title')!.value).toBe('Draft');
  });

  it.each(['new', '7/edit'])('recovers from a server failure on %s', async (route) => {
    await harness.navigateByUrl('/tasks/' + route, TaskEditor);
    const creating = route === 'new';
    if (creating) http.expectOne('/api/users').flush({ data: [owner] });
    const url = creating ? '/api/projects' : '/api/tasks/7';
    http.expectOne(url).flush({}, { status: 503, statusText: 'Unavailable' });
    harness.detectChanges();
    const page = harness.routeNativeElement!;
    page.querySelector<HTMLButtonElement>('[role=alert] button')!.click();
    harness.detectChanges();
    http.expectOne(url).flush({ data: creating ? [task.project] : task });
    harness.detectChanges();
    expect(page.querySelector('#tf-title')).toBeTruthy();
    expect(page.querySelector('[role=alert]')).toBeNull();
  });

  it.each(['02/30/2099', '02/29/2099', '04/31/2099', '2099-01-01', '13/10/2099'])(
    'blocks invalid typed date %s before PUT',
    async (value) => {
      await harness.navigateByUrl('/tasks/7/edit', TaskEditor);
      http.expectOne('/api/tasks/7').flush({ data: task });
      harness.detectChanges();
      const page = harness.routeNativeElement!;
      fillInput(page, '#tf-due-date', value);
      submit(page);
      harness.detectChanges();
      expect(page.textContent).toContain('Enter a valid date');
      http.expectNone('/api/tasks/7');
    },
  );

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
