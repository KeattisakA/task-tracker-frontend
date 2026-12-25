import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { ProjectList } from './project-list';

describe('ProjectList', () => {
  const first = {
    id: 1,
    name: 'Website',
    tasks_count: 2,
    done_tasks_count: 1,
    owner: { name: 'Ada' },
  };
  const second = { ...first, id: 2, tasks_count: 1, done_tasks_count: 0 };
  const page = (data: unknown[], current_page = 1, last_page = 1) => ({
    data,
    meta: { current_page, last_page, total: data.length },
  });

  function setup() {
    TestBed.configureTestingModule({
      imports: [ProjectList],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { isAuthenticated: signal(true) } },
      ],
    });
    const fixture = TestBed.createComponent(ProjectList);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const http = TestBed.inject(HttpTestingController);
    return { fixture, root, http };
  }
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('counts tasks by ID across pages and links to the correct project', () => {
    const { fixture, root, http } = setup();
    expect(root.textContent).toContain('Loading projects');
    http.expectOne('/api/projects').flush(page([first], 1, 2));
    http.expectOne('/api/projects?page=2').flush(page([second], 2, 2));
    http.expectNone((req) => req.url === '/api/tasks');
    fixture.detectChanges();
    const cards = root.querySelectorAll('app-project-card');
    expect(cards.length).toBe(2);
    expect(cards[0].textContent).toContain('1 / 2 tasks done');
    expect(cards[0].textContent).toContain('50%');
    expect(cards[1].textContent).toContain('0 / 1 tasks done');
    expect(cards[1].querySelector('a')?.getAttribute('href')).toBe('/projects/2');
  });

  it('retries a failed list and shows zero visible tasks', () => {
    const { fixture, root, http } = setup();
    http.expectOne('/api/projects').flush({}, { status: 500, statusText: 'Error' });
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('[role="alert"] button')!.click();
    http
      .expectOne('/api/projects')
      .flush(page([{ ...first, tasks_count: 0, done_tasks_count: 0 }]));
    fixture.detectChanges();
    expect(root.textContent).toContain('No visible tasks');
  });

  it('distinguishes a failed request from an empty list', () => {
    const { fixture, root, http } = setup();
    http
      .expectOne('/api/projects')
      .flush({ message: 'Unavailable' }, { status: 500, statusText: 'Error' });
    fixture.detectChanges();
    expect(root.textContent).toContain('Unavailable');
    expect(root.textContent).not.toContain('No projects yet');
  });

  it('validates creation, shows a 422 error and adds the saved card', () => {
    const { fixture, root, http } = setup();
    http.expectOne('/api/projects').flush(page([]));
    fixture.detectChanges();
    expect(root.textContent).toContain('No projects yet');
    root.querySelector<HTMLButtonElement>('header button')!.click();
    fixture.detectChanges();
    const submit = root.querySelector<HTMLButtonElement>('button[type=submit]')!;
    const name = fixture.componentInstance.form.controls.name;
    name.setValue('   ');
    submit.click();
    fixture.detectChanges();
    expect(root.textContent).toContain('Project name is required');
    name.setValue('Existing');
    submit.click();
    http
      .expectOne('/api/projects')
      .flush({ errors: { name: ['Already used'] } }, { status: 422, statusText: 'Invalid' });
    fixture.detectChanges();
    expect(root.textContent).toContain('Already used');
    name.setValue(' Website ');
    submit.click();
    fixture.detectChanges();
    expect(submit.disabled).toBe(true);
    const create = http.expectOne('/api/projects');
    expect(create.request.method).toBe('POST');
    expect(create.request.body.name).toBe('Website');
    create.flush(first);
    fixture.detectChanges();
    expect(root.querySelector('form')).toBeNull();
    expect(root.querySelector('app-project-card')?.textContent).toContain('Website');
  });
});
