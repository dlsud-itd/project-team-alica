import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import {
  CertificationSummary,
  ProgressSummary,
  TicketStamp,
} from '../../core/attendee/attendee-progress.models';

export interface StampGroup {
  station: TicketStamp;
  children: TicketStamp[];
}

/**
 * Event "passport": overall progress bar, certification eligibility & progress,
 * and, in full mode, separate stamp grids for Required for Certification and
 * Optional Booths (with sub-booths grouped under their parent booths).
 * Compact mode shows only the progress summary.
 */
@Component({
  selector: 'app-stamp-card',
  standalone: true,
  imports: [DatePipe, NgTemplateOutlet],
  templateUrl: './stamp-card.component.html',
  styleUrl: './stamp-card.component.scss',
})
export class StampCardComponent {
  readonly progress = input.required<ProgressSummary>();
  readonly stamps = input<TicketStamp[]>([]);
  readonly compact = input(false);
  /** Checkpoint id to highlight (e.g. the stamp just earned). */
  readonly highlightId = input<string | null>(null);
  /** True when the attendee already holds a certificate for this event. */
  readonly certificateEarned = input(false);

  private readonly allGroups = computed<StampGroup[]>(() => {
    const list = this.stamps();
    const byId = new Set(list.map((s) => s.checkpointId));
    const roots = list.filter((s) => !s.parentId || !byId.has(s.parentId));
    return roots.map((station) => ({
      station,
      children: list.filter((s) => s.parentId === station.checkpointId),
    }));
  });

  readonly requiredGroups = computed<StampGroup[]>(() =>
    this.allGroups().filter((g) => Boolean(g.station.requiredForCertification)),
  );

  readonly optionalGroups = computed<StampGroup[]>(() =>
    this.allGroups().filter((g) => !g.station.requiredForCertification),
  );

  readonly requiredStamps = computed(() =>
    this.stamps().filter((s) => Boolean(s.requiredForCertification)),
  );

  readonly optionalStamps = computed(() =>
    this.stamps().filter((s) => !s.requiredForCertification),
  );

  readonly certification = computed<CertificationSummary>(() => {
    const fromApi = this.progress().certification;
    if (fromApi) {
      return fromApi;
    }

    const required = this.requiredStamps();
    const requiredTotalCount = required.length;
    const requiredVisitedCount = required.filter((s) => s.visited).length;
    const hasRequiredBooths = requiredTotalCount > 0;
    const requiredPercent = hasRequiredBooths
      ? Math.round((requiredVisitedCount / requiredTotalCount) * 100)
      : 100;

    return {
      requiredVisitedCount,
      requiredTotalCount,
      requiredPercent,
      hasRequiredBooths,
      eligible: !hasRequiredBooths || requiredVisitedCount >= requiredTotalCount,
    };
  });

  readonly label = computed(() => {
    const p = this.progress();
    if (p.totalCount === 0) return 'No booths set up for this event yet';
    if (p.completed) return `All ${p.totalCount} booths visited!`;
    return `${p.visitedCount} of ${p.totalCount} booths visited`;
  });

  readonly barWidth = computed(() => {
    const percent = this.progress().percent;
    return `${Math.min(100, Math.max(0, percent))}%`;
  });

  readonly certBarWidth = computed(() => {
    const percent = this.certification().requiredPercent;
    return `${Math.min(100, Math.max(0, percent))}%`;
  });

  readonly certificationLabel = computed(() => {
    const cert = this.certification();
    if (!cert.hasRequiredBooths) {
      return 'No booths required for certification';
    }
    if (this.certificateEarned() && !cert.eligible) {
      return `Certificate earned · ${cert.requiredVisitedCount} of ${cert.requiredTotalCount} required booths (newer booths are optional for you)`;
    }
    if (cert.eligible) {
      return `Certification requirements fulfilled (${cert.requiredVisitedCount} of ${cert.requiredTotalCount} required)`;
    }
    return `${cert.requiredVisitedCount} of ${cert.requiredTotalCount} required booths completed`;
  });
}