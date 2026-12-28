import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, Subscription, catchError, finalize, of, tap, timeout } from 'rxjs';
import { environment } from '@env/environment';

export interface LoginResponse {
  access_token: string;
  token_type: string;
}

export interface Registration {
  name: string;
  email: string;
  password: string;
  password_confirmation: string;
}

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: string;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly tokenKey = 'auth_token';
  private readonly userKey = 'auth_user';

  private readonly _token = signal<string | null>(localStorage.getItem(this.tokenKey));
  private readonly _user = signal<AuthUser | null>(this.readStoredUser());

  private profileRequest?: Subscription;
  private readonly _profileState = signal<'idle' | 'loading' | 'ready' | 'failed'>('idle');
  readonly profileState = this._profileState.asReadonly();

  readonly token = this._token.asReadonly();
  readonly user = this._user.asReadonly();
  readonly isAuthenticated = computed(() => !!this._token());

  constructor() {
    if (this._token()) {
      queueMicrotask(() => this.loadCurrentUser());
    }
  }

  getToken(): string | null {
    return this._token();
  }

  loadCurrentUser(): void {
    if (!this._token() || this._profileState() === 'loading') return;

    this._profileState.set('loading');
    this.profileRequest = this.http
      .get<{ data: AuthUser }>(`${environment.apiUrl}/me`)
      .pipe(timeout(15_000))
      .subscribe({
        next: ({ data }) => {
          if (!data?.id) {
            this._profileState.set('failed');
            return;
          }
          this._user.set(data);
          this._profileState.set('ready');
          localStorage.setItem(this.userKey, JSON.stringify(data));
        },
        error: () => {
          // A 401 has already cleared the session in the auth interceptor.
          if (this._token()) this._profileState.set('failed');
        },
      });
  }

  login(email: string, password: string): Observable<LoginResponse> {
    return this.http
      .post<LoginResponse>(`${environment.apiUrl}/login`, { email, password })
      .pipe(tap((res) => this.startSession(res)));
  }

  register(data: Registration): Observable<LoginResponse> {
    return this.http
      .post<LoginResponse>(`${environment.apiUrl}/register`, data)
      .pipe(tap((res) => this.startSession(res)));
  }

  private startSession(response: LoginResponse): void {
    if (!response?.access_token) {
      throw new Error('Missing access token');
    }
    this.resetProfile();
    localStorage.setItem(this.tokenKey, response.access_token);
    this._token.set(response.access_token);
    this.loadCurrentUser();
  }

  logout(): Observable<unknown> {
    return this.http.post(`${environment.apiUrl}/logout`, {}).pipe(
      catchError(() => of(null)),
      finalize(() => this.clearToken()),
    );
  }

  clearToken(): void {
    localStorage.removeItem(this.tokenKey);
    this._token.set(null);
    this.resetProfile();
  }

  private resetProfile(): void {
    this.profileRequest?.unsubscribe();
    this._profileState.set('idle');
    this._user.set(null);
    localStorage.removeItem(this.userKey);
  }

  private readStoredUser(): AuthUser | null {
    const raw = localStorage.getItem(this.userKey);
    if (!raw) {
      return null;
    }
    try {
      return JSON.parse(raw) as AuthUser;
    } catch {
      localStorage.removeItem(this.userKey);
      return null;
    }
  }
}
