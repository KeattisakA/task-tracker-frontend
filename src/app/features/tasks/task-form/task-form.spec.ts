import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NEVER } from 'rxjs';
import { TaskStore } from '../task.store';
import { TaskForm } from './task-form';

describe('TaskForm with an existing project', () => {
  function setup() {
    const createTask = vi.fn(() => NEVER);
    TestBed.configureTestingModule({
      imports: [TaskForm],
      providers: [
        {
          provide: TaskStore,
          useValue: { createTask, usersLoading: signal(false), usersFailed: signal(false) },
        },
      ],
    });
    const fixture = TestBed.createComponent(TaskForm);
    fixture.componentRef.setInput('projectId', 24);
    fixture.componentRef.setInput('users', [
      { id: 7, name: 'Ada', email: 'lead@example.com', role: 'member' },
      { id: 8, name: 'Max', email: 'max@example.com', role: 'member' },
    ]);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const form = fixture.componentInstance.form;
    const submit = root.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    return { fixture, root, form, submit, createTask };
  }

  it('filters by email and sends the selected ID and local calendar date once', async () => {
    const { fixture, root, form, submit, createTask } = setup();
    expect(root.querySelector('#tf-project')).toBeNull();
    form.patchValue({ title: '  Review  ', due_date: new Date(2099, 0, 2) });
    await fixture.whenStable();
    const input = root.querySelector<HTMLInputElement>('#tf-assignee')!;
    input.focus();
    input.value = 'LEAD@';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(form.invalid).toBe(true);
    const options = document.querySelectorAll<HTMLElement>('mat-option');
    expect(options.length).toBe(2);
    expect(options[1].textContent).toContain('Ada');
    options[1].click();
    await fixture.whenStable();
    submit.click();
    fixture.detectChanges();
    submit.click();
    expect(createTask).toHaveBeenCalledOnce();
    expect(createTask).toHaveBeenCalledWith(
      expect.objectContaining({
        project_id: 24,
        assignee_id: 7,
        title: 'Review',
        due_date: '2099-01-02',
        status: 'todo',
      }),
    );
    expect(submit.disabled).toBe(true);
  });

  it('previews a selected date and updates when status changes or date clears', () => {
    const { fixture, form, root } = setup();
    form.controls.due_date.setValue(new Date());
    fixture.detectChanges();
    expect(root.querySelector('[data-due="today"]')).toBeTruthy();
    form.controls.status.setValue('done');
    fixture.detectChanges();
    expect(root.querySelector('[data-due="done"]')).toBeTruthy();
    form.controls.due_date.setValue(null);
    fixture.detectChanges();
    expect(root.querySelector('[data-due]')).toBeNull();
  });

  it('rejects blank titles and past dates before sending a request', () => {
    const { fixture, form, root, submit, createTask } = setup();
    form.patchValue({ title: '   ', due_date: new Date(2000, 0, 1) });
    submit.click();
    fixture.detectChanges();
    expect(root.textContent).toContain('Task title is required');
    expect(root.textContent).toContain('Due date must be today or later');
    expect(createTask).not.toHaveBeenCalled();
  });
});
