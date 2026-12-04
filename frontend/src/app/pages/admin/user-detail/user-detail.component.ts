import { DatePipe, TitleCasePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AdminUsersService } from '../../../core/admin/admin-users.service';
import { AdminUserDetail, AdminUserUpdate } from '../../../core/admin/admin.models';
import { AuthService } from '../../../core/auth/auth.service';

type PendingAction =
  | 'grant-admin'
  | 'revoke-admin'
  | 'force-reset'
  | 'cancel-reset'
  | 'deactivate'
  | 'reactivate'
  | 'delete-user';

const ACTIONS: Record<PendingAction, { title: string; body: string; confirm: string; change: AdminUserUpdate; done: string }> = {
  'grant-admin': {
    title: 'Grant admin access?',
    body: 'This user will be able to review events and manage every user, including other admins.',
    confirm: 'Grant admin',
    change: { isAdmin: true },
    done: 'now has admin access.',
  },
  'revoke-admin': {
    title: 'Remove admin access?',
    body: 'This user keeps their account, events, and tickets but loses the Admin Console.',
    confirm: 'Remove admin',
    change: { isAdmin: false },
    done: 'no longer has admin access.',
  },
  deactivate: {
    title: 'Deactivate this account?',
    body: 'This user is signed out right away and cannot sign in until reactivated. Their events, tickets, and history stay as they are.',
    confirm: 'Deactivate',
    change: { isActive: false },
    done: 'has been deactivated.',
  },
  reactivate: {
    title: 'Reactivate this account?',
    body: 'This user will be able to sign in again with their existing password.',
    confirm: 'Reactivate',
    change: { isActive: true },
    done: 'can sign in again.',
  },
  'force-reset': {
    title: 'Require a new password?',
    body: 'The next time this user signs in, they must choose a new password before doing anything else.',
    confirm: 'Require reset',
    change: { mustChangePassword: true },
    done: 'must set a new password at their next sign-in.',
  },
  'cancel-reset': {
    title: 'Cancel the password reset?',
    body: 'This user will no longer be asked to change their password at sign-in.',
    confirm: 'Cancel reset',
    change: { mustChangePassword: false },
    done: 'will no longer be asked to change their password.',
  },
  'delete-user': {
    title: 'Permanently delete this user?',
    body: 'This cannot be undone. The user account, any events they own, and any scan logs they recorded will be permanently removed.',
    confirm: 'Delete permanently',
    change: {},
    done: 'has been permanently deleted.',
  },
};

@Component({
  imports: [DatePipe, RouterLink, TitleCasePipe],
  selector: 'app-admin-user-detail',
  styleUrls: [
    '../../organizer/dashboard/dashboard.component.scss',
    '../dashboard/dashboard.component.scss',
    '../users/users.component.scss',
    './user-detail.component.scss',
  ],
  templateUrl: './user-detail.component.html',
})
export class AdminUserDetailPage {
  private readonly adminUsers = inject(AdminUsersService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly userId = inject(ActivatedRoute).snapshot.paramMap.get('userId')!;

  readonly user = signal<AdminUserDetail | null>(null);
  readonly error = signal('');
  readonly notice = signal('');
  readonly pending = signal<PendingAction | null>(null);
  readonly saving = signal(false);
  readonly actionError = signal('');
  readonly isSelf = computed(() => this.auth.user()?.id === this.userId);
  readonly pendingAction = computed(() => {
    const action = this.pending();
    return action ? ACTIONS[action] : null;
  });

  constructor() {
    this.adminUsers.get(this.userId).subscribe({
      next: (user) => this.user.set(user),
      error: (err: HttpErrorResponse) =>
        this.error.set(err.status === 404 ? 'This user does not exist.' : 'Could not load this user.'),
    });
  }

  ask(action: PendingAction): void {
    this.actionError.set('');
    this.pending.set(action);
  }

  confirm(): void {
    const actionKey = this.pending();
    const action = this.pendingAction();
    if (!action || !actionKey) return;
    this.saving.set(true);

    if (actionKey === 'delete-user') {
      this.adminUsers.hardDelete(this.userId).subscribe({
        next: () => {
          this.saving.set(false);
          this.pending.set(null);
          void this.router.navigate(['/admin/users']);
        },
        error: (err: HttpErrorResponse) => {
          this.saving.set(false);
          this.actionError.set(err.error?.message ?? 'Could not delete this user. Please try again.');
        },
      });
      return;
    }

    this.adminUsers.update(this.userId, action.change).subscribe({
      next: (user) => {
        this.user.set(user);
        this.saving.set(false);
        this.pending.set(null);
        this.notice.set(`${user.fullName} ${action.done}`);
      },
      error: (err: HttpErrorResponse) => {
        this.saving.set(false);
        this.actionError.set(err.error?.message ?? 'Could not save the change. Please try again.');
      },
    });
  }
}
