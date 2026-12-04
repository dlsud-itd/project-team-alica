import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, map, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthUser, ROLE_HOME, SavedProfile, UserRole } from './auth.models';
import { SessionResetRegistry } from './session-reset.registry';

export type RegisterPayload = {
  fullName: string;
  email: string;
  password: string;
  studentId?: string;
  affiliation?: string;
};

export type LoginPayload = {
  email: string;
  password: string;
};

export interface AuthResponse {
  success: boolean;
  data: {
    user: AuthUser;
    token: string;
  };
}

export interface ChangePasswordResponse {
  success: boolean;
  data: AuthUser;
}

export interface ForgotPasswordResult {
  sent: boolean;
  resetToken: string;
  expiresInMinutes: number;
}

export interface ForgotPasswordResponse {
  success: boolean;
  data: ForgotPasswordResult;
}

export interface ResetPasswordPayload {
  email: string;
  code: string;
  resetToken: string;
  newPassword: string;
}

export interface ResetPasswordResponse {
  success: boolean;
  data: {
    message: string;
  };
}

const STORAGE_KEY = 'checkpoint.session';
const CLIENT_STORAGE_KEYS = [
  'checkpoint_user',
  'registered_attendee',
  'checkpoint_events_cache',
  'checkpoint_events_cache_time',
  'checkpoint.scanner.station',
] as const;
const ORGANIZER_SCANNER_PREFIX = 'checkpoint.organizer.scanner.station.';

interface Session {
  user: AuthUser;
  token: string;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly router = inject(Router);
  private readonly http = inject(HttpClient);
  private readonly sessionReset = inject(SessionResetRegistry, { optional: true });
  private readonly api = environment.apiUrl;
  private readonly session = signal<Session | null>(this.restore());

  readonly user = computed(() => this.session()?.user ?? null);
  readonly token = computed(() => this.session()?.token ?? null);
  readonly isAuthenticated = computed(() => this.session() !== null);

  login(data: LoginPayload): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${this.api}/auth/login`, data);
  }

  register(data: RegisterPayload): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${this.api}/auth/register`, data);
  }

  changePassword(
    currentPassword: string,
    newPassword: string,
  ): Observable<AuthUser> {
    return this.http
      .post<ChangePasswordResponse>(`${this.api}/auth/change-password`, {
        currentPassword,
        newPassword,
      })
      .pipe(
        map((response) => response.data),
        tap((user) => {
          const currentSession = this.session();
          if (currentSession) {
            this.setSession(user, currentSession.token, this.isPersistedInLocalStorage());
          }
        }),
      );
  }

  forgotPassword(email: string): Observable<ForgotPasswordResult> {
    return this.http
      .post<ForgotPasswordResponse>(`${this.api}/auth/forgot-password`, {
        email,
      })
      .pipe(map((response) => response.data));
  }

  resetPassword(payload: ResetPasswordPayload): Observable<string> {
    return this.http
      .post<ResetPasswordResponse>(`${this.api}/auth/reset-password`, payload)
      .pipe(map((response) => response.data.message));
  }

  getProfiles(): Observable<SavedProfile[]> {
    return this.http
      .get<{ success: boolean; data: SavedProfile[] }>(`${this.api}/auth/profiles`)
      .pipe(map((res) => res.data));
  }

  saveProfile(profile: {
    profileName: string;
    fullName: string;
    studentId?: string;
    contactNumber?: string;
    affiliation?: string;
    isDefault?: boolean;
  }): Observable<SavedProfile> {
    return this.http
      .post<{ success: boolean; data: SavedProfile }>(`${this.api}/auth/profiles`, profile)
      .pipe(map((res) => res.data));
  }

  deleteProfile(profileId: string): Observable<void> {
    return this.http
      .delete<{ success: boolean; message: string }>(`${this.api}/auth/profiles/${profileId}`)
      .pipe(map(() => undefined));
  }

  /** Call this after a successful login/register API response. */
  setSession(user: AuthUser, token: string, rememberMe = true): void {
    const previousUserId = this.session()?.user.id;
    if (previousUserId && previousUserId !== user.id) {
      this.clearClientSessionState();
    }
    const session = { user, token };
    this.session.set(session);
    try {
      const target = rememberMe ? localStorage : sessionStorage;
      const other = rememberMe ? sessionStorage : localStorage;
      target.setItem(STORAGE_KEY, JSON.stringify(session));
      other.removeItem(STORAGE_KEY);
    } catch {
      // Storage unavailable (e.g. private mode); session lives in memory only.
    }
  }

  /** Updates the cached user's avatarUrl in memory and localStorage. */
  setAvatarUrl(avatarUrl: string | null): void {
    const current = this.session();
    if (!current) return;
    this.setSession({ ...current.user, avatarUrl }, current.token);
  }

  logout(redirectTo: string | null = '/login'): void {
    this.session.set(null);
    try {
      localStorage.removeItem(STORAGE_KEY);
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {}
    this.clearClientSessionState();
    if (redirectTo) {
      this.router.navigateByUrl(redirectTo);
    }
  }

  private clearClientSessionState(): void {
    try {
      for (const key of CLIENT_STORAGE_KEYS) {
        localStorage.removeItem(key);
      }
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (key?.startsWith(ORGANIZER_SCANNER_PREFIX)) {
          localStorage.removeItem(key);
        }
      }
    } catch {
      // Storage unavailable fallback
    }
    try {
      sessionStorage.removeItem('checkpoint_face_id_dismissed');
    } catch {
      // Storage unavailable fallback
    }
    this.sessionReset?.resetAll();
  }

  hasRole(...roles: UserRole[]): boolean {
    const role = this.user()?.role;
    return role !== undefined && roles.includes(role);
  }

  /** Home route for the current user's role, or the public events page. */
  homeUrl(): string {
    const role = this.user()?.role;
    return role ? ROLE_HOME[role] : '/events';
  }

  private restore(): Session | null {
    try {
      const raw =
        localStorage.getItem(STORAGE_KEY) ?? sessionStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const session = JSON.parse(raw) as Session;
      if (!session?.token || !session?.user || this.isTokenExpired(session.token)) {
        localStorage.removeItem(STORAGE_KEY);
        sessionStorage.removeItem(STORAGE_KEY);
        return null;
      }
      return session;
    } catch {
      return null;
    }
  }

  private isPersistedInLocalStorage(): boolean {
    try {
      return localStorage.getItem(STORAGE_KEY) !== null;
    } catch {
      return true;
    }
  }

  private isTokenExpired(token: string): boolean {
    const parts = token.split('.');
    if (parts.length !== 3) return false;
    try {
      const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
      const payload = JSON.parse(atob(padded)) as { exp?: unknown };
      return typeof payload.exp === 'number' && payload.exp * 1000 <= Date.now();
    } catch {
      return false;
    }
  }
}
