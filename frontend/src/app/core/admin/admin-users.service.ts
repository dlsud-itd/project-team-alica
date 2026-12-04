import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, map, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AdminUser, AdminUserDetail, AdminUserUpdate } from './admin.models';

interface ApiResponse<T> {
  success: boolean;
  data: T;
}

@Injectable({ providedIn: 'root' })
export class AdminUsersService {
  private readonly http = inject(HttpClient);
  private readonly usersState = signal<AdminUser[]>([]);
  private readonly usersLoadedState = signal(false);

  // Cached across visits so the Users tab renders instantly while it refreshes, like event review.
  readonly users = this.usersState.asReadonly();
  readonly usersLoaded = this.usersLoadedState.asReadonly();

  private get api(): string {
    return `${environment.apiUrl}/admin/users`;
  }

  list(): Observable<AdminUser[]> {
    return this.http.get<ApiResponse<AdminUser[]>>(this.api).pipe(
      map((res) => res.data),
      tap({
        next: (users) => {
          this.usersState.set(users);
          this.usersLoadedState.set(true);
        },
        error: () => this.usersLoadedState.set(true),
      }),
    );
  }

  get(id: string): Observable<AdminUserDetail> {
    return this.http.get<ApiResponse<AdminUserDetail>>(`${this.api}/${id}`).pipe(map((res) => res.data));
  }

  update(id: string, changes: AdminUserUpdate): Observable<AdminUserDetail> {
    return this.http
      .patch<ApiResponse<AdminUserDetail>>(`${this.api}/${id}`, changes)
      .pipe(
        map((res) => res.data),
        // Keep the cached list in step so badges are right when going back.
        tap((updated) => this.usersState.update((users) => users.map((u) => (u.id === id ? { ...u, ...updated } : u)))),
      );
  }

  hardDelete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.api}/${id}`).pipe(
      tap(() => this.usersState.update((users) => users.filter((u) => u.id !== id))),
    );
  }
}
