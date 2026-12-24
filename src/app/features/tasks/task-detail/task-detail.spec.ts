import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { TaskStore } from '../task.store';
import { TaskDetail } from './task-detail';

describe('TaskDetail', () => {
  let fixture: ComponentFixture<TaskDetail>;
  let http: HttpTestingController;
  const member = { id: 1, name: 'Member A', role: 'member' };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TaskDetail],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: { isAuthenticated: signal(true), user: signal(member) },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TaskDetail);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('shows a permission alert and hides cached details if the API returns 403', async () => {
    TestBed.inject(TaskStore).loadTaskById('7').subscribe();
    http.expectOne('/api/tasks/7').flush({
      data: {
        id: 7,
        title: 'Cached task',
        status: 'todo',
        project: { id: 1, name: 'Project A', owner: member },
      },
    });

    await openTask('7');
    http
      .expectOne('/api/tasks/7')
      .flush({ message: 'This action is unauthorized.' }, { status: 403, statusText: 'Forbidden' });
    fixture.detectChanges();

    const page: HTMLElement = fixture.nativeElement;
    expect(page.querySelector('[role="alert"]')?.textContent).toContain(
      'You do not have permission to view this task.',
    );
    expect(page.textContent).not.toContain('Cached task');
    expect(page.querySelector('.edit-link')).toBeNull();
  });

  it('shows Task Not Found when the API returns 404', async () => {
    await openTask('99');
    http.expectOne('/api/tasks/99').flush({}, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();

    const page: HTMLElement = fixture.nativeElement;
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('Task Not Found');
  });

  const owner = { id: 2, name: 'Owner', role: 'member' };
  const task = {
    id: 7,
    title: 'Review',
    due_date: '2000-01-01',
    status: 'todo',
    assignee: member,
    project: { id: 3, name: 'Portal', owner },
  };

  it('lets an assignee change status and preserves the old status on failure', async () => {
    await openTask('7');
    http.expectOne('/api/tasks/7').flush({ data: task });
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('.edit-link, .danger, form')).toBeNull();
    const done = root.querySelectorAll('button')[2];
    done.click();
    fixture.detectChanges();
    expect(done.disabled).toBe(true);
    http
      .expectOne('/api/tasks/7/status')
      .flush({ message: 'Try again' }, { status: 500, statusText: 'Error' });
    fixture.detectChanges();
    expect(root.querySelector('.badge')?.textContent).toContain('todo');
    expect(root.textContent).toContain('Try again');
    expect(root.querySelector('[data-due="overdue"]')).toBeTruthy();
    done.click();
    const patch = http.expectOne({ method: 'PATCH', url: '/api/tasks/7/status' });
    expect(patch.request.body).toEqual({ status: 'done' });
    patch.flush({ data: { ...task, status: 'done' } });
    fixture.detectChanges();
    expect(root.querySelector('.badge')?.textContent).toContain('done');
    expect(root.querySelector('[data-due="done"]')).toBeTruthy();
  });

  async function openAsOwner() {
    await openTask('7');
    http
      .expectOne('/api/tasks/7')
      .flush({ data: { ...task, project: { ...task.project, owner: member } } });
    fixture.detectChanges();
    http.expectOne('/api/users').flush({ data: [member, owner, { id: 4, role: 'admin' }] });
    fixture.detectChanges();
  }

  it('lets owners assign a different member and displays 422 errors', async () => {
    await openAsOwner();
    const detail = fixture.componentInstance;
    expect(detail.assignableUsers()).toEqual([owner]);
    detail.assignForm.controls.assignee_id.setValue('2');
    const submit = fixture.nativeElement.querySelector('button[type="submit"]');
    submit.click();
    const req = http.expectOne('/api/tasks/7/assign');
    expect(req.request.body).toEqual({ assignee_id: 2 });
    req.flush(
      { errors: { assignee_id: ['Not available'] } },
      { status: 422, statusText: 'Invalid' },
    );
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Not available');
    detail.assignForm.controls.assignee_id.setValue('2');
    submit.click();
    http.expectOne('/api/tasks/7/assign').flush({ data: { ...task, assignee: owner } });
    fixture.detectChanges();
    expect(detail.task().assignee).toBe('Owner');
  });

  it('waits for confirmation before deleting and returns to tasks', async () => {
    await openAsOwner();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    for (const index of [0, 1]) {
      fixture.nativeElement.querySelector('.danger').click();
      await fixture.whenStable();
      const dialog = document.querySelector('mat-dialog-container')!;
      expect(dialog.textContent).toContain('Review');
      http.expectNone('/api/tasks/7');
      dialog.querySelectorAll('button')[index].click();
      await vi.waitFor(() => expect(dialog.isConnected).toBe(false));
      if (index === 0) http.expectNone('/api/tasks/7');
    }
    http.expectOne({ method: 'DELETE', url: '/api/tasks/7' }).flush({});
    expect(navigate).toHaveBeenCalledWith(['/tasks']);
  });

  async function openTask(id: string): Promise<void> {
    fixture.componentRef.setInput('id', id);
    fixture.detectChanges();
    await fixture.whenStable();
    http.expectNone('/api/users');
  }
});
