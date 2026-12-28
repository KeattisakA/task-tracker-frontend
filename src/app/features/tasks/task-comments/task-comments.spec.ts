import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AuthService } from '@core/auth/auth.service';
import { TaskComment } from '@shared/models/task';
import { TaskComments } from './task-comments';

describe('TaskComments', () => {
  const url = '/api/tasks/7/comments';
  const mine = { id: 19, task_id: 7, body: 'My note', author: { id: 1, name: 'Mali' } };
  const other = { id: 18, task_id: 7, body: 'Another note', author: { id: 2, name: 'Sam' } };
  const legacy = { id: 17, task_id: 7, body: 'Old note', author: null };
  let fixture: ComponentFixture<TaskComments>;
  let http: HttpTestingController;
  let root: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [TaskComments],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: { isAuthenticated: signal(true), user: signal(mine.author) },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(TaskComments);
    root = fixture.nativeElement;
    fixture.componentRef.setInput('taskId', '7');
    fixture.componentRef.setInput('canManage', false);
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  function respond(data: TaskComment[], page = 1, total = data.length) {
    http.expectOne({ method: 'GET', url: page === 1 ? url : url + '?page=' + page }).flush({
      data,
      meta: {
        current_page: page,
        last_page: Math.max(1, Math.ceil(total / 10)),
        total,
        per_page: 10,
      },
    });
    fixture.detectChanges();
  }

  function enter(text: string) {
    const input = root.querySelector('textarea')!;
    input.value = text;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function click(selector: string) {
    root.querySelector<HTMLButtonElement>(selector)!.click();
    fixture.detectChanges();
  }

  async function confirm(yes: boolean) {
    click('.delete-comment');
    await fixture.whenStable();
    const dialog = document.querySelector('mat-dialog-container')!;
    expect(dialog.textContent).toContain('Delete comment?');
    http.expectNone('/api/comments/19');
    dialog.querySelectorAll('button')[yes ? 1 : 0].click();
    await vi.waitFor(() => expect(dialog.isConnected).toBe(false));
  }

  it('shows loading, retries a failed request and offers a form for an empty list', () => {
    expect(root.textContent).toContain('Loading comments');
    http.expectOne(url).flush({}, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(root.textContent).toContain('Could not load comments.');
    click('[role=alert] button');
    respond([]);
    expect(root.textContent).toContain('No comments yet');
    expect(root.querySelector('textarea')).toBeTruthy();
  });

  it('does not offer posting after access is denied', () => {
    http.expectOne(url).flush({}, { status: 403, statusText: 'Forbidden' });
    fixture.detectChanges();
    expect(root.textContent).toContain('You do not have access');
    expect(root.querySelector('textarea')).toBeNull();
  });

  it('renders plain text, handles missing authors and limits delete controls to permitted users', () => {
    respond([mine, { ...other, body: '<b>Text</b>' }, legacy]);
    expect(root.textContent).toContain('Mali');
    expect(root.textContent).toContain('Sam');
    expect(root.textContent).toContain('Unknown author');
    expect(root.textContent).toContain('<b>Text</b>');
    expect(root.querySelector('li b')).toBeNull();
    expect(root.querySelectorAll('.delete-comment')).toHaveLength(1);
    expect(root.querySelector('.delete-comment')?.getAttribute('aria-label')).toContain('Mali');
    fixture.componentRef.setInput('canManage', true);
    fixture.detectChanges();
    expect(root.querySelectorAll('.delete-comment')).toHaveLength(3);
  });

  it('blocks whitespace and overlong input, accepts 1000 characters and sends only body once', () => {
    respond([]);
    enter('   ');
    click('button[type=submit]');
    expect(root.textContent).toContain('Enter a comment.');
    enter('ก'.repeat(1001));
    click('button[type=submit]');
    expect(root.textContent).toContain('Use at most 1,000 characters.');
    http.expectNone(url);
    const text = 'ก'.repeat(1000);
    enter(text);
    click('button[type=submit]');
    expect(root.textContent).toContain('Posting...');
    root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    const request = http.expectOne({ method: 'POST', url });
    expect(request.request.body).toEqual({ body: text });
    request.flush({ ...mine, body: text }, { status: 201, statusText: 'Created' });
    respond([{ ...mine, body: text }]);
    expect(root.querySelector('textarea')!.value).toBe('');
    expect(root.querySelector('mat-error')).toBeNull();
    expect(root.querySelector('li')?.textContent).toContain(text);
  });

  it('shows Laravel field errors and preserves the draft for retry', () => {
    respond([]);
    enter('  Draft  ');
    click('button[type=submit]');
    const post = http.expectOne({ method: 'POST', url });
    expect(post.request.body).toEqual({ body: 'Draft' });
    post.flush({ errors: { body: ['Invalid comment.'] } }, { status: 422, statusText: 'Invalid' });
    fixture.detectChanges();
    expect(root.textContent).toContain('Invalid comment.');
    expect(root.querySelector('textarea')!.value).toBe('  Draft  ');
    enter('Edited');
    click('button[type=submit]');
    http.expectOne(url).flush({}, { status: 403, statusText: 'Forbidden' });
    fixture.detectChanges();
    expect(root.textContent).toContain('You cannot comment');
    expect(root.querySelector('textarea')!.value).toBe('Edited');
  });

  it('loads the requested page and returns to the newest page after posting', () => {
    respond([other], 1, 11);
    click('button[aria-label="Next page"]');
    respond([legacy], 2, 11);
    expect(root.textContent).toContain('Old note');
    enter('My note');
    click('button[type=submit]');
    http.expectOne({ method: 'POST', url }).flush(mine);
    respond([mine, other], 1, 12);
    expect(root.querySelector('li')?.textContent).toContain('My note');
  });

  it('confirms deletion and steps back when the last item on page two is deleted', async () => {
    respond([other], 1, 11);
    click('button[aria-label="Next page"]');
    respond([mine], 2, 11);
    await confirm(false);
    http.expectNone('/api/comments/19');
    await confirm(true);
    http.expectOne({ method: 'DELETE', url: '/api/comments/19' }).flush({});
    respond([other], 1, 10);
    expect(root.textContent).not.toContain('My note');
    expect(root.querySelector('mat-paginator')).toBeNull();
  });

  it('keeps the original comment when Laravel rejects the deletion', async () => {
    respond([mine]);
    await confirm(true);
    http.expectOne('/api/comments/19').flush({}, { status: 403, statusText: 'Forbidden' });
    fixture.detectChanges();
    expect(root.textContent).toContain('You cannot delete');
    expect(root.textContent).toContain('My note');
  });

  it('refreshes a comment that was already deleted and recovers an out-of-range page', async () => {
    respond([other], 1, 12);
    click('button[aria-label="Next page"]');
    respond([mine, legacy], 2, 12);
    await confirm(true);
    http.expectOne('/api/comments/19').flush({}, { status: 404, statusText: 'Not Found' });
    respond([], 2, 10);
    respond([other], 1, 10);
    expect(root.textContent).toContain('Another note');
    expect(root.querySelector('mat-paginator')).toBeNull();
  });

  it('cancels a pending request and clears the draft when switching tasks', () => {
    respond([other], 1, 11);
    enter('Private draft');
    click('button[aria-label="Next page"]');
    const previous = http.expectOne(url + '?page=2');
    fixture.componentRef.setInput('taskId', '8');
    fixture.detectChanges();
    expect(previous.cancelled).toBe(true);
    http
      .expectOne('/api/tasks/8/comments')
      .flush({ data: [], meta: { current_page: 1, last_page: 1, total: 0 } });
    fixture.detectChanges();
    expect(root.textContent).not.toContain('Another note');
    expect(root.querySelector('textarea')!.value).toBe('');
  });
});
