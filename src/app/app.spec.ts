import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideRouter } from '@angular/router';
import { App } from './app';
import { feedbackInterceptor } from './core/feedback.interceptor';

describe('App feedback', () => {
  const open = vi.fn();
  let http: HttpTestingController;
  let client: HttpClient;

  beforeEach(() => {
    open.mockClear();
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([feedbackInterceptor])),
        provideHttpClientTesting(),
        { provide: MatSnackBar, useValue: { open } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    client = TestBed.inject(HttpClient);
  });
  afterEach(() => http.verify());

  it('keeps the shared spinner visible until the last request completes or is cancelled', () => {
    const fixture = TestBed.createComponent(App);
    const spinner = () => {
      fixture.detectChanges();
      return fixture.nativeElement.querySelector('mat-spinner');
    };
    expect(spinner()).toBeNull();
    expect(fixture.nativeElement.querySelector('router-outlet')).toBeTruthy();
    client.get('/api/projects').subscribe();
    const subscription = client.get('/api/tasks').subscribe();
    expect(spinner()).toBeTruthy();
    http.expectOne('/api/projects').flush({});
    expect(spinner()).toBeTruthy();
    const tasks = http.expectOne('/api/tasks');
    subscription.unsubscribe();
    expect(tasks.cancelled).toBe(true);
    expect(spinner()).toBeNull();
    expect(open).not.toHaveBeenCalled();
  });

  it.each([
    ['POST', 'login', 'Signed in.'],
    ['POST', 'logout', 'Signed out.'],
    ['POST', 'projects', 'Project created.'],
    ['PUT', 'projects/2', 'Project updated.'],
    ['DELETE', 'projects/2', 'Project deleted.'],
    ['POST', 'tasks', 'Task created.'],
    ['PUT', 'tasks/7', 'Task updated.'],
    ['DELETE', 'tasks/7', 'Task deleted.'],
    ['POST', 'tasks/7/assign', 'Task assigned.'],
    ['PATCH', 'tasks/7/status', 'Task status updated.'],
  ])('notifies after %s %s succeeds', (method, path, message) => {
    const url = '/api/' + path;
    client.request(method, url).subscribe();
    expect(open).not.toHaveBeenCalled();
    http.expectOne(url).flush({});
    expect(open).toHaveBeenCalledWith(message, 'Dismiss', expect.any(Object));
  });

  it.each([0, 401, 403, 422, 429, 500])(
    'propagates HTTP %i and leaves field errors inline',
    (status) => {
      const fixture = TestBed.createComponent(App);
      const error = vi.fn();
      client.post('/api/tasks', {}).subscribe({ error });
      const req = http.expectOne('/api/tasks');
      if (status === 0) req.error(new ProgressEvent('error'));
      else req.flush({}, { status, statusText: 'Failed' });
      fixture.detectChanges();
      expect(error).toHaveBeenCalledOnce();
      expect(open).toHaveBeenCalledTimes(status === 422 ? 0 : 1);
      expect(fixture.nativeElement.querySelector('mat-spinner')).toBeNull();
    },
  );
});
