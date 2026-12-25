import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { NotFound } from './not-found';

describe('NotFound', () => {
  it.each([
    [true, '/tasks'],
    [false, '/login'],
  ] as const)('routes signedIn=%s to %s', (signedIn, path) => {
    TestBed.configureTestingModule({
      imports: [NotFound],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { isAuthenticated: signal(signedIn) } },
      ],
    });
    const fixture = TestBed.createComponent(NotFound);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('a').getAttribute('href')).toBe(path);
  });
});
