import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { TaskProgress } from '../../../features/tasks/task-progress';
import { AuthService } from '../../auth/auth.service';
import { Header } from './header';

describe('Header', () => {
  it('shows task count and signs out through the account menu', async () => {
    const logout = vi.fn(() => of(null));
    TestBed.configureTestingModule({
      imports: [Header],
      providers: [
        provideRouter([]),
        { provide: TaskProgress, useValue: { doneCount$: of(3) } },
        {
          provide: AuthService,
          useValue: {
            isAuthenticated: signal(true),
            user: signal({ name: 'Ada', email: 'ada@example.com' }),
            logout,
          },
        },
      ],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(Header);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Done: 3');
    fixture.nativeElement.querySelector('[aria-label="Account menu"]').click();
    await fixture.whenStable();
    expect(document.querySelector('[role="menu"]')?.textContent).toContain('ada@example.com');
    document.querySelector<HTMLButtonElement>('[role="menuitem"]')!.click();
    expect(logout).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith(['/login']);
  });
});
