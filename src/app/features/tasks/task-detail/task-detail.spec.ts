import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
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
    http.expectOne('/api/tasks/7').flush(
      { message: 'This action is unauthorized.' },
      { status: 403, statusText: 'Forbidden' },
    );
    fixture.detectChanges();

    const page: HTMLElement = fixture.nativeElement;
    expect(page.querySelector('[role="alert"]')?.textContent)
      .toContain('You do not have permission to view this task.');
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

  async function openTask(id: string): Promise<void> {
    fixture.componentRef.setInput('id', id);
    fixture.detectChanges();
    await fixture.whenStable();
    http.expectOne('/api/users').flush({ data: [] });
  }
});
