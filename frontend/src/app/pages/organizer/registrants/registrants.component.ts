import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { EMPTY, catchError, filter, finalize, map, switchMap, tap } from 'rxjs';
import { StampCardComponent } from '../../../shared/stamp-card/stamp-card.component';
import { formatRsvpAnswerValue } from '../../../core/models/rsvp-form.models';
import {
  EventRegistrant,
  EventRegistrantProgress,
  GuestFilePreview,
  GuestImportMapping,
  RegistrationStatus,
} from '../../../core/organizer/organizer.models';
import {
  GuestImportResult,
  OrganizerEventsService,
} from '../../../core/organizer/organizer-events.service';
import { AuthService } from '../../../core/auth/auth.service';
import { TicketQrService } from '../../../core/tickets/ticket-qr.service';

export type RegistrantFilter = 'ALL' | 'Registered' | 'Checked In' | 'Cancelled';

export type ColumnTargetRole =
  | 'skip'
  | 'firstName'
  | 'lastName'
  | 'fullName'
  | 'email'
  | 'studentId'
  | 'contactNumber'
  | 'affiliation';

@Component({
  imports: [DatePipe, FormsModule, ReactiveFormsModule, StampCardComponent],
  selector: 'app-organizer-registrants',
  styleUrl: './registrants.component.scss',
  templateUrl: './registrants.component.html',
})
export class OrganizerRegistrants {
  private readonly route = inject(ActivatedRoute);
  private readonly organizerEvents = inject(OrganizerEventsService);
  private readonly auth = inject(AuthService);
  private readonly ticketQr = inject(TicketQrService);

  readonly eventId = toSignal(
    (this.route.parent?.paramMap ?? this.route.paramMap).pipe(
      map((params) => params.get('eventId') ?? ''),
    ),
    { initialValue: '' },
  );
  readonly eventsLoaded = this.organizerEvents.eventsLoaded;
  readonly isOrganizer = computed(() => {
    const user = this.auth.user();
    if (!user) return false;
    if (user.role === 'ADMIN' || user.role === 'ORGANIZER') return true;
    const ev = this.event();
    return !!ev && ev.organizer_id === user.id;
  });
  readonly errorMessage = signal('');
  readonly successMessage = signal('');
  readonly actionLoading = signal(false);
  readonly importLoading = signal(false);
  readonly previewLoading = signal(false);
  readonly includeCredentials = signal(false);
  readonly importResult = signal<GuestImportResult | null>(null);

  // Status Filter
  readonly statusFilter = signal<RegistrantFilter>('ALL');

  // Modal States
  readonly selectedRegistrant = signal<EventRegistrant | null>(null);
  readonly activeQrRegistrant = signal<EventRegistrant | null>(null);
  readonly qrDataUrl = signal<string>('');
  readonly qrLoading = signal<boolean>(false);
  readonly cancellingRegistrant = signal<EventRegistrant | null>(null);
  readonly restoringRegistrant = signal<EventRegistrant | null>(null);

    // Booth progress + stamp card modal
  readonly progressLoading = signal(false);
  readonly progressError = signal(false);
  readonly activeStampRegistrant = signal<EventRegistrant | null>(null);
  readonly activeStampProgress = computed(() => {
    const registrant = this.activeStampRegistrant();
    return registrant ? this.progressFor(registrant) : null;
  });

  // Column Mapping Modal States
  readonly mappingModalOpen = signal(false);
  readonly summaryModalOpen = signal(false);
  readonly importStep = signal<1 | 2 | 3 | 4>(2);
  readonly isDraggingFile = signal(false);
  readonly columnRoles = signal<Record<string, ColumnTargetRole>>({});
  readonly pendingFile = signal<File | null>(null);
  readonly detectedHeaders = signal<string[]>([]);
  readonly sampleRows = signal<string[][]>([]);
  readonly totalFileRows = signal<number>(0);
  readonly hasHeaders = signal(true);
  readonly nameMode = signal<'single' | 'split'>('single');
  readonly selectedFullNameCol = signal('');
  readonly selectedFirstNameCol = signal('');
  readonly selectedLastNameCol = signal('');
  readonly selectedEmailCol = signal('');
  readonly selectedStudentIdCol = signal('');
  readonly selectedContactCol = signal('');
  readonly selectedAffiliationCol = signal('');
  readonly credentialsCopied = signal(false);

  constructor() {
    if (!this.organizerEvents.eventsLoaded()) {
      this.reloadEvents();
    }

    const idSource$ = this.route.parent?.paramMap ?? this.route.paramMap;
    idSource$
      .pipe(
        map((params) => params.get('eventId') ?? ''),
        filter(Boolean),
        switchMap((eventId) => this.organizerEvents.loadRegistrants(eventId)),
        takeUntilDestroyed(),
      )
            .subscribe({
        error: () => this.errorMessage.set('Could not load registrants. Please try again later.'),
      });

    idSource$
      .pipe(
        map((params) => params.get('eventId') ?? ''),
        filter(Boolean),
        tap(() => {
          this.progressLoading.set(true);
          this.progressError.set(false);
        }),
        switchMap((eventId) =>
          this.organizerEvents.loadProgress(eventId).pipe(
            catchError(() => {
              this.progressError.set(true);
              return EMPTY;
            }),
            finalize(() => this.progressLoading.set(false)),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe();
  }
  

  readonly event = computed(() => this.organizerEvents.eventById(this.eventId()));
  readonly loading = this.organizerEvents.loading;
  readonly loadError = this.organizerEvents.error;
  readonly searchControl = new FormControl('', { nonNullable: true });
  private readonly searchText = toSignal(this.searchControl.valueChanges, { initialValue: '' });

  readonly allEventAttendees = computed(() =>
    this.organizerEvents
      .registrants()
      .filter((registrant) => registrant.event_id === this.eventId()),
  );

  readonly registeredCount = computed(
    () =>
      this.allEventAttendees().filter((registrant) => registrant.status === 'Registered').length,
  );
  readonly checkedInCount = computed(
    () =>
      this.allEventAttendees().filter((registrant) => registrant.status === 'Checked In').length,
  );
  readonly cancelledCount = computed(
    () => this.allEventAttendees().filter((registrant) => registrant.status === 'Cancelled').length,
  );

  readonly attendees = computed(() => {
    const filterVal = this.statusFilter();
    const query = this.searchText().trim().toLocaleLowerCase();

    return this.allEventAttendees()
      .filter((registrant) => {
        if (filterVal === 'ALL') return true;
        return registrant.status === filterVal;
      })
      .filter((registrant) => {
        if (!query) return true;
        const nameMatch = registrant.full_name.toLocaleLowerCase().includes(query);
        const emailMatch = registrant.email.toLocaleLowerCase().includes(query);
        const ticketMatch = registrant.ticket_id.toLocaleLowerCase().includes(query);
        return nameMatch || emailMatch || ticketMatch;
      });
  });

  readonly isMappingValid = computed(() => {
    if (!this.selectedEmailCol()) return false;
    if (this.nameMode() === 'single') {
      return !!this.selectedFullNameCol();
    }
    return !!this.selectedFirstNameCol() && !!this.selectedLastNameCol();
  });

  readonly mappedCount = computed(() => {
    return Object.values(this.columnRoles()).filter((r) => r !== 'skip').length;
  });

  readonly skippedCount = computed(() => {
    return Object.values(this.columnRoles()).filter((r) => r === 'skip').length;
  });

  readonly nameMappingSummary = computed(() => {
    if (this.nameMode() === 'single') {
      return this.selectedFullNameCol() || null;
    }
    if (this.selectedFirstNameCol() && this.selectedLastNameCol()) {
      return `${this.selectedFirstNameCol()} + ${this.selectedLastNameCol()}`;
    }
    if (this.selectedFirstNameCol()) {
      return `${this.selectedFirstNameCol()} (missing last name)`;
    }
    if (this.selectedLastNameCol()) {
      return `${this.selectedLastNameCol()} (missing first name)`;
    }
    return null;
  });

  readonly previewRows = computed(() => {
    const raw = this.sampleRows();
    const headers = this.detectedHeaders();
    if (!raw.length || !headers.length) return [];

    const getIdx = (colName: string) => headers.indexOf(colName);
    const fullIdx = getIdx(this.selectedFullNameCol());
    const firstIdx = getIdx(this.selectedFirstNameCol());
    const lastIdx = getIdx(this.selectedLastNameCol());
    const emailIdx = getIdx(this.selectedEmailCol());
    const studentIdx = getIdx(this.selectedStudentIdCol());
    const contactIdx = getIdx(this.selectedContactCol());
    const affIdx = getIdx(this.selectedAffiliationCol());

    return raw.slice(0, 5).map((row) => {
      let name = '';
      if (this.nameMode() === 'single') {
        name = fullIdx >= 0 ? row[fullIdx] ?? '' : '';
      } else {
        const f = firstIdx >= 0 ? row[firstIdx] ?? '' : '';
        const l = lastIdx >= 0 ? row[lastIdx] ?? '' : '';
        name = `${f} ${l}`.trim();
      }

      const email = emailIdx >= 0 ? (row[emailIdx] ?? '').trim() : '';
      const isValidEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
      const issues: string[] = [];
      if (!name) issues.push('Name missing');
      if (!email) issues.push('Email missing');
      else if (!isValidEmail) issues.push('Invalid email format');

      return {
        name: name || '—',
        email: email || '—',
        studentId: studentIdx >= 0 ? row[studentIdx] ?? '—' : '—',
        contact: contactIdx >= 0 ? row[contactIdx] ?? '—' : '—',
        affiliation: affIdx >= 0 && row[affIdx] ? row[affIdx] : 'Guest / Imported Attendee',
        isValid: issues.length === 0,
        issues,
      };
    });
  });

  reloadEvents(): void {
    this.organizerEvents.loadEvents().subscribe({
      error: () => this.errorMessage.set('Could not load events. Please try again later.'),
    });
  }

  setStatusFilter(filter: RegistrantFilter): void {
    this.statusFilter.set(filter);
  }

  statusClass(status: RegistrationStatus): string {
    switch (status) {
      case 'Checked In':
        return 'status-checked-in';
      case 'Cancelled':
        return 'status-cancelled';
      case 'Registered':
      default:
        return 'status-registered';
    }
  }

  openQrPass(registrant: EventRegistrant): void {
    this.activeQrRegistrant.set(registrant);
    this.qrLoading.set(true);
    this.qrDataUrl.set('');

    this.ticketQr
      .toDataUrl({ ticketCode: registrant.ticket_id })
      .then((url) => {
        this.qrDataUrl.set(url);
        this.qrLoading.set(false);
      })
      .catch(() => {
        this.qrLoading.set(false);
        this.errorMessage.set('Failed to generate QR pass.');
      });
  }

  closeQrPass(): void {
    this.activeQrRegistrant.set(null);
    this.qrDataUrl.set('');
    this.qrLoading.set(false);
  }
    progressFor(registrant: EventRegistrant): EventRegistrantProgress | null {
    return this.organizerEvents.progressByTicket()[registrant.id] ?? null;
  }

  openStampCard(registrant: EventRegistrant): void {
    this.activeStampRegistrant.set(registrant);
  }

  closeStampCard(): void {
    this.activeStampRegistrant.set(null);
  }

  downloadQr(registrant: EventRegistrant): void {
    const url = this.qrDataUrl();
    if (!url) return;
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `ticket-${registrant.ticket_id}.png`;
    anchor.click();
  }

  confirmCancel(registrant: EventRegistrant): void {
    this.cancellingRegistrant.set(registrant);
  }

  dismissCancelDialog(): void {
    this.cancellingRegistrant.set(null);
  }

  executeCancel(): void {
    const toCancel = this.cancellingRegistrant();
    const eventId = this.eventId();
    if (!toCancel || !eventId) return;

    this.actionLoading.set(true);
    this.organizerEvents.cancelRegistrant(eventId, toCancel.id).subscribe({
      next: () => {
        this.actionLoading.set(false);
        this.dismissCancelDialog();
        this.successMessage.set(`Cancelled registration for ${toCancel.full_name}.`);
      },
      error: (err: HttpErrorResponse) => {
        this.actionLoading.set(false);
        this.errorMessage.set(err.error?.message ?? 'Could not cancel registration.');
      },
    });
  }

  confirmRestore(registrant: EventRegistrant): void {
    this.restoringRegistrant.set(registrant);
  }

  dismissRestoreDialog(): void {
    this.restoringRegistrant.set(null);
  }

  executeRestore(): void {
    const toRestore = this.restoringRegistrant();
    const eventId = this.eventId();
    if (!toRestore || !eventId) return;

    this.actionLoading.set(true);
    this.organizerEvents.restoreRegistrant(eventId, toRestore.id).subscribe({
      next: () => {
        this.actionLoading.set(false);
        this.dismissRestoreDialog();
        this.successMessage.set(`Restored active registration for ${toRestore.full_name}.`);
      },
      error: (err: HttpErrorResponse) => {
        this.actionLoading.set(false);
        this.errorMessage.set(err.error?.message ?? 'Could not restore registration.');
      },
    });
  }

  rsvpResponseEntries(registrant: EventRegistrant): { label: string; value: string }[] {
    const responses = registrant.rsvp_responses;
    if (!responses) return [];

    const orderedFields = this.event()?.rsvp_config?.customFields ?? [];
    const seen = new Set<string>();
    const entries: { label: string; value: string }[] = [];

    for (const field of orderedFields) {
      const entry = responses[field.id];
      if (!entry) continue;
      seen.add(field.id);
      entries.push({
        label: entry.label || field.label,
        value: formatRsvpAnswerValue(entry),
      });
    }

    for (const [fieldId, entry] of Object.entries(responses)) {
      if (seen.has(fieldId)) continue;
      entries.push({
        label: entry.label || fieldId,
        value: formatRsvpAnswerValue(entry),
      });
    }

    return entries;
  }

  buildRegistrantsCsv(): string {
    const attendees = this.allEventAttendees();
    const config = this.event()?.rsvp_config;

    const includeStudentId =
      (config?.builtInFields.studentId ?? 'optional') !== 'hidden' ||
      attendees.some((a) => Boolean(a.student_id));
    const includeContact =
      (config?.builtInFields.contactNumber ?? 'hidden') !== 'hidden' ||
      attendees.some((a) => Boolean(a.contact_number));
    const includeAffiliation =
      (config?.builtInFields.affiliation ?? 'hidden') !== 'hidden' ||
      attendees.some((a) => Boolean(a.affiliation));

    const customFieldColumns: { id: string; label: string }[] = [];
    const seenFieldIds = new Set<string>();

    for (const field of config?.customFields ?? []) {
      if (seenFieldIds.has(field.id)) continue;
      const hasResponses = attendees.some((a) => Boolean(a.rsvp_responses?.[field.id]));
      if (!field.archived || hasResponses) {
        seenFieldIds.add(field.id);
        customFieldColumns.push({ id: field.id, label: field.label });
      }
    }

    for (const attendee of attendees) {
      for (const [fieldId, entry] of Object.entries(attendee.rsvp_responses ?? {})) {
        if (seenFieldIds.has(fieldId)) continue;
        seenFieldIds.add(fieldId);
        customFieldColumns.push({ id: fieldId, label: entry.label || fieldId });
      }
    }

    const headers: string[] = [
      'full_name',
      'email',
      'ticket_id',
      'registered_at',
      'status',
      ...(includeStudentId ? ['student_id'] : []),
      ...(includeContact ? ['contact_number'] : []),
      ...(includeAffiliation ? ['affiliation'] : []),
      ...customFieldColumns.map((col) => col.label),
    ];

    const rows = attendees.map((attendee) => {
      const cells: string[] = [
        attendee.full_name,
        attendee.email,
        attendee.ticket_id,
        attendee.registered_at,
        attendee.status,
        ...(includeStudentId ? [attendee.student_id ?? ''] : []),
        ...(includeContact ? [attendee.contact_number ?? ''] : []),
        ...(includeAffiliation ? [attendee.affiliation ?? ''] : []),
        ...customFieldColumns.map((col) => {
          const entry = attendee.rsvp_responses?.[col.id];
          return entry ? formatRsvpAnswerValue(entry) : '';
        }),
      ];
      return cells.map((cell) => this.escapeCsv(cell)).join(',');
    });

    return [headers.map((h) => this.escapeCsv(h)).join(','), ...rows].join('\r\n');
  }

  exportRegistrants(): void {
    const csv = this.buildRegistrantsCsv();
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${this.event()?.name ?? 'event'}-registrants.csv`
      .toLocaleLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    anchor.click();
    URL.revokeObjectURL(url);
  }

  openImportModal(): void {
    this.importStep.set(this.pendingFile() ? 2 : 1);
    this.mappingModalOpen.set(true);
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.handleFileSelected(file);
  }

  handleFileSelected(file: File): void {
    this.errorMessage.set('');
    this.successMessage.set('');

    if (!/\.(csv|xlsx)$/i.test(file.name)) {
      this.errorMessage.set('Please choose a .csv or .xlsx file.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      this.errorMessage.set('File size exceeds the 5 MiB limit.');
      return;
    }

    const eventId = this.eventId();
    if (!eventId) {
      this.errorMessage.set('Event could not be determined.');
      return;
    }

    this.pendingFile.set(file);
    this.previewLoading.set(true);

    this.organizerEvents.previewGuestFile(eventId, file).subscribe({
      next: (preview: GuestFilePreview) => {
        this.previewLoading.set(false);
        this.detectedHeaders.set(preview.detectedHeaders);
        this.sampleRows.set(preview.sampleRows);
        this.totalFileRows.set(preview.totalRows);
        this.autoDetectColumns(preview.detectedHeaders);
        this.importStep.set(2);
        this.mappingModalOpen.set(true);
      },
      error: () => {
        this.previewLoading.set(false);
        // Fallback for CSV if preview endpoint fails
        if (/\.csv$/i.test(file.name)) {
          this.parseCsvFallback(file);
        } else {
          this.errorMessage.set('Could not inspect file columns. Please check file format.');
        }
      },
    });
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDraggingFile.set(true);
  }

  onDragLeave(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDraggingFile.set(false);
  }

  onFileDrop(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDraggingFile.set(false);
    const files = event.dataTransfer?.files;
    if (files && files.length > 0) {
      this.handleFileSelected(files[0]);
    }
  }

  private parseCsvFallback(file: File): void {
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = String(e.target?.result ?? '');
      const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
      if (lines.length < 1) {
        this.errorMessage.set('The uploaded CSV file is empty.');
        return;
      }
      const headers = lines[0].split(',').map((h) => h.replace(/^"|"$/g, '').trim());
      const sample = lines.slice(1, 4).map((line) =>
        line.split(',').map((cell) => cell.replace(/^"|"$/g, '').trim()),
      );
      this.detectedHeaders.set(headers);
      this.sampleRows.set(sample);
      this.totalFileRows.set(Math.max(0, lines.length - 1));
      this.autoDetectColumns(headers);
      this.importStep.set(2);
      this.mappingModalOpen.set(true);
    };
    reader.readAsText(file);
  }

  getColumnRole(header: string): ColumnTargetRole {
    return this.columnRoles()[header] ?? 'skip';
  }

  getColIndex(header: string): number {
    return this.detectedHeaders().indexOf(header);
  }

  onColumnRoleChange(header: string, event: Event): void {
    const select = event.target as HTMLSelectElement | null;
    if (!select) return;
    this.setColumnRole(header, select.value as ColumnTargetRole);
  }

  setColumnRole(header: string, role: ColumnTargetRole): void {
    const current = { ...this.columnRoles() };

    // If mapping to a single-use target, unmap any other column that previously held it
    if (role !== 'skip') {
      for (const [col, r] of Object.entries(current)) {
        if (col !== header && r === role) {
          current[col] = 'skip';
        }
      }
    }

    current[header] = role;
    this.columnRoles.set(current);
    this.syncLegacySignalsFromRoles(current);
  }

  private syncLegacySignalsFromRoles(roles: Record<string, ColumnTargetRole>): void {
    let full = '';
    let first = '';
    let last = '';
    let email = '';
    let studentId = '';
    let contact = '';
    let affiliation = '';

    for (const [col, role] of Object.entries(roles)) {
      if (role === 'fullName') full = col;
      else if (role === 'firstName') first = col;
      else if (role === 'lastName') last = col;
      else if (role === 'email') email = col;
      else if (role === 'studentId') studentId = col;
      else if (role === 'contactNumber') contact = col;
      else if (role === 'affiliation') affiliation = col;
    }

    if (full) {
      this.nameMode.set('single');
      this.selectedFullNameCol.set(full);
      this.selectedFirstNameCol.set('');
      this.selectedLastNameCol.set('');
    } else {
      this.nameMode.set('split');
      this.selectedFullNameCol.set('');
      this.selectedFirstNameCol.set(first);
      this.selectedLastNameCol.set(last);
    }

    this.selectedEmailCol.set(email);
    this.selectedStudentIdCol.set(studentId);
    this.selectedContactCol.set(contact);
    this.selectedAffiliationCol.set(affiliation);
  }

  private autoDetectColumns(headers: string[]): void {
    const normalize = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, '');

    const roles: Record<string, ColumnTargetRole> = {};
    for (const h of headers) {
      roles[h] = 'skip';
    }

    let full = '';
    let first = '';
    let last = '';
    let email = '';
    let studentId = '';
    let contact = '';
    let affiliation = '';

    for (const h of headers) {
      const n = normalize(h);
      if (!email && (n.includes('email') || n.includes('mail'))) {
        email = h;
      } else if (!first && (n.includes('firstname') || n.includes('fname') || n === 'first')) {
        first = h;
      } else if (!last && (n.includes('lastname') || n.includes('lname') || n.includes('surname') || n === 'last')) {
        last = h;
      } else if (!full && (n.includes('fullname') || n === 'name' || n.includes('completename'))) {
        full = h;
      } else if (!studentId && (n.includes('studentid') || n.includes('studentno') || n.includes('idnumber') || n === 'id')) {
        studentId = h;
      } else if (!contact && (n.includes('phone') || n.includes('contact') || n.includes('mobile') || n.includes('cell') || n.includes('number'))) {
        contact = h;
      } else if (!affiliation && (n.includes('affiliation') || n.includes('org') || n.includes('company') || n.includes('department') || n.includes('dept'))) {
        affiliation = h;
      }
    }

    if (email) roles[email] = 'email';
    if (first && last) {
      roles[first] = 'firstName';
      roles[last] = 'lastName';
    } else if (full) {
      roles[full] = 'fullName';
    } else if (first) {
      roles[first] = 'firstName';
    }

    if (studentId) roles[studentId] = 'studentId';
    if (contact) roles[contact] = 'contactNumber';
    if (affiliation) roles[affiliation] = 'affiliation';

    this.columnRoles.set(roles);
    this.syncLegacySignalsFromRoles(roles);
  }

  canGoToStep(step: number): boolean {
    if (step === 1) return true;
    if (step === 2) return !!this.pendingFile();
    if (step === 3) return !!this.pendingFile() && this.isMappingValid();
    if (step === 4) return !!this.importResult();
    return false;
  }

  goToStep(step: 1 | 2 | 3 | 4): void {
    if (this.canGoToStep(step)) {
      this.importStep.set(step);
    }
  }

  nextToReview(): void {
    if (this.isMappingValid()) {
      this.importStep.set(3);
    }
  }

  backToMapping(): void {
    this.importStep.set(2);
  }

  cancelMapping(): void {
    this.mappingModalOpen.set(false);
    this.pendingFile.set(null);
    this.importStep.set(2);
  }

  closeImportModal(): void {
    this.mappingModalOpen.set(false);
    this.summaryModalOpen.set(false);
    this.pendingFile.set(null);
    this.importStep.set(2);
  }

  downloadSampleTemplate(): void {
    const csv = 'First Name,Last Name,Email,Affiliation,Student ID,Contact Number\nMaria,Santos,uac0255@dlsud.edu.ph,DLSUD,202300255,09171234567\n';
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'attendees_import_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  executeImport(): void {
    const file = this.pendingFile();
    const eventId = this.eventId();
    if (!file || !eventId || !this.isMappingValid()) return;

    this.importLoading.set(true);
    const mapping: GuestImportMapping = {
      hasHeaders: this.hasHeaders(),
      nameMode: this.nameMode(),
      ...(this.nameMode() === 'single'
        ? { fullNameColumn: this.selectedFullNameCol() }
        : {
            firstNameColumn: this.selectedFirstNameCol(),
            lastNameColumn: this.selectedLastNameCol(),
          }),
      emailColumn: this.selectedEmailCol(),
      ...(this.selectedStudentIdCol() ? { studentIdColumn: this.selectedStudentIdCol() } : {}),
      ...(this.selectedContactCol() ? { contactNumberColumn: this.selectedContactCol() } : {}),
      ...(this.selectedAffiliationCol() ? { affiliationColumn: this.selectedAffiliationCol() } : {}),
    };

    this.organizerEvents
      .importGuestUsers(eventId, file, this.includeCredentials(), mapping)
      .subscribe({
        next: (result) => {
          this.importLoading.set(false);
          this.importResult.set(result);
          this.importStep.set(4);
          this.summaryModalOpen.set(true);
          this.successMessage.set(
            `Imported ${result.summary.created} attendee(s); skipped ${result.summary.skipped} row(s).`,
          );
          this.organizerEvents.loadRegistrants(eventId).subscribe();
        },
        error: (error: HttpErrorResponse) => {
          this.importLoading.set(false);
          const message = error.error?.message;
          this.errorMessage.set(
            Array.isArray(message)
              ? message.join(', ')
              : (message ?? 'Could not import guest accounts.'),
          );
        },
      });
  }

  closeSummaryModal(): void {
    this.summaryModalOpen.set(false);
  }

  copyAllCredentials(): void {
    const creds = this.importResult()?.credentials;
    if (!creds?.length) return;
    const text = creds
      .map((c) => `${c.email}: ${c.temporaryPassword}`)
      .join('\n');
    navigator.clipboard.writeText(text);
    this.credentialsCopied.set(true);
    setTimeout(() => this.credentialsCopied.set(false), 2000);
  }

  copySingleCredential(cred: { email: string; temporaryPassword: string }): void {
    navigator.clipboard.writeText(cred.temporaryPassword);
  }

  private escapeCsv(value: string): string {
    const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    return `"${safe.replaceAll('"', '""')}"`;
  }
}
