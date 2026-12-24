import { TestBed } from '@angular/core/testing';
import { TaskDueDate } from './task-due-date';

describe('TaskDueDate', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 30, 23, 59, 59));
  });
  afterEach(() => vi.useRealTimers());

  it.each([
    ['2026-12-29', 'todo', 'overdue', 'Overdue'],
    ['2026-12-30', 'doing', 'today', 'Due today'],
    ['2026-12-31', 'todo', 'soon', 'Tomorrow'],
    ['2027-01-01', 'doing', 'soon', 'In 2 days'],
    ['2027-01-02', 'todo', 'soon', 'In 3 days'],
    ['2027-01-03', 'todo', 'upcoming', 'Upcoming'],
    ['2026-12-29', 'done', 'done', 'Completed'],
    ['-', 'done', 'none', 'No due date'],
  ])('renders %s for %s as %s', (dueDate, status, kind, label) => {
    const fixture = TestBed.createComponent(TaskDueDate);
    fixture.componentRef.setInput('task', { dueDate, status });
    fixture.detectChanges();
    const badge = fixture.nativeElement.querySelector('[data-due]');
    expect(badge.dataset.due).toBe(kind);
    expect(badge.textContent).toContain(label);
    expect(badge.querySelector('time')?.dateTime).toBe(dueDate === '-' ? undefined : dueDate);
    fixture.destroy();
  });

  it('updates at local midnight without refetching tasks', () => {
    const fixture = TestBed.createComponent(TaskDueDate);
    fixture.componentRef.setInput('task', { dueDate: '2026-12-30', status: 'doing' });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Due today');
    vi.advanceTimersByTime(1000);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Overdue');
    fixture.destroy();
  });
});
