import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService, LoginResponse } from '@core/auth/auth.service';
import { Subject } from 'rxjs';
import { Register } from './register';

describe('Register', () => {
  const account = {
    name: '  Mali  ',
    email: 'mali@example.test',
    password: 'test-pass',
    password_confirmation: 'test-pass',
  };

  function setup() {
    const response = new Subject<LoginResponse>();
    const register = vi.fn(() => response);
    TestBed.configureTestingModule({
      imports: [Register],
      providers: [provideRouter([]), { provide: AuthService, useValue: { register } }],
    });
    const fixture = TestBed.createComponent(Register);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const button = root.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    const form = fixture.componentInstance.form;
    function submit() {
      button.click();
      fixture.detectChanges();
    }
    return { fixture, root, button, form, register, response, submit };
  }

  it('blocks empty fields, whitespace names, invalid emails and short passwords', () => {
    const { form, root, register, submit } = setup();
    expect(root.querySelector('mat-error')).toBeNull();
    submit();
    expect(root.textContent).toContain('Please confirm your password.');
    form.setValue({ name: '   ', email: 'bad', password: 'short', password_confirmation: 'short' });
    submit();
    expect(root.textContent).toContain('Name is required.');
    expect(root.textContent).toContain('Please enter a valid email address.');
    expect(form.controls.password.hasError('minlength')).toBe(true);
    expect(register).not.toHaveBeenCalled();
  });

  it('rechecks the match when either password changes and blocks duplicate submissions', () => {
    const { fixture, root, form, button, submit, register } = setup();
    form.setValue(account);
    form.controls.password.setValue('changed-pass');
    submit();
    expect(root.textContent).toContain('Passwords do not match.');
    expect(register).not.toHaveBeenCalled();
    form.controls.password_confirmation.setValue('changed-pass');
    submit();
    expect(button.disabled).toBe(true);
    expect(root.textContent).toContain('Creating account...');
    fixture.componentInstance.onSubmit();
    expect(register).toHaveBeenCalledTimes(1);
    expect(register).toHaveBeenCalledWith({
      ...account,
      name: 'Mali',
      password: 'changed-pass',
      password_confirmation: 'changed-pass',
    });
  });

  it('shows duplicate email feedback from Laravel and clears it after editing', () => {
    const { fixture, form, root, response, button, submit } = setup();
    form.setValue(account);
    submit();
    response.error({ status: 422, error: { errors: { email: ['Email already taken.'] } } });
    fixture.detectChanges();
    expect(root.querySelector('mat-error')?.textContent).toContain('Email already taken.');
    expect(button.disabled).toBe(false);
    form.controls.email.setValue('new@example.test');
    fixture.detectChanges();
    expect(root.querySelector('mat-error')).toBeNull();
    expect(form.valid).toBe(true);
  });

  it('allows retry after a network failure without losing the form', () => {
    const { fixture, form, root, button, response, submit } = setup();
    form.setValue(account);
    submit();
    response.error({ status: 0 });
    fixture.detectChanges();
    expect(root.querySelector('[role="alert"]')?.textContent).toContain('Please try again.');
    expect(button.disabled).toBe(false);
    expect(form.getRawValue()).toEqual(account);
  });
});
