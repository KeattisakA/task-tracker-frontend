import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  ApplicationConfig,
  DOCUMENT,
  inject,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import {
  provideRouter,
  Router,
  withComponentInputBinding,
  withNavigationErrorHandler,
} from '@angular/router';
import { authInterceptor } from '@core/auth/auth.interceptor';
import { feedbackInterceptor } from '@core/feedback.interceptor';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      routes,
      withComponentInputBinding(),
      withNavigationErrorHandler(({ url, error }) => {
        // A stale lazy import can stay failed until the browser loads a fresh app shell.
        // Only retry from an already active list, never on initial navigation.
        const from = inject(Router).url;
        if (
          ((from === '/projects' && url === '/tasks') ||
            (from === '/tasks' && url === '/projects')) &&
          /failed to fetch dynamically imported module|importing a module script failed|error loading dynamically imported module/i.test(
            error?.message,
          )
        ) {
          inject(DOCUMENT).location.assign(url);
        }
      }),
    ),
    provideHttpClient(withInterceptors([authInterceptor, feedbackInterceptor])),
  ],
};
