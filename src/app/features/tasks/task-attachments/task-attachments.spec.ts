import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { authInterceptor } from '@core/auth/auth.interceptor';
import { TaskAttachment } from '@shared/models/task';
import { TaskAttachments } from './task-attachments';

describe('TaskAttachments', () => {
  const url = '/api/tasks/7/attachments';
  const max = 5 * 1024 * 1024;
  const mine: TaskAttachment = {
    id: 19,
    task_id: 7,
    original_name: 'รายงาน.pdf',
    size: max,
    created_at: '2026-12-29T07:00:00Z',
    can_delete: true,
  };
  const other = { ...mine, id: 18, original_name: 'other.docx', can_delete: false };
  let fixture: ComponentFixture<TaskAttachments>;
  let http: HttpTestingController;
  let root: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [TaskAttachments],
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
    fixture = TestBed.createComponent(TaskAttachments);
    root = fixture.nativeElement;
    fixture.componentRef.setInput('taskId', '7');
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    http.verify();
  });

  function list(data: TaskAttachment[], page = 1, total = data.length) {
    const get = http.expectOne({ method: 'GET', url: page === 1 ? url : url + '?page=' + page });
    expect(get.request.headers.get('Authorization')).toBe('Bearer test-token');
    get.flush({
      data,
      meta: {
        current_page: page,
        last_page: Math.max(1, Math.ceil(total / 10)),
        per_page: 10,
        total,
      },
    });
    fixture.detectChanges();
  }

  function select(name: string, size = 10) {
    const file = new File([new Uint8Array(size)], name);
    const input = root.querySelector<HTMLInputElement>('input[type=file]')!;
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    return file;
  }

  function click(selector: string) {
    root.querySelector<HTMLButtonElement>(selector)!.click();
    fixture.detectChanges();
  }

  async function confirm(yes: boolean) {
    click('.delete-file');
    await fixture.whenStable();
    const dialog = document.querySelector('mat-dialog-container')!;
    expect(dialog.textContent).toContain(mine.original_name);
    http.expectNone('/api/attachments/19');
    dialog.querySelectorAll('button')[yes ? 1 : 0].click();
    await vi.waitFor(() => expect(dialog.isConnected).toBe(false));
  }

  it('shows a loading state, retries a failed list, and renders an empty state', () => {
    expect(root.textContent).toContain('Loading attachments...');
    http.expectOne(url).flush({}, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(root.textContent).toContain('Could not load attachments.');
    click('[role=alert] button');
    list([]);
    expect(root.textContent).toContain('No attachments yet.');
  });

  it('hides the file picker on a forbidden task', () => {
    http.expectOne(url).flush({}, { status: 403, statusText: 'Forbidden' });
    fixture.detectChanges();
    expect(root.querySelector('input[type=file]')).toBeNull();
    expect(root.textContent).toContain('permission');
  });

  it('blocks empty, unsupported or oversized files before sending a request', () => {
    list([]);
    for (const [name, bytes] of [
      ['bad.exe', 10],
      ['empty.pdf', 0],
      ['too-big.pdf', max + 1],
    ] as const) {
      select(name, bytes);
      expect(root.querySelector('[role=alert]')).toBeTruthy();
      expect(root.querySelector('.upload')).toBeNull();
      fixture.componentInstance.upload();
    }
    http.expectNone(url);
  });

  it.each(['photo.JPG', 'photo.jpeg', 'chart.png', 'notes.docx'])(
    'accepts %s for upload',
    (name) => {
      list([]);
      select(name);
      expect(root.querySelector('.upload')).toBeTruthy();
      expect(root.textContent).toContain(name);
    },
  );

  it('uploads exactly 5 MB as multipart once and refreshes the first page', () => {
    list([]);
    const file = select(mine.original_name, max);
    click('.upload');
    fixture.componentInstance.upload();
    const req = http.expectOne({ method: 'POST', url });
    const data: FormData = req.request.body;
    expect(data).toBeInstanceOf(FormData);
    expect([...data.keys()]).toEqual(['file']);
    expect(data.get('file')).toBe(file);
    expect(req.request.headers.has('Content-Type')).toBe(false);
    expect(root.textContent).toContain('Uploading...');
    req.flush({ data: mine }, { status: 201, statusText: 'Created' });
    list([mine]);
    expect(root.querySelector('.upload')).toBeNull();
    expect(root.querySelector('li')?.textContent).toContain('5.00 MB');
  });

  it('shows server validation feedback and keeps the selected file for retry', () => {
    list([]);
    select('bad.pdf');
    click('.upload');
    http
      .expectOne(url)
      .flush({ errors: { file: ['Invalid document.'] } }, { status: 422, statusText: 'Invalid' });
    fixture.detectChanges();
    expect(root.textContent).toContain('Invalid document.');
    expect(root.querySelector<HTMLButtonElement>('.upload')?.disabled).toBe(false);
    click('.upload');
    http.expectOne(url).flush({}, { status: 413, statusText: 'Too large' });
    fixture.detectChanges();
    expect(root.textContent).toContain('File too large.');
  });

  it('downloads a private file as a blob using its original name and revokes the URL', () => {
    list([mine]);
    const revoke = vi.fn();
    vi.stubGlobal(
      'URL',
      class extends URL {
        static override createObjectURL = vi.fn(() => 'blob:sample');
        static override revokeObjectURL = revoke;
      },
    );
    const clicked = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockReturnValue(undefined);
    vi.useFakeTimers();
    try {
      click('.download');
      const request = http.expectOne({ method: 'GET', url: '/api/attachments/19/download' });
      expect(request.request.headers.get('Authorization')).toBe('Bearer test-token');
      expect(request.request.responseType).toBe('blob');
      request.flush(new Blob(['pdf']), { headers: { 'Content-Type': 'application/pdf' } });
      expect(clicked).toHaveBeenCalledOnce();
      const link = clicked.mock.contexts[0] as HTMLAnchorElement;
      expect(link.download).toBe(mine.original_name);
      expect(link.href).toBe('blob:sample');
      expect(link.isConnected).toBe(false);
      vi.advanceTimersByTime(30000);
      expect(revoke).toHaveBeenCalledWith('blob:sample');
    } finally {
      vi.useRealTimers();
    }
  });

  it('uses the signed HTTPS link for S3 without passing a token to the storage host', async () => {
    list([mine]);
    const clicked = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockReturnValue(undefined);
    const signed = 'https://files.example.test/report?signature=temporary';
    click('.download');
    http
      .expectOne('/api/attachments/19/download')
      .flush(new Blob([JSON.stringify({ download_url: signed })]), {
        headers: { 'Content-Type': 'application/json' },
      });
    await vi.waitFor(() => expect(clicked).toHaveBeenCalledOnce());
    expect((clicked.mock.contexts[0] as HTMLAnchorElement).href).toBe(signed);
    http.expectNone(signed);
  });

  it('rejects an unsafe download link and reports a missing file', async () => {
    list([other]);
    const clicked = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockReturnValue(undefined);
    click('.download');
    http
      .expectOne('/api/attachments/18/download')
      .flush(new Blob([JSON.stringify({ download_url: 'data:text/plain,invalid' })]), {
        headers: { 'Content-Type': 'application/json' },
      });
    await vi.waitFor(() => expect(fixture.componentInstance.pending()).toBeNull());
    fixture.detectChanges();
    expect(root.textContent).toContain('Download failed.');
    expect(clicked).not.toHaveBeenCalled();
    click('.download');
    http
      .expectOne('/api/attachments/18/download')
      .flush(new Blob([]), { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();
    expect(root.textContent).toContain('File not found.');
  });

  describe('Share Link', () => {
    const endpoint = '/api/attachments/18/signed-url';
    const start = Date.parse('2026-12-29T08:00:00Z');
    const signed = (seconds = 900) =>
      'http://127.0.0.1:8000/api/public/attachments/18/download?expires=' +
      (start / 1000 + seconds) +
      '&signature=example%2Bvalue';
    const writeText = vi.fn<(value: string) => Promise<void>>();
    let dialog: HTMLElement;

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
      vi.setSystemTime(start);
      writeText.mockReset().mockResolvedValue(undefined);
      vi.stubGlobal('navigator', { clipboard: { writeText } });
      list([other, mine]);
      expect(root.querySelectorAll('.share-link')).toHaveLength(2);
      http.expectNone(endpoint);
      click('.share-link');
      TestBed.tick();
      dialog = document.querySelector('mat-dialog-container')!;
    });

    function respond(url = signed()) {
      const req = http.expectOne({ method: 'GET', url: endpoint });
      expect(req.request.headers.get('Authorization')).toBe('Bearer test-token');
      req.flush({ download_url: url, expires_in: '15 minutes' });
      TestBed.tick();
    }

    function press(selector: string) {
      dialog.querySelector<HTMLButtonElement>(selector)!.click();
      TestBed.tick();
    }

    it('shares a file without delete permission and copies the exact signed URL only on click', async () => {
      expect(dialog.textContent).toContain(other.original_name);
      expect(dialog.textContent).toContain('Creating share link');
      expect(dialog.querySelector('.copy-link')).toBeNull();
      respond();
      expect(dialog.textContent).toContain('15 minutes');
      expect(dialog.textContent).toContain('Expires at');
      expect(dialog.textContent).toContain('15:00 left');
      expect(dialog.querySelector('textarea')?.value).toBe(signed());
      expect(dialog.querySelector('textarea')?.readOnly).toBe(true);
      expect(writeText).not.toHaveBeenCalled();
      press('.copy-link');
      await Promise.resolve();
      TestBed.tick();
      expect(writeText).toHaveBeenCalledExactlyOnceWith(signed());
      expect(dialog.textContent).toContain('Link copied.');
    });

    it('uses the signed expiry, removes an expired URL and can request a fresh link', () => {
      respond(signed(2));
      vi.advanceTimersByTime(1000);
      TestBed.tick();
      expect(dialog.textContent).toContain('0:01 left');
      vi.advanceTimersByTime(1000);
      TestBed.tick();
      expect(dialog.textContent).toContain('This link has expired.');
      expect(dialog.querySelector('textarea, .copy-link')).toBeNull();
      press('.regenerate');
      respond(signed(902));
      expect(dialog.querySelector('textarea')?.value).toBe(signed(902));
      expect(dialog.textContent).toContain('15:00 left');
    });

    it('checks the expiry again if the tab timer has been suspended', () => {
      respond();
      vi.setSystemTime(start + 901000);
      press('.copy-link');
      expect(writeText).not.toHaveBeenCalled();
      expect(dialog.textContent).toContain('This link has expired.');
    });

    it('selects the URL for manual copying when clipboard permission is denied', async () => {
      writeText.mockRejectedValueOnce(new Error('Denied'));
      respond();
      press('.copy-link');
      await Promise.resolve();
      TestBed.tick();
      const field = dialog.querySelector('textarea')!;
      expect(field.selectionEnd - field.selectionStart).toBe(signed().length);
      expect(dialog.textContent).toContain('copy it manually');
      expect(dialog.textContent).not.toContain('Link copied.');
    });

    it('shows a denial without exposing a link and allows retry', () => {
      http.expectOne(endpoint).flush({}, { status: 403, statusText: 'Forbidden' });
      TestBed.tick();
      expect(dialog.textContent).toContain('do not have permission');
      expect(dialog.querySelector('textarea, .copy-link')).toBeNull();
      press('.regenerate');
      respond();
      expect(dialog.querySelector('textarea')?.value).toBe(signed());
    });

    it('uses the API lifetime for S3 URLs without a Laravel expires parameter', () => {
      const url = 'https://files.example.test/report.pdf?X-Amz-Expires=900&X-Amz-Signature=example';
      respond(url);
      expect(dialog.querySelector('textarea')?.value).toBe(url);
      expect(dialog.textContent).toContain('15:00 left');
    });

    it('rejects an invalid URL without displaying a copy button', () => {
      respond('data:text/plain,invalid');
      expect(dialog.textContent).toContain('Could not create a share link');
      expect(dialog.querySelector('textarea, .copy-link')).toBeNull();
    });

    it('cancels a pending link request on close', async () => {
      const request = http.expectOne(endpoint);
      press('[mat-dialog-close]');
      await vi.waitFor(() => expect(dialog.isConnected).toBe(false));
      expect(request.cancelled).toBe(true);
    });
  });

  it('uses can_delete for each row and preserves the list when Laravel denies deletion', async () => {
    list([other, mine]);
    expect(root.querySelectorAll('.download')).toHaveLength(2);
    expect(root.querySelectorAll('.delete-file')).toHaveLength(1);
    fixture.componentInstance.confirmDelete(other);
    expect(document.querySelector('mat-dialog-container')).toBeNull();
    await confirm(true);
    http
      .expectOne({ method: 'DELETE', url: '/api/attachments/19' })
      .flush({}, { status: 403, statusText: 'Forbidden' });
    fixture.detectChanges();
    expect(root.textContent).toContain('permission');
    expect(root.querySelectorAll('li')).toHaveLength(2);
  });

  it('waits for confirmation and steps back after removing the last file on page two', async () => {
    list([other], 1, 11);
    click('button[aria-label="Next page"]');
    list([mine], 2, 11);
    await confirm(false);
    http.expectNone('/api/attachments/19');
    await confirm(true);
    http.expectOne({ method: 'DELETE', url: '/api/attachments/19' }).flush({});
    list([other], 1, 10);
    expect(root.querySelector('mat-paginator')).toBeNull();
    expect(root.textContent).not.toContain(mine.original_name);
  });

  it('cancels in-flight requests and clears the selected file when switching tasks', () => {
    list([mine]);
    select('draft.pdf');
    click('.download');
    const previous = http.expectOne('/api/attachments/19/download');
    fixture.componentRef.setInput('taskId', '8');
    fixture.detectChanges();
    expect(previous.cancelled).toBe(true);
    http
      .expectOne('/api/tasks/8/attachments')
      .flush({ data: [], meta: { current_page: 1, last_page: 1, total: 0 } });
    fixture.detectChanges();
    expect(root.textContent).not.toContain('draft.pdf');
    expect(root.textContent).not.toContain(mine.original_name);
  });
});
