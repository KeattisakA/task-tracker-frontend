import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, catchError, finalize, of, tap } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface LoginResponse {
  access_token: string;
  token_type: string;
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

  private readonly _token = signal<string | null>(
    localStorage.getItem(this.tokenKey),
  );
  private readonly _user = signal<AuthUser | null>(this.readStoredUser());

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
    if (!this._token()) {
      return;
    }

    this.http.get<{ data: AuthUser }>(`${environment.apiUrl}/me`).subscribe({
      next: (res) => {
        localStorage.setItem(this.userKey, JSON.stringify(res.data));
        this._user.set(res.data);
      },
      error: () => {
        // Keep stored user unless interceptor clears token on 401
      },
    });
  }

  login(email: string, password: string): Observable<LoginResponse> {
    return this.http
      .post<LoginResponse>(`${environment.apiUrl}/login`, { email, password })
      .pipe(
        tap((res) => {
          localStorage.setItem(this.tokenKey, res.access_token);
          this._token.set(res.access_token);
          this.loadCurrentUser();
        }),
      );
  }

  logout(): Observable<unknown> {
    return this.http.post(`${environment.apiUrl}/logout`, {}).pipe(
      catchError(() => of(null)),
      finalize(() => this.clearToken()),
    );
  }

  clearToken(): void {
    localStorage.removeItem(this.tokenKey);
    localStorage.removeItem(this.userKey);
    this._token.set(null);
    this._user.set(null);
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
