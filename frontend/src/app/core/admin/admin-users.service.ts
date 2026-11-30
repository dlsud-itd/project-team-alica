import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AdminUser, AdminUserDetail, AdminUserUpdate } from './admin.models';

interface ApiResponse<T> {
  success: boolean;
  data: T;
}

@Injectable({ providedIn: 'root' })
export class AdminUsersService {
  private readonly http = inject(HttpClient);

  private get api(): string {
    return `${environment.apiUrl}/admin/users`;
  }

  list(): Observable<AdminUser[]> {
    return this.http.get<ApiResponse<AdminUser[]>>(this.api).pipe(map((res) => res.data));
  }

  get(id: string): Observable<AdminUserDetail> {
    return this.http.get<ApiResponse<AdminUserDetail>>(`${this.api}/${id}`).pipe(map((res) => res.data));
  }

  update(id: string, changes: AdminUserUpdate): Observable<AdminUserDetail> {
    return this.http
      .patch<ApiResponse<AdminUserDetail>>(`${this.api}/${id}`, changes)
      .pipe(map((res) => res.data));
  }
}
