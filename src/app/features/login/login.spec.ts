import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Subject } from 'rxjs';
import { AuthService, LoginResponse } from '@core/auth/auth.service';
import { Login } from './login';

describe('Login', () => {
  function setup() {
    const response = new Subject<LoginResponse>();
    const login = vi.fn(() => response);
    TestBed.configureTestingModule({
      imports: [Login],
      providers: [{ provide: AuthService, useValue: { login } }, provideRouter([])],
    });

    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(Login);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const button = root.querySelector('button')!;
    function submit(email: string, password: string) {
      fixture.componentInstance.form.setValue({ email, password });
      button.click();
      fixture.detectChanges();
    }
    return { fixture, root, button, login, navigate, response, submit };
  }

  it('shows errors only after interaction and blocks invalid submissions', () => {
    const { root, submit, login } = setup();
    expect(root.querySelector('mat-error')).toBeNull();
    submit('', '');
    expect(root.textContent).toContain('Email is required.');
    expect(root.textContent).toContain('Password is required.');
    submit('invalid', 'example');
    expect(root.textContent).toContain('Please enter a valid email address.');
    expect(login).not.toHaveBeenCalled();
  });

  it('shows Laravel validation errors under the field', () => {
    const { fixture, root, submit, response } = setup();
    submit('test@example.com', 'example');
    response.error({ status: 422, error: { errors: { email: ['Invalid credentials'] } } });
    fixture.detectChanges();
    expect(root.querySelector('mat-error')?.textContent).toContain('Invalid credentials');
  });

  it('displays general failures and enables retry', () => {
    const { fixture, root, submit, response, button } = setup();
    submit('test@example.com', 'example');
    response.error({ status: 401, error: { message: 'Login failed' } });
    fixture.detectChanges();
    expect(root.querySelector('[role="alert"]')?.textContent).toContain('Login failed');
    expect(button.disabled).toBe(false);
  });

  it('disables submit while waiting and navigates to tasks on success', () => {
    const { submit, login, response, button, navigate } = setup();
    submit('test@example.com', 'example');
    expect(login).toHaveBeenCalledWith('test@example.com', 'example');
    expect(button.disabled).toBe(true);
    response.next({ access_token: 'test', token_type: 'Bearer' });
    response.complete();
    expect(navigate).toHaveBeenCalledWith(['/tasks']);
  });
});
