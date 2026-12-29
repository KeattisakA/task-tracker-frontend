import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthService } from '@core/auth/auth.service';
import { PROJECTS_ROUTES } from '../projects.routes';
import { ProjectDetail } from './project-detail';

describe('ProjectDetail tasks', () => {
  it('shows an admin all pages of tasks for the selected project on a direct visit', async () => {
    const admin = { id: 1, name: 'Admin', role: 'admin' };
    const project = { id: 24, name: 'Example project', owner: { id: 2, name: 'Member' } };

    TestBed.configureTestingModule({
      providers: [
        provideRouter(
          [{ path: 'projects', children: PROJECTS_ROUTES }],
          withComponentInputBinding(),
        ),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: { user: signal(admin), isAuthenticated: signal(true) },
        },
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    const harness = await RouterTestingHarness.create();
    const detail = await harness.navigateByUrl('/projects/24', ProjectDetail);

    http.expectNone('/api/users');
    http.expectNone('/api/tasks');
    http.expectNone('/api/projects');
    http.expectOne('/api/projects/24').flush({ data: project });
    http.expectOne('/api/tasks?project_id=24').flush({
      data: Array.from({ length: 20 }, (_, index) => ({
        id: 31 + index,
        title: index === 0 ? 'First project task' : `Project task ${index + 1}`,
        status: index === 0 ? 'done' : 'todo',
        project,
      })),
      meta: { current_page: 1, last_page: 2, total: 21 },
    });
    http.expectOne('/api/tasks?page=2&project_id=24').flush({
      data: [{ id: 52, title: 'Task found on page two', status: 'todo', project }],
      meta: { current_page: 2, last_page: 2, total: 21 },
    });
    harness.detectChanges();

    const page = harness.routeNativeElement!;
    expect(page.querySelectorAll('app-task-card')).toHaveLength(21);
    expect(page.querySelector('app-project-report')?.textContent).toContain('All project tasks');
    expect(page.textContent).toContain('First project task');
    expect(page.textContent).toContain('Task found on page two');
    expect(page.textContent).not.toContain('Unrelated task');
    expect(detail.doneCount()).toBe(1);
    http.verify();
  });
});

describe('ProjectDetail management', () => {
  const project = { id: 24, name: 'Portal', description: 'Draft', owner: { id: 2, name: 'Ada' } };
  const empty = { data: [], meta: { current_page: 1, last_page: 1, total: 0 } };
  const tasksUrl = '/api/tasks?project_id=24';
  const projectUrl = '/api/projects/24';

  function setup(userId = 2) {
    TestBed.configureTestingModule({
      imports: [ProjectDetail],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: { user: signal({ id: userId, role: 'member' }), isAuthenticated: signal(true) },
        },
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(ProjectDetail);
    fixture.componentRef.setInput('id', '24');
    fixture.detectChanges();
    http.expectNone('/api/tasks');
    const root: HTMLElement = fixture.nativeElement;
    const detail = fixture.componentInstance;
    return { http, fixture, root, detail };
  }

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('lets a member retry loading tasks without exposing management controls', () => {
    const { http, fixture, root } = setup(3);
    http.expectOne(projectUrl).flush({ data: project });
    http
      .expectOne(tasksUrl)
      .flush({ message: 'Tasks unavailable' }, { status: 500, statusText: 'Error' });
    fixture.detectChanges();
    expect(root.textContent).toContain('Portal');
    expect(root.textContent).toContain('Tasks unavailable');
    root.querySelector<HTMLButtonElement>('[role="alert"] button')!.click();
    http.expectOne(tasksUrl).flush(empty);
    fixture.detectChanges();
    expect(root.textContent).toContain('No visible tasks');
    expect(root.querySelector('header button')).toBeNull();
    expect(root.querySelector('app-project-report')?.textContent).toContain(
      'Only tasks assigned to you',
    );
    expect(root.querySelector('app-project-report button')).not.toBeNull();
    http.expectNone('/api/users');
  });

  it('shows the full report action only after the owner loads the project', () => {
    const { http, fixture, root } = setup();
    expect(root.querySelector('app-project-report')).toBeNull();
    http.expectOne(projectUrl).flush({ data: project });
    http.expectOne(tasksUrl).flush(empty);
    fixture.detectChanges();
    expect(root.querySelector('app-project-report')?.textContent).toContain('All project tasks');
    root.querySelector<HTMLButtonElement>('app-project-report button')!.click();
    http
      .expectOne({ method: 'POST', url: projectUrl + '/report' })
      .flush({}, { status: 403, statusText: 'Forbidden' });
    fixture.detectChanges();
    expect(root.querySelector('app-project-report [role="alert"]')?.textContent).toContain(
      'permission',
    );
  });

  it('retries a project request, then validates edits and clears the description', () => {
    const { http, fixture, root, detail } = setup();
    http.expectOne(projectUrl).flush({}, { status: 500, statusText: 'Error' });
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('[role="alert"] button')!.click();
    http.expectOne(projectUrl).flush({ data: project });
    http.expectOne(tasksUrl).flush(empty);
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('.actions button')!.click();
    fixture.detectChanges();
    const submit = root.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    detail.editForm.setValue({ name: '  ', description: '' });
    submit.click();
    http.expectNone(projectUrl);
    detail.editForm.controls.name.setValue('New name');
    submit.click();
    http
      .expectOne(projectUrl)
      .flush({ errors: { name: ['Already taken'] } }, { status: 422, statusText: 'Invalid' });
    fixture.detectChanges();
    expect(root.textContent).toContain('Already taken');
    detail.editForm.controls.name.setValue('Updated');
    submit.click();
    const update = http.expectOne({ method: 'PUT', url: projectUrl });
    expect(update.request.body).toEqual({ name: 'Updated', description: null });
    update.flush({ ...project, name: 'Updated', description: null });
    fixture.detectChanges();
    expect(root.querySelector('h1')?.textContent).toContain('Updated');
    expect(root.querySelector('form')).toBeNull();
  });

  it('creates a task for the selected project and updates progress', () => {
    const { http, fixture, root, detail } = setup();
    http.expectOne(projectUrl).flush({ data: project });
    http.expectOne(tasksUrl).flush(empty);
    fixture.detectChanges();
    detail.openTaskForm();
    http.expectOne('/api/users').flush({ data: [] });
    fixture.detectChanges();
    const title = root.querySelector<HTMLInputElement>('#tf-title')!;
    title.value = 'Review';
    title.dispatchEvent(new Event('input'));
    root.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    const request = http.expectOne({ method: 'POST', url: '/api/tasks' });
    expect(request.request.body.project_id).toBe(24);
    request.flush({ id: 11, title: 'Review', status: 'done', project });
    fixture.detectChanges();
    expect(root.textContent).toContain('100%');
    expect(root.querySelector('app-task-form')).toBeNull();
    expect(root.querySelector('app-task-card')?.textContent).toContain('Review');
  });

  it('deletes only after confirmation and returns to Projects', async () => {
    const { http, fixture, root } = setup();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    http.expectOne(projectUrl).flush({ data: project });
    http.expectOne(tasksUrl).flush(empty);
    fixture.detectChanges();
    const open = root.querySelector<HTMLButtonElement>('.danger')!;
    for (const index of [0, 1]) {
      open.click();
      await fixture.whenStable();
      const dialog = document.querySelector('mat-dialog-container')!;
      expect(dialog.textContent).toContain('Portal');
      http.expectNone(projectUrl);
      dialog.querySelectorAll('button')[index].click();
      await vi.waitFor(() => expect(dialog.isConnected).toBe(false));
      await fixture.whenStable();
      if (index === 0) http.expectNone(projectUrl);
    }
    http.expectOne({ method: 'DELETE', url: projectUrl }).flush({});
    expect(navigate).toHaveBeenCalledWith(['/projects']);
  });
});
