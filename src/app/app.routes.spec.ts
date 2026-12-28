import { AuthService } from '@core/auth/auth.service';
import { TaskStore } from '@features/tasks/task.store';
import { ProjectStore } from '@features/projects/project.store';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from './app.routes';
import { authInterceptor } from '@core/auth/auth.interceptor';

describe('Authentication routes', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;
  let storedAuth: Map<string, string | null>;

  beforeEach(async () => {
    storedAuth = new Map(
      ['auth_token', 'auth_user'].map((key) => [key, localStorage.getItem(key)]),
    );
    for (const key of storedAuth.keys()) {
      localStorage.removeItem(key);
    }

    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    harness = await RouterTestingHarness.create();
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    for (const [key, value] of storedAuth) {
      if (value === null) {
        localStorage.removeItem(key);
      } else {
        localStorage.setItem(key, value);
      }
    }
    http.verify();
  });

  it('allows a guest to open login and redirects a guest away from tasks', async () => {
    await harness.navigateByUrl('/login');
    expect(TestBed.inject(Router).url).toBe('/login');
    expect(harness.routeNativeElement?.querySelector('app-login')).not.toBeNull();

    await harness.navigateByUrl('/tasks');
    expect(TestBed.inject(Router).url).toBe('/login');
    expect(harness.routeNativeElement?.querySelector('app-login')).not.toBeNull();
    http.expectNone('/api/tasks');
  });

  it.each([
    '/tasks/1dwad',
    '/tasks/1dwad/edit',
    '/tasks/abc',
    '/tasks/-1',
    '/tasks/1.5',
    '/tasks/1;id=1dwad',
    '/projects/1abc',
  ])('shows the wildcard 404 without loading a record for %s', async (url) => {
    localStorage.setItem('auth_token', 'active-token');
    await harness.navigateByUrl(url);
    http.expectOne('/api/me').flush({ data: { id: 1, role: 'admin' } });
    http.expectOne('/api/tasks/done-count').flush({ done_count: 0 });
    harness.detectChanges();
    expect(harness.routeNativeElement?.querySelector('app-not-found h1')?.textContent).toContain(
      'Page Not Found',
    );
    http.expectNone((request) => /^\/api\/(tasks|projects)\//.test(request.url));
  });

  it('opens the task list when clicking Tasks in the Projects sidebar', async () => {
    localStorage.setItem('auth_token', 'active-token');
    await harness.navigateByUrl('/projects');
    http.expectOne('/api/me').flush({ data: { id: 1, role: 'member' } });
    http.expectOne('/api/tasks/done-count').flush({ done_count: 0 });
    http.expectOne('/api/projects').flush({ data: [] });
    harness.detectChanges();
    const root = harness.routeNativeElement!;
    expect(root.querySelector('app-project-list')).toBeTruthy();
    const tasks = root.querySelector<HTMLAnchorElement>('app-sidebar a[href="/tasks"]')!;
    tasks.querySelector('span')!.click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(TestBed.inject(Router).url).toBe('/tasks');
    http.expectOne('/api/tasks').flush({
      data: [],
      meta: { current_page: 1, last_page: 1, total: 0 },
    });
    expect(root.querySelector('app-task-list')).toBeTruthy();
    expect(root.querySelector('app-project-list')).toBeNull();
    expect(tasks.getAttribute('aria-current')).toBe('page');
  });

  it('links login to registration and starts a session using the returned token', async () => {
    await harness.navigateByUrl('/login');
    const root = harness.routeNativeElement!;
    root.querySelector<HTMLAnchorElement>('app-login a[href="/register"]')!.click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(TestBed.inject(Router).url).toBe('/register');
    expect(root.querySelector('app-register a[href="/login"]')).toBeTruthy();
    const account = {
      name: 'มะลิ',
      email: 'mali@example.test',
      password: 'test-pass',
      password_confirmation: 'test-pass',
    };
    for (const [field, value] of Object.entries(account)) {
      const input = root.querySelector<HTMLInputElement>(`app-register #${field}`)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
    root.querySelector<HTMLButtonElement>('app-register button[type="submit"]')!.click();
    const request = http.expectOne({ method: 'POST', url: '/api/register' });
    expect(request.request.body).toEqual(account);
    expect(request.request.headers.has('Authorization')).toBe(false);
    request.flush({ access_token: 'new-token', token_type: 'Bearer' });
    const profile = http.expectOne('/api/me');
    expect(profile.request.headers.get('Authorization')).toBe('Bearer new-token');
    profile.flush({ data: { id: 7, name: account.name, email: account.email, role: 'member' } });
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(TestBed.inject(Router).url).toBe('/tasks');
    expect(localStorage.getItem('auth_token')).toBe('new-token');
    expect(TestBed.inject(AuthService).user()?.name).toBe(account.name);
    http.expectOne('/api/tasks/done-count').flush({ done_count: 0 });
    http
      .expectOne('/api/tasks')
      .flush({ data: [], meta: { current_page: 1, last_page: 1, total: 0 } });
  });

  it.each(['/login', '/register'])(
    'redirects a user with a stored token from %s to tasks',
    async (url) => {
      localStorage.setItem('auth_token', 'active-token');
      await harness.navigateByUrl(url);

      expect(TestBed.inject(Router).url).toBe('/tasks');
      http.expectOne('/api/me').flush({ data: { id: 1, name: 'User', role: 'member' } });
      http.expectOne('/api/tasks/done-count').flush({ done_count: 27 });
      const tasks = http.expectOne('/api/tasks');
      expect(tasks.request.headers.get('Authorization')).toBe('Bearer active-token');
      tasks.flush({ data: [], meta: { current_page: 1, last_page: 1, total: 0 } });
      harness.detectChanges();
      expect(harness.routeNativeElement?.querySelector('.done')?.textContent).toContain('Done: 27');
    },
  );

  it.each([false, true])(
    'retries only /me after a failure with cached profile=%s',
    async (cached) => {
      const owner = { id: 1, name: 'Owner', role: 'member' };
      localStorage.setItem('auth_token', 'active-token');
      if (cached) localStorage.setItem('auth_user', JSON.stringify(owner));
      await harness.navigateByUrl('/tasks/new');
      http.expectOne('/api/tasks/done-count').flush({ done_count: 0 });
      http.expectOne('/api/projects').flush({ data: [{ id: 1, name: 'Portal', owner }] });
      http.expectOne('/api/users').flush({ data: [owner] });
      http.expectOne('/api/me').flush({}, { status: 503, statusText: 'Unavailable' });
      harness.detectChanges();
      const root = harness.routeNativeElement!;
      expect(root.textContent).toContain('Could not load your account details');
      root.querySelector<HTMLButtonElement>('[role=alert] button')!.click();
      harness.detectChanges();
      expect(root.textContent).toContain('Waiting for your account details');
      http.expectOne('/api/me').flush({ data: owner });
      harness.detectChanges();
      expect(root.querySelector('#tf-title')).toBeTruthy();
      expect(root.querySelector('.done')?.textContent).toContain('Done: 0');
    },
  );

  it('times out a stalled profile and prevents duplicate retries', async () => {
    localStorage.setItem('auth_token', 'active-token');
    vi.useFakeTimers();
    try {
      const auth = TestBed.inject(AuthService);
      await Promise.resolve();
      const stalled = http.expectOne('/api/me');
      vi.advanceTimersByTime(15_000);
      expect(stalled.cancelled).toBe(true);
      expect(auth.profileState()).toBe('failed');
      auth.loadCurrentUser();
      auth.loadCurrentUser();
      http.expectOne('/api/me').flush({ data: { id: 1, role: 'member' } });
      expect(auth.profileState()).toBe('ready');
    } finally {
      vi.useRealTimers();
    }
  });

  it('retries header totals and refreshes after task changes and project deletion', async () => {
    localStorage.setItem('auth_token', 'active-token');
    await harness.navigateByUrl('/tasks');
    const countUrl = '/api/tasks/done-count';
    http.expectOne('/api/me').flush({ data: { id: 1, role: 'member' } });
    http.expectOne('/api/tasks').flush({
      data: [{ id: 5, title: 'A', status: 'todo' }],
      meta: { current_page: 1, last_page: 2, total: 40 },
    });
    http.expectOne(countUrl).flush({}, { status: 500, statusText: 'Error' });
    harness.detectChanges();
    const root = harness.routeNativeElement!;
    root
      .querySelector<HTMLButtonElement>('[aria-label="Retry loading completed task count"]')!
      .click();
    http.expectOne(countUrl).flush({ done_count: 24 });
    harness.detectChanges();
    expect(root.querySelector('.done')?.textContent).toContain('Done: 24');
    TestBed.inject(TaskStore).updateStatus('5', 'done').subscribe();
    http.expectOne('/api/tasks/5/status').flush({ data: { id: 5, status: 'done' } });
    const pending = http.expectOne(countUrl);
    TestBed.inject(ProjectStore).deleteProject('7').subscribe();
    http.expectOne('/api/projects/7').flush({});
    expect(pending.cancelled).toBe(true);
    http.expectOne(countUrl).flush({ done_count: 21 });
    harness.detectChanges();
    expect(root.querySelector('.done')?.textContent).toContain('Done: 21');
  });

  it('allows login again once the API rejects a stored token', async () => {
    localStorage.setItem('auth_token', 'expired-token');
    await harness.navigateByUrl('/login');
    http.expectOne('/api/tasks/done-count').flush({ done_count: 0 });
    http.expectOne('/api/tasks').flush({
      data: [],
      meta: { current_page: 1, last_page: 1, total: 0 },
    });
    http
      .expectOne('/api/me')
      .flush({ message: 'Unauthenticated.' }, { status: 401, statusText: 'Unauthorized' });

    await harness.fixture.whenStable();
    expect(localStorage.getItem('auth_token')).toBeNull();
    expect(TestBed.inject(Router).url).toBe('/login');
  });
});
