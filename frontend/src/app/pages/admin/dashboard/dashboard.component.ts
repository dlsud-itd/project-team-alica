import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AdminEventsService } from '../../../core/admin/admin-events.service';
import { AdminEvent, ReviewDecision } from '../../../core/admin/admin.models';
import { ApprovalStatus } from '../../../core/organizer/organizer.models';

export type ApprovalTab = ApprovalStatus | 'All';
export type EventSortField = 'name' | 'organizer' | 'starts_at' | 'registrations' | 'submitted_at' | 'approval';
export type SortDir = 'asc' | 'desc';

@Component({
  imports: [DatePipe, ReactiveFormsModule, RouterLink],
  selector: 'app-admin-dashboard',
  // Shares the organizer dashboard's table, card and dialog styles.
  styleUrls: [
    '../../organizer/dashboard/dashboard.component.scss',
    './dashboard.component.scss',
  ],
  templateUrl: './dashboard.component.html',
})
export class AdminDashboard {
  private readonly adminEvents = inject(AdminEventsService);

  constructor() {
    this.load();
  }

  readonly loadError = signal('');

  load(): void {
    this.loadError.set('');
    this.adminEvents.loadEvents().subscribe({
      error: () => this.loadError.set('Could not load events. Please try again.'),
    });
  }

  readonly now = new Date();
  readonly tabs: ApprovalTab[] = ['Pending', 'Approved', 'Rejected', 'All'];
  readonly events = this.adminEvents.events;
  readonly eventsLoaded = this.adminEvents.eventsLoaded;
  readonly activeTab = signal<ApprovalTab>('Pending');
  readonly sortField = signal<EventSortField>('submitted_at');
  readonly sortDir = signal<SortDir>('desc');
  readonly searchControl = new FormControl('', { nonNullable: true });
  private readonly searchText = toSignal(this.searchControl.valueChanges, { initialValue: '' });
  readonly notice = signal('');

  readonly counts = computed(() => {
    const counts: Record<ApprovalTab, number> = {
      Pending: 0,
      Approved: 0,
      Rejected: 0,
      All: this.events().length,
    };
    for (const event of this.events()) counts[event.approval_status]++;
    return counts;
  });

  readonly totalRegistrations = computed(() =>
    this.events().reduce((total, event) => total + event.registrations_count, 0),
  );

  readonly filteredEvents = computed(() => {
    const tab = this.activeTab();
    const query = this.searchText().trim().toLocaleLowerCase();
    const field = this.sortField();
    const dir = this.sortDir() === 'asc' ? 1 : -1;

    return this.events()
      .filter((event) => {
        const matchesTab = tab === 'All' || event.approval_status === tab;
        const matchesQuery =
          !query ||
          [event.name, event.venue, event.organizer_name, event.organizer_email].some((f) =>
            f.toLocaleLowerCase().includes(query),
          );
        return matchesTab && matchesQuery;
      })
      .sort((a, b) => {
        switch (field) {
          case 'name':
            return a.name.localeCompare(b.name) * dir;
          case 'organizer':
            return a.organizer_name.localeCompare(b.organizer_name) * dir;
          case 'starts_at':
            return (new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime()) * dir;
          case 'registrations':
            return (a.registrations_count - b.registrations_count) * dir;
          case 'submitted_at':
            return (new Date(a.submitted_at).getTime() - new Date(b.submitted_at).getTime()) * dir;
          case 'approval':
            return a.approval_status.localeCompare(b.approval_status) * dir;
        }
      });
  });

  setSortField(value: string): void {
    const field = value as EventSortField;
    this.sortField.set(field);
    this.sortDir.set(field === 'submitted_at' || field === 'starts_at' || field === 'registrations' ? 'desc' : 'asc');
  }

  toggleSortDir(): void {
    this.sortDir.set(this.sortDir() === 'asc' ? 'desc' : 'asc');
  }

  // Review dialog state
  readonly reviewingEvent = signal<AdminEvent | null>(null);
  readonly reviewError = signal('');
  readonly submittingDecision = signal<ReviewDecision | null>(null);
  readonly archiving = signal(false);

  toggleArchive(): void {
    const event = this.reviewingEvent();
    if (!event || this.archiving()) return;

    const nextArchived = !event.is_archived;
    this.archiving.set(true);
    this.reviewError.set('');
    this.adminEvents.setArchived(event.id, nextArchived).subscribe({
      next: (updated) => {
        this.archiving.set(false);
        this.notice.set(
          nextArchived
            ? `"${updated.name}" was archived and hidden from public listings.`
            : `"${updated.name}" was unarchived.`,
        );
        this.closeReview();
      },
      error: (err: HttpErrorResponse) => {
        this.archiving.set(false);
        this.reviewError.set(
          err.error?.message ?? 'Could not update archive status. Please try again.',
        );
      },
    });
  }

  openReview(event: AdminEvent): void {
    this.reviewingEvent.set(event);
    this.reviewError.set('');
  }

  closeReview(): void {
    this.reviewingEvent.set(null);
    this.reviewError.set('');
  }

  submitReview(decision: ReviewDecision): void {
    const event = this.reviewingEvent();
    if (!event) return;

    this.submittingDecision.set(decision);
    this.adminEvents
      .reviewEvent(event.id, { decision })
      .subscribe({
        next: (updated) => {
          this.submittingDecision.set(null);
          this.notice.set(
            decision === 'APPROVED'
              ? `"${updated.name}" was approved and is now visible to attendees.`
              : `"${updated.name}" was rejected. The organizer can revise and resubmit it.`,
          );
          this.closeReview();
        },
        error: (err: HttpErrorResponse) => {
          this.submittingDecision.set(null);
          this.reviewError.set(err.error?.message ?? 'Could not save the review. Please try again.');
        },
      });
  }

  // Hard delete dialog state
  readonly deletingEvent = signal<AdminEvent | null>(null);
  readonly deleting = signal(false);
  readonly deleteError = signal('');

  openDeleteConfirm(event: AdminEvent): void {
    this.deletingEvent.set(event);
    this.deleteError.set('');
  }

  closeDeleteConfirm(): void {
    this.deletingEvent.set(null);
    this.deleteError.set('');
  }

  confirmHardDelete(): void {
    const event = this.deletingEvent();
    if (!event) return;

    this.deleting.set(true);
    this.deleteError.set('');
    this.adminEvents.hardDeleteEvent(event.id).subscribe({
      next: () => {
        this.deleting.set(false);
        this.notice.set(`"${event.name}" was permanently deleted.`);
        this.closeDeleteConfirm();
      },
      error: (err: HttpErrorResponse) => {
        this.deleting.set(false);
        this.deleteError.set(err.error?.message ?? 'Could not delete this event. Please try again.');
      },
    });
  }
}
