import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Subscription, interval } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { OrganizerEventsService } from '../../../core/organizer/organizer-events.service';
import { EventLiveOverview } from '../../../core/organizer/organizer.models';
import { StaffCheckpoint } from '../../../core/staff/scanner.models';
import { SubBoothApi } from '../../../core/staff/sub-booth-api';
import {
  BUCKET_OPTIONS,
  CHART_W,
  MINI_H,
  TimeRange,
  buildFlowChart,
  flowDots,
  buildMiniPath,
  clampView,
  defaultBucket,
  eventDays,
  flowExtent,
  minSpanFor,
  peakBucket,
  sliderFromSpan,
  spanFromSlider,
} from './scan-flow-chart';

type DragMode = 'pan' | 'mini-pan' | 'mini-left' | 'mini-right';

const POLL_MS = 15_000;

/**
 * Live event numbers shown at the top of the Stream tab: KPIs, scan flow
 * and station traffic. Clicking a station selects it (the parent narrows the
 * chart and the activity stream). Read-only; stations are managed in the
 * Stations tab.
 */
@Component({
  imports: [DatePipe, DecimalPipe, RouterLink],
  selector: 'app-event-stats',
  styleUrl: './event-stats.component.scss',
  templateUrl: './event-stats.component.html',
})
export class EventStatsComponent implements OnInit, OnDestroy {
  private readonly auth = inject(AuthService);
  private readonly organizerEvents = inject(OrganizerEventsService);
  private readonly stationsApi = inject(SubBoothApi);

  readonly eventId = input.required<string>();
  /** Selected station id ('' = all). Owned by the parent so the stream table follows it. */
  readonly stationId = input('');
  readonly stationSelect = output<string>();
  readonly lastUpdated = signal<number | null>(null);
  readonly refreshing = signal(false);
  /** Ticks every few seconds so "Updated …s ago" stays current. */
  private readonly now = signal(Date.now());
  readonly overview = signal<EventLiveOverview | null>(null);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly checkpoints = signal<StaffCheckpoint[]>([]);

  private pollSub?: Subscription;
  private clockSub?: Subscription;

  readonly kpis = computed(() => this.overview()?.kpis ?? {
    totalRsvps: 0,
    checkedInAttendees: 0,
    attendanceRate: 0,
    venueOccupancy: 0,
    maxCapacity: null,
    activeStationsCount: 0,
    totalVerifiedScans: 0,
  });

  readonly stationTraffic = computed(() => this.overview()?.stationTraffic ?? []);

  /** Organizers get shortcuts to manage stations. */
  readonly canManageStations = computed(() => {
    const user = this.auth.user();
    const organizerId = this.overview()?.organizerId;
    if (!user) return false;
    if (user.role === 'ADMIN') return true;
    if (organizerId) return organizerId === user.id;
    return user.role === 'ORGANIZER';
  });

  // Map of sub-booth id -> parent booth id
  readonly parentOf = computed(
    () =>
      new Map(
        this.checkpoints()
          .filter((c) => !!c.parentId)
          .map((c) => [c.id, c.parentId as string] as [string, string]),
      ),
  );

  // Station list with each sub-booth placed right under its parent booth
  readonly orderedStations = computed(() => {
    const stations = this.stationTraffic();
    const parentOf = this.parentOf();
    const ids = new Set(stations.map((s) => s.id));
    const childrenByParent = new Map<string, (typeof stations)[number][]>();
    const topLevel: (typeof stations)[number][] = [];

    for (const station of stations) {
      const parentId = parentOf.get(station.id);
      if (parentId && ids.has(parentId)) {
        const list = childrenByParent.get(parentId) ?? [];
        list.push(station);
        childrenByParent.set(parentId, list);
      } else {
        topLevel.push(station);
      }
    }

    return topLevel.flatMap((station) => [station, ...(childrenByParent.get(station.id) ?? [])]);
  });

  // Scans and count of sub-booths, grouped by parent booth
  readonly subTotals = computed(() => {
    const totals = new Map<string, { scans: number; count: number }>();
    const parentOf = this.parentOf();
    for (const station of this.stationTraffic()) {
      const parentId = parentOf.get(station.id);
      if (!parentId) continue;
      const entry = totals.get(parentId) ?? { scans: 0, count: 0 };
      entry.scans += station.scans;
      entry.count += 1;
      totals.set(parentId, entry);
    }
    return totals;
  });

  subTotalFor(stationId: string): { scans: number; count: number } | null {
    return this.subTotals().get(stationId) ?? null;
  }

  isSubBooth(stationId: string): boolean {
    return this.parentOf().has(stationId);
  }

  readonly selectedStation = computed(
    () => this.stationTraffic().find((s) => s.id === this.stationId()) ?? null,
  );

  /** Clicking the selected station again clears the filter. */
  selectStation(id: string): void {
    this.stationSelect.emit(this.stationId() === id ? '' : id);
  }

  // ---- Scan flow timeline (zoom + pan, like a video editor timeline) ----
  readonly chartW = CHART_W;
  readonly miniH = MINI_H;

  /** Flow for the selected station (all stations when none is picked). */
  private readonly stationFlow = computed(() => {
    const flow = this.overview()?.scanFlow ?? [];
    const id = this.stationId();
    return id ? flow.filter((p) => p.stationId === id) : flow;
  });

  /** Everything the timeline can scroll through (same for every station, so the axis stays put). */
  readonly extent = computed(() => {
    const o = this.overview();
    return flowExtent(o?.scanFlow ?? [], o?.startsAt, o?.endsAt, this.now());
  });

  /** Scans inside the timeline only, so the line starts and ends at zero instead of mid-air. */
  private readonly chartFlow = computed(() => {
    const { start, end } = this.extent();
    return this.stationFlow().filter((p) => {
      const t = Date.parse(p.bucketStart);
      return t >= start && t < end;
    });
  });

  readonly bucketOptions = BUCKET_OPTIONS;
  /** null = smart default (hourly for a normal event day). */
  private readonly bucketChoice = signal<number | null>(null);
  readonly bucket = computed(() => this.bucketChoice() ?? defaultBucket(this.extent()));
  private readonly minSpan = computed(() => minSpanFor(this.bucket()));

  /** Busiest bucket across the whole event, so the y-axis holds still while you pan/zoom. */
  private readonly peak = computed(() => peakBucket(this.chartFlow(), this.extent(), this.bucket()));

  readonly bucketLabel = computed(() => {
    const m = this.bucket();
    return m === 60 ? 'per hour' : `per ${m} min`;
  });

  setBucket(minutes: number): void {
    this.bucketChoice.set(minutes);
  }

  /** null = fit the whole extent. followEnd keeps a view pinned to "now" on a live event. */
  private readonly viewState = signal<{ start: number; span: number; followEnd: boolean } | null>(null);

  readonly view = computed<TimeRange>(() => {
    const ext = this.extent();
    const st = this.viewState();
    if (!st) return ext;
    return clampView(st.followEnd ? ext.end - st.span : st.start, st.span, ext, this.minSpan());
  });

  readonly isFit = computed(() => this.viewState() === null);
  readonly chart = computed(() =>
    buildFlowChart(this.chartFlow(), this.view(), this.bucket(), this.peak()),
  );
  readonly dots = computed(() => flowDots(this.chart()));
  readonly miniPath = computed(() => buildMiniPath(this.chartFlow(), this.extent()));
  readonly zoomValue = computed(() =>
    sliderFromSpan(this.view().end - this.view().start, this.extent(), this.minSpan()),
  );
  readonly days = computed(() => eventDays(this.extent()));

  /** Navigator window position, in % of the strip. */
  readonly miniWindow = computed(() => {
    const ext = this.extent();
    const v = this.view();
    const full = ext.end - ext.start;
    return { left: ((v.start - ext.start) / full) * 100, width: ((v.end - v.start) / full) * 100 };
  });

  readonly rangeFormat = computed(() => {
    const v = this.view();
    return new Date(v.start).toDateString() === new Date(v.end).toDateString() ? 'h:mm a' : 'MMM d, h:mm a';
  });

  private readonly hoverFrac = signal<number | null>(null);
  readonly dragging = signal(false);
  private drag: { mode: DragMode; x0: number; width: number; view0: TimeRange } | null = null;

  readonly hoverPoint = computed(() => {
    const f = this.hoverFrac();
    if (f === null || this.dragging()) return null;
    const x = f * CHART_W;
    const pts = this.chart().points.filter((p) => p.leftPct >= 0 && p.leftPct <= 100);
    return pts.reduce<(typeof pts)[number] | null>(
      (best, p) => (!best || Math.abs(p.x - x) < Math.abs(best.x - x) ? p : best),
      null,
    );
  });

  setView(start: number, span: number): void {
    const ext = this.extent();
    const v = clampView(start, span, ext, this.minSpan());
    if (v.end - v.start >= ext.end - ext.start) {
      this.viewState.set(null);
      return;
    }
    this.viewState.set({ start: v.start, span: v.end - v.start, followEnd: v.end >= ext.end - 1000 });
  }

  fit(): void {
    this.viewState.set(null);
  }

  /** Zoom keeping the time under `anchor` (0..1 across the chart) in place. */
  zoomBy(factor: number, anchor = 0.5): void {
    const v = this.view();
    const span = v.end - v.start;
    const at = v.start + anchor * span;
    this.setView(at - anchor * span * factor, span * factor);
  }

  onZoomSlider(value: string): void {
    const v = this.view();
    const span = spanFromSlider(Number(value), this.extent(), this.minSpan());
    this.setView((v.start + v.end) / 2 - span / 2, span);
  }

  jumpToDay(day: TimeRange): void {
    this.setView(day.start, day.end - day.start);
  }

  isDayActive(day: TimeRange): boolean {
    const v = this.view();
    return v.start >= day.start - 1000 && v.end <= day.end + 1000;
  }

  startDrag(event: PointerEvent, mode: DragMode, track: HTMLElement): void {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
    this.drag = { mode, x0: event.clientX, width: track.getBoundingClientRect().width, view0: this.view() };
    this.dragging.set(true);
  }

  /** Clicking the navigator outside its window centres the view there. */
  onMiniTrackDown(event: PointerEvent, track: HTMLElement): void {
    const box = track.getBoundingClientRect();
    const ext = this.extent();
    const v = this.view();
    const at = ext.start + ((event.clientX - box.left) / box.width) * (ext.end - ext.start);
    const span = v.end - v.start;
    this.setView(at - span / 2, span);
    this.startDrag(event, 'mini-pan', track);
  }

  onPointerMove(event: PointerEvent, plot?: HTMLElement): void {
    if (!this.drag) {
      if (plot) {
        const box = plot.getBoundingClientRect();
        this.hoverFrac.set(Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)));
      }
      return;
    }
    const { mode, x0, width, view0 } = this.drag;
    const dxFrac = (event.clientX - x0) / width;
    const span0 = view0.end - view0.start;
    const ext = this.extent();
    const full = ext.end - ext.start;
    if (mode === 'pan') this.setView(view0.start - dxFrac * span0, span0);
    else if (mode === 'mini-pan') this.setView(view0.start + dxFrac * full, span0);
    else if (mode === 'mini-left') {
      const start = Math.min(view0.start + dxFrac * full, view0.end - 1);
      this.setView(start, view0.end - start);
    } else {
      const end = Math.max(view0.end + dxFrac * full, view0.start + 1);
      this.setView(view0.start, end - view0.start);
    }
  }

  endDrag(): void {
    this.drag = null;
    this.dragging.set(false);
  }

  clearHover(): void {
    this.hoverFrac.set(null);
  }

  /** Ctrl/⌘ + wheel (or pinch) zooms at the cursor; sideways or Shift + wheel pans. Plain wheel scrolls the page. */
  onWheel(event: WheelEvent, plot: HTMLElement): void {
    const box = plot.getBoundingClientRect();
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      this.zoomBy(event.deltaY > 0 ? 1.25 : 0.8, (event.clientX - box.left) / box.width);
      return;
    }
    const dx = event.shiftKey ? event.deltaY : event.deltaX;
    if (!dx || Math.abs(event.deltaX) < Math.abs(event.deltaY) && !event.shiftKey) return;
    event.preventDefault();
    const v = this.view();
    const span = v.end - v.start;
    this.setView(v.start + (dx / box.width) * span, span);
  }

  readonly updatedLabel = computed(() => {
    if (this.refreshing()) return 'Refreshing…';
    const at = this.lastUpdated();
    if (!at) return '';
    const secs = Math.max(0, Math.round((this.now() - at) / 1000));
    if (secs < 10) return 'Updated just now';
    if (secs < 60) return `Updated ${secs}s ago`;
    return `Updated ${Math.floor(secs / 60)}m ago`;
  });

  constructor() {
    effect(() => {
      if (this.eventId()) {
        untracked(() => {
          this.fetchOverview();
          this.loadCheckpoints();
        });
      }
    });
  }

  ngOnInit(): void {
    // Visibility-aware polling; skipped while a slow request is still running.
    this.pollSub = interval(POLL_MS).subscribe(() => {
      if (document.visibilityState === 'visible' && this.eventId()) this.fetchOverview(true);
    });
    this.clockSub = interval(5000).subscribe(() => this.now.set(Date.now()));
  }

  ngOnDestroy(): void {
    this.pollSub?.unsubscribe();
    this.clockSub?.unsubscribe();
  }

  fetchOverview(isPolling = false): void {
    const id = this.eventId();
    if (!id) return;

    if (this.refreshing()) return;

    if (!isPolling) {
      this.loading.set(true);
    }
    this.error.set('');
    this.refreshing.set(true);

    this.organizerEvents.loadLiveOverview(id).subscribe({
      // May fire twice: cached data from the last visit first, then the fresh copy.
      next: (data) => {
        this.overview.set(data);
        this.loading.set(false);
      },
      complete: () => {
        this.lastUpdated.set(Date.now());
        this.now.set(Date.now());
        this.refreshing.set(false);
      },
      error: (err: { error?: { message?: string } }) => {
        this.loading.set(false);
        this.refreshing.set(false);
        // Keep showing cached numbers if the refresh fails.
        if (!isPolling && !this.overview()) {
          this.error.set(err.error?.message || 'Could not load event overview metrics.');
        }
      },
    });
  }

  private loadCheckpoints(): void {
    const id = this.eventId();
    if (!id) return;

    this.stationsApi.listByEvent(id).subscribe({
      next: (list) => this.checkpoints.set(list),
      error: () => undefined,
    });
  }
}
