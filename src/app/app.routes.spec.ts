import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from './app.routes';
import { authInterceptor } from './core/auth/auth.interceptor';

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

  it('redirects a user with a stored token from login to tasks', async () => {
    localStorage.setItem('auth_token', 'active-token');
    await harness.navigateByUrl('/login');

    expect(TestBed.inject(Router).url).toBe('/tasks');
    http.expectOne('/api/me').flush({ data: { id: 1, name: 'User', role: 'member' } });
    const tasks = http.expectOne('/api/tasks');
    expect(tasks.request.headers.get('Authorization')).toBe('Bearer active-token');
    tasks.flush({ data: [], meta: { current_page: 1, last_page: 1, total: 0 } });
  });

  it('allows login again once the API rejects a stored token', async () => {
    localStorage.setItem('auth_token', 'expired-token');
    await harness.navigateByUrl('/login');
    http.expectOne('/api/tasks').flush({
      data: [],
      meta: { current_page: 1, last_page: 1, total: 0 },
    });
    http.expectOne('/api/me').flush(
      { message: 'Unauthenticated.' },
      { status: 401, statusText: 'Unauthorized' },
    );

    await harness.fixture.whenStable();
    expect(localStorage.getItem('auth_token')).toBeNull();
    expect(TestBed.inject(Router).url).toBe('/login');
  });
});
