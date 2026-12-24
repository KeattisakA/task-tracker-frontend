import { BreakpointObserver } from '@angular/cdk/layout';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatSidenav } from '@angular/material/sidenav';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { TaskProgress } from '../../../features/tasks/task-progress';
import { AuthService } from '../../auth/auth.service';
import { MainLayout } from './main-layout';

describe('MainLayout', () => {
  function setup(width: number, authenticated = true) {
    const observe = vi.fn((query: string) => {
      expect(query).toBe('(min-width: 1024px)');
      return of({ matches: width >= 1024 });
    });
    TestBed.configureTestingModule({
      imports: [MainLayout],
      providers: [
        provideRouter([]),
        { provide: BreakpointObserver, useValue: { observe } },
        {
          provide: AuthService,
          useValue: { isAuthenticated: signal(authenticated), user: signal(null) },
        },
        { provide: TaskProgress, useValue: { doneCount$: of(0) } },
      ],
    });
    const fixture = TestBed.createComponent(MainLayout);
    fixture.detectChanges();
    const drawer: MatSidenav = fixture.debugElement.query(
      By.directive(MatSidenav),
    ).componentInstance;
    const toggle = fixture.nativeElement.querySelector('[aria-label="Toggle navigation"]');
    return { fixture, drawer, toggle };
  }

  it.each([375, 768])('toggles navigation and closes after selection at %ipx', (width) => {
    const { fixture, drawer, toggle } = setup(width);
    expect(drawer.mode).toBe('over');
    expect(drawer.opened).toBe(false);
    toggle.click();
    fixture.detectChanges();
    expect(drawer.opened).toBe(true);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    fixture.nativeElement.querySelector('a[href="/projects"]').click();
    expect(navigate).toHaveBeenCalledOnce();
    fixture.detectChanges();
    expect(drawer.opened).toBe(false);
  });

  it.each([1024, 1280])('keeps the sidebar visible at %ipx', (width) => {
    const { drawer, toggle } = setup(width);
    expect(drawer.mode).toBe('side');
    expect(drawer.opened).toBe(true);
    expect(drawer.disableClose).toBe(true);
    expect(toggle).toBeNull();
  });

  it('hides protected navigation for guests', () => {
    const { fixture, drawer, toggle } = setup(1280, false);
    expect(toggle).toBeNull();
    expect(drawer.opened).toBe(false);
    expect(fixture.nativeElement.querySelector('app-sidebar')).toBeNull();
    expect(fixture.nativeElement.querySelector('a[href="/login"]')).toBeTruthy();
  });
});
