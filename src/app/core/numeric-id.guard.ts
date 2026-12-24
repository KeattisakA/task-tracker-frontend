import { CanMatchFn } from '@angular/router';

// Use on routes starting with :id. Let the wildcard route handle invalid paths.
export const numericIdGuard: CanMatchFn = (_, segments) =>
  /^[0-9]+$/.test(segments[0]?.path ?? '') &&
  !segments.some((segment) => Object.hasOwn(segment.parameters, 'id'));
