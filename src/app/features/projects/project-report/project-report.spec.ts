import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { authInterceptor } from '@core/auth/auth.interceptor';
import { AuthService } from '@core/auth/auth.service';
import { ProjectReport } from './project-report';

describe('ProjectReport', () => {
  const postUrl = '/api/projects/24/report';
  const reportId = '019a1212-d565-7254-ba8b-f81fcf170bae';
  const downloadUrl = '/api/projects/24/reports/' + reportId + '/download';
  const csv = new Blob(['project_id,total,done\r\n24,10,8\r\n'], { type: 'text/csv' });
  let http: HttpTestingController;
  let fixture: ComponentFixture<ProjectReport>;
  let root: HTMLElement;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
    TestBed.configureTestingModule({
      imports: [ProjectReport],
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: { isAuthenticated: signal(true), getToken: () => 'test-token' },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ProjectReport);
    root = fixture.nativeElement;
    fixture.componentRef.setInput('projectId', '24');
    fixture.componentRef.setInput('fullProject', true);
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    http.verify();
  });

  function click(selector = '.generate') {
    root.querySelector<HTMLButtonElement>(selector)!.click();
    fixture.detectChanges();
  }

  function request() {
    click();
    const post = http.expectOne({ method: 'POST', url: postUrl });
    expect(post.request.headers.get('Authorization')).toBe('Bearer test-token');
    post.flush(
      { report_id: reportId, download_url: 'https://example.test/untrusted' },
      { status: 202, statusText: 'Accepted' },
    );
    fixture.detectChanges();
  }

  function check() {
    const get = http.expectOne({ method: 'GET', url: downloadUrl });
    expect(get.request.headers.get('Authorization')).toBe('Bearer test-token');
    expect(get.request.responseType).toBe('blob');
    return get;
  }

  function queued(seconds?: string) {
    check().flush(new Blob(['{"status":"queued"}']), {
      status: 202,
      statusText: 'Accepted',
      headers: seconds ? { 'Retry-After': seconds } : {},
    });
  }

  function finish() {
    check().flush(csv, { headers: { 'Content-Type': 'text/csv; charset=UTF-8' } });
    fixture.detectChanges();
  }

  it('waits for a click, blocks duplicate requests and honors Retry-After without overlapping downloads', () => {
    http.expectNone(postUrl);
    expect(root.querySelector('.download-csv')).toBeNull();
    request();
    expect(root.textContent).toContain('Preparing CSV');
    expect(root.querySelector<HTMLButtonElement>('.generate')!.disabled).toBe(true);
    click();
    http.expectNone(postUrl);
    queued('3');
    vi.advanceTimersByTime(2999);
    http.expectNone(downloadUrl);
    vi.advanceTimersByTime(1);
    queued();
    vi.advanceTimersByTime(1999);
    http.expectNone(downloadUrl);
    vi.advanceTimersByTime(1);
    vi.advanceTimersByTime(5000);
    finish();
    expect(root.textContent).toContain('Report ready');
    expect(root.textContent).toContain('Download CSV');
    vi.advanceTimersByTime(5000);
    http.expectNone(downloadUrl);
  });

  it('downloads the CSV once on demand, releases the object URL and clears the previous file on regeneration', () => {
    const create = vi.fn(() => 'blob:report');
    const revoke = vi.fn();
    vi.stubGlobal(
      'URL',
      class extends URL {
        static override createObjectURL = create;
        static override revokeObjectURL = revoke;
      },
    );
    const clicked = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockReturnValue(undefined);
    request();
    finish();
    expect(clicked).not.toHaveBeenCalled();
    click('.download-csv');
    expect(clicked).toHaveBeenCalledOnce();
    expect(create).toHaveBeenCalledWith(csv);
    const link = clicked.mock.contexts[0] as HTMLAnchorElement;
    expect(link.href).toBe('blob:report');
    expect(link.download).toBe('project-24-' + reportId + '.csv');
    expect(link.isConnected).toBe(false);
    vi.advanceTimersByTime(30000);
    expect(revoke).toHaveBeenCalledWith('blob:report');
    request();
    expect(root.querySelector('.download-csv')).toBeNull();
    finish();
  });

  it.each([
    [403, 'permission'],
    [404, 'no longer available'],
    [409, 'Report generation failed'],
  ] as const)('stops polling for HTTP %i and allows a fresh request', (status, message) => {
    request();
    check().flush(new Blob(['{}']), { status, statusText: 'Error' });
    fixture.detectChanges();
    expect(root.querySelector('[role=alert]')?.textContent).toContain(message);
    expect(root.querySelector('.download-csv')).toBeNull();
    vi.advanceTimersByTime(5000);
    http.expectNone(downloadUrl);
    request();
    finish();
    expect(root.querySelector('[role=alert]')).toBeNull();
  });

  it('resumes the same report after a temporary server failure', () => {
    request();
    check().flush(new Blob(), { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(root.textContent).toContain('Check Again');
    click();
    http.expectNone(postUrl);
    finish();
    expect(root.querySelector('.download-csv')).not.toBeNull();
  });

  it('bounds the wait to two minutes and lets the user check the existing job', () => {
    request();
    queued('90');
    vi.advanceTimersByTime(90000);
    queued('90');
    vi.advanceTimersByTime(30000);
    fixture.detectChanges();
    expect(root.textContent).toContain('Check Again');
    vi.advanceTimersByTime(90000);
    http.expectNone(downloadUrl);
    click();
    http.expectNone(postUrl);
    finish();
  });

  it('rejects invalid report IDs and never follows a supplied external URL', () => {
    click();
    http.expectOne(postUrl).flush({ report_id: '../bad', download_url: 'https://example.test' });
    fixture.detectChanges();
    expect(root.querySelector('[role=alert]')).not.toBeNull();
    expect(root.querySelector('.download-csv')).toBeNull();
  });

  it('does not offer a JSON response as a CSV file', () => {
    request();
    check().flush(new Blob(['{}']), { headers: { 'Content-Type': 'application/json' } });
    fixture.detectChanges();
    expect(root.textContent).toContain('valid CSV');
    expect(root.querySelector('.download-csv')).toBeNull();
  });

  it('cancels the previous project request and removes its download on a project change', () => {
    request();
    const first = check();
    fixture.componentRef.setInput('projectId', '25');
    fixture.detectChanges();
    expect(first.cancelled).toBe(true);
    expect(root.querySelector<HTMLButtonElement>('.generate')!.disabled).toBe(false);
    fixture.componentRef.setInput('projectId', '24');
    fixture.detectChanges();
    request();
    finish();
    fixture.componentRef.setInput('projectId', '25');
    fixture.detectChanges();
    expect(root.querySelector('.download-csv')).toBeNull();
  });

  it('cancels scheduled checks when leaving the page', () => {
    request();
    queued('2');
    fixture.destroy();
    vi.advanceTimersByTime(5000);
    http.expectNone(downloadUrl);
  });
});
