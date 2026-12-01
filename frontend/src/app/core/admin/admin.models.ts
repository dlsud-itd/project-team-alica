import { OrganizerEvent } from '../organizer/organizer.models';

export interface AdminEvent extends OrganizerEvent {
  organizer_name: string;
  organizer_email: string;
}

export type ReviewDecision = 'APPROVED' | 'REJECTED';

export interface EventReview {
  decision: ReviewDecision;
  /** Required by the API when rejecting, so the organizer knows what to fix. */
  notes?: string;
}

/** Only admin is a stored role; organizing and staffing come from event assignments. */
export interface AdminUser {
  id: string;
  fullName: string;
  email: string;
  studentId: string | null;
  affiliation: string | null;
  isAdmin: boolean;
  isActive: boolean;
  mustChangePassword: boolean;
  faceRegistered: boolean;
  createdAt: string;
  organizedEventsCount: number;
  staffedEventsCount: number;
  ticketsCount: number;
}

export interface AdminUserEvent {
  id: string;
  title: string;
  slug: string;
  startDate: string;
  endDate: string;
  approvalStatus: 'PENDING' | 'APPROVED' | 'REJECTED';
}

export interface AdminUserDetail extends AdminUser {
  contactNumber: string | null;
  faceRegisteredAt: string | null;
  updatedAt: string;
  organizedEvents: (AdminUserEvent & { isOwner: boolean })[];
  staffedEvents: (AdminUserEvent & { stations: string[] })[];
  tickets: {
    id: string;
    ticketCode: string;
    status: 'REGISTERED' | 'CHECKED_IN' | 'CANCELLED';
    ticketType: string;
    createdAt: string;
    firstScannedAt: string | null;
    event: AdminUserEvent;
  }[];
}

export interface AdminUserUpdate {
  isAdmin?: boolean;
  isActive?: boolean;
  mustChangePassword?: boolean;
}
