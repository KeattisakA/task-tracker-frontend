import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthService } from '../../../core/auth/auth.service';
import { PROJECTS_ROUTES } from '../projects.routes';
import { ProjectDetail } from './project-detail';

describe('ProjectDetail tasks', () => {
  it('shows an admin all pages of tasks for the selected project on a direct visit', async () => {
    const admin = { id: 1, name: 'Admin', role: 'admin' };
    const project = { id: 24, name: 'Example project', owner: { id: 2, name: 'Member' } };

    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'projects', children: PROJECTS_ROUTES }], withComponentInputBinding()),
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

    http.expectOne('/api/users').flush({ data: [] });
    http.expectOne('/api/tasks').flush({
      data: [{
        id: 1,
        title: 'Unrelated task',
        status: 'todo',
        project: { id: 3, name: project.name },
      }],
      meta: { current_page: 1, last_page: 2, total: 21 },
    });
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
    expect(page.textContent).toContain('First project task');
    expect(page.textContent).toContain('Task found on page two');
    expect(page.textContent).not.toContain('Unrelated task');
    expect(detail.doneCount()).toBe(1);
    http.verify();
  });
});
