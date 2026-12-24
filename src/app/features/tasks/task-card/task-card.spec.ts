import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TaskCard } from './task-card';

describe('TaskCard', () => {
  it('links to the task and handles missing due dates', () => {
    TestBed.configureTestingModule({ imports: [TaskCard], providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(TaskCard);
    fixture.componentRef.setInput('task', {
      id: '12',
      title: 'Release',
      project: 'Portal',
      description: 'Publish changes',
      assignee: 'Unassigned',
      status: 'done',
      dueDate: '-',
    });
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('a')?.getAttribute('href')).toBe('/tasks/12');
    expect(root.textContent).toContain('No due date');
    expect(root.textContent).toContain('Publish changes');
    expect(root.querySelector('[data-status="done"]')).toBeTruthy();
  });
});
