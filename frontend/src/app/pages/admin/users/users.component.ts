import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AdminUsersService } from '../../../core/admin/admin-users.service';
import { AdminUser } from '../../../core/admin/admin.models';

export type UserTab = 'All' | 'Admins' | 'Organizers' | 'Staff';
export type UserSortField =
  | 'fullName'
  | 'studentId'
  | 'organizedEventsCount'
  | 'staffedEventsCount'
  | 'ticketsCount'
  | 'createdAt';
export type SortDir = 'asc' | 'desc';

const TAB_FILTERS: Record<UserTab, (user: AdminUser) => boolean> = {
  All: () => true,
  Admins: (u) => u.isAdmin,
  Organizers: (u) => u.organizedEventsCount > 0,
  Staff: (u) => u.staffedEventsCount > 0,
};

@Component({
  imports: [DatePipe, ReactiveFormsModule, RouterLink],
  selector: 'app-admin-users',
  styleUrls: [
    '../../organizer/dashboard/dashboard.component.scss',
    '../dashboard/dashboard.component.scss',
    './users.component.scss',
  ],
  templateUrl: './users.component.html',
})
export class AdminUsers {
  private readonly adminUsers = inject(AdminUsersService);

  readonly tabs = Object.keys(TAB_FILTERS) as UserTab[];
  readonly pageSize = 10;
  readonly users = this.adminUsers.users;
  readonly loaded = this.adminUsers.usersLoaded;
  readonly error = signal('');
  readonly activeTab = signal<UserTab>('All');
  readonly sortField = signal<UserSortField>('createdAt');
  readonly sortDir = signal<SortDir>('desc');
  readonly currentPage = signal(1);
  readonly searchControl = new FormControl('', { nonNullable: true });
  private readonly searchText = toSignal(this.searchControl.valueChanges, { initialValue: '' });

  constructor() {
    this.load();
    effect(() => {
      this.activeTab();
      this.searchText();
      this.sortField();
      this.sortDir();
      this.currentPage.set(1);
    });
  }

  load(): void {
    this.error.set('');
    this.adminUsers.list().subscribe({
      error: () => this.error.set('Could not load users. Please try again.'),
    });
  }

  readonly counts = computed(() => {
    const users = this.users();
    const counts = {} as Record<UserTab, number>;
    for (const tab of this.tabs) counts[tab] = users.filter(TAB_FILTERS[tab]).length;
    return counts;
  });

  readonly faceRegisteredCount = computed(() => this.users().filter((u) => u.faceRegistered).length);

  readonly filteredUsers = computed(() => {
    const matchesTab = TAB_FILTERS[this.activeTab()];
    const query = this.searchText().trim().toLocaleLowerCase();
    const field = this.sortField();
    const dir = this.sortDir() === 'asc' ? 1 : -1;

    return this.users()
      .filter(
        (u) =>
          matchesTab(u) &&
          (!query ||
            [u.fullName, u.email, u.studentId ?? '', u.affiliation ?? ''].some((f) =>
              f.toLocaleLowerCase().includes(query),
            )),
      )
      .sort((a, b) => {
        switch (field) {
          case 'fullName':
            return a.fullName.localeCompare(b.fullName) * dir;
          case 'studentId':
            return (a.studentId ?? '').localeCompare(b.studentId ?? '') * dir;
          case 'organizedEventsCount':
            return (a.organizedEventsCount - b.organizedEventsCount) * dir;
          case 'staffedEventsCount':
            return (a.staffedEventsCount - b.staffedEventsCount) * dir;
          case 'ticketsCount':
            return (a.ticketsCount - b.ticketsCount) * dir;
          case 'createdAt':
            return (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()) * dir;
        }
      });
  });

  setSortField(value: string): void {
    const field = value as UserSortField;
    this.sortField.set(field);
    this.sortDir.set(
      field === 'createdAt' ||
        field === 'organizedEventsCount' ||
        field === 'staffedEventsCount' ||
        field === 'ticketsCount'
        ? 'desc'
        : 'asc',
    );
  }

  toggleSortDir(): void {
    this.sortDir.set(this.sortDir() === 'asc' ? 'desc' : 'asc');
  }

  readonly totalPages = computed(() => Math.max(Math.ceil(this.filteredUsers().length / this.pageSize), 1));
  readonly pagedUsers = computed(() => {
    const start = (this.currentPage() - 1) * this.pageSize;
    return this.filteredUsers().slice(start, start + this.pageSize);
  });
  readonly rangeEnd = computed(() => Math.min(this.currentPage() * this.pageSize, this.filteredUsers().length));
}
