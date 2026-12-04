import { ScanFlowPoint } from '../../../core/organizer/organizer.models';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Chart viewBox; the SVG stretches to its box, so only lines/areas are drawn in it. */
export const CHART_W = 600;
export const CHART_H = 180;
export const MINI_H = 36;
const TOP = 10;

/** Narrowest zoom: an hour (the data comes in 5-minute buckets). */
export const MIN_SPAN = HOUR;

export interface TimeRange {
  start: number;
  end: number;
}

export interface FlowChartPoint {
  t: number;
  scans: number;
  x: number;
  y: number;
  leftPct: number;
  topPct: number;
}

export interface FlowChart {
  points: FlowChartPoint[];
  line: string;
  area: string;
  yMax: number;
  bucketMinutes: number;
  ticks: { leftPct: number; t: number; format: string }[];
  total: number;
  peak: FlowChartPoint | null;
  pointFormat: string;
}

/**
 * Everything the timeline can scroll through: the event schedule up to now, so
 * stray test scans weeks earlier don't stretch it. If no scans fall inside the
 * schedule (upcoming event, off-schedule testing), the last day of scan activity.
 */
export function flowExtent(
  flow: ScanFlowPoint[],
  startsAt: string | undefined,
  endsAt: string | undefined,
  now = Date.now(),
): TimeRange {
  const times = flow.map((p) => Date.parse(p.bucketStart));
  const schedStart = startsAt ? Date.parse(startsAt) : NaN;
  const schedEnd = Math.min(now, endsAt ? Date.parse(endsAt) : now);
  const hasSchedule = Number.isFinite(schedStart) && schedEnd > schedStart;

  let start: number;
  let end: number;
  if (hasSchedule && times.some((t) => t >= schedStart && t < schedEnd)) {
    [start, end] = [schedStart, schedEnd];
  } else if (times.length) {
    // Round up to the hour so the last bucket's point stays on screen.
    end = Math.ceil((Math.max(...times) + 5 * MINUTE) / HOUR) * HOUR;
    start = Math.max(Math.min(...times), end - DAY);
  } else {
    [start, end] = hasSchedule ? [schedStart, schedEnd] : [now - 3 * HOUR, now];
  }
  return { start, end: Math.max(end, start + MIN_SPAN) };
}

/** Bucket sizes the organizer can pick; the chart never switches on its own while zooming. */
export const BUCKET_OPTIONS: { minutes: number; label: string }[] = [
  { minutes: 5, label: '5m' },
  { minutes: 15, label: '15m' },
  { minutes: 30, label: '30m' },
  { minutes: 60, label: '1h' },
];

/** Hourly for a normal event day; 15 minutes when the whole extent is short. */
export function defaultBucket(extent: TimeRange): number {
  return extent.end - extent.start >= 6 * HOUR ? 60 : 15;
}

/** Zooming stops at four buckets wide (and never below an hour). */
export function minSpanFor(bucketMinutes: number): number {
  return Math.max(MIN_SPAN, 4 * bucketMinutes * MINUTE);
}

/** Coarse bucket for the navigator strip only (~120 points). */
function overviewBucket(spanMs: number): number {
  const steps = [5, 10, 15, 30, 60, 120, 180, 360, 720, 1440];
  return steps.find((m) => spanMs / (m * MINUTE) <= 120) ?? 1440;
}

/** Keep a view inside the extent, preserving its span where possible. */
export function clampView(
  start: number,
  span: number,
  extent: TimeRange,
  minSpan = MIN_SPAN,
): TimeRange {
  const full = extent.end - extent.start;
  const s = Math.min(Math.max(span, Math.min(minSpan, full)), full);
  const st = Math.min(Math.max(start, extent.start), extent.end - s);
  return { start: st, end: st + s };
}

/** Zoom slider 0..100 ↔ span, on a log scale so each notch feels the same. */
export function spanFromSlider(value: number, extent: TimeRange, minSpan = MIN_SPAN): number {
  const max = extent.end - extent.start;
  const min = Math.min(minSpan, max);
  return min * (max / min) ** (1 - value / 100);
}

export function sliderFromSpan(span: number, extent: TimeRange, minSpan = MIN_SPAN): number {
  const max = extent.end - extent.start;
  const min = Math.min(minSpan, max);
  if (max <= min) return 100;
  return Math.round((1 - Math.log(span / min) / Math.log(max / min)) * 100);
}

/** Bucket counts across a range, padded by one bucket each side so panning stays smooth. */
function bucketize(flow: ScanFlowPoint[], view: TimeRange, minutes: number) {
  const step = minutes * MINUTE;
  const from = Math.floor(view.start / step) * step - step;
  const to = Math.ceil(view.end / step) * step + step;
  const counts = new Map<number, number>();
  for (const p of flow) {
    const t = Date.parse(p.bucketStart);
    if (t < from || t >= to) continue;
    const b = Math.floor(t / step) * step;
    counts.set(b, (counts.get(b) ?? 0) + p.scans);
  }
  const out: { t: number; scans: number }[] = [];
  for (let t = from; t < to; t += step) out.push({ t, scans: counts.get(t) ?? 0 });
  return { buckets: out, step };
}

/** Straight segments between bucket points, plus the filled area under them. */
function linePath(points: { x: number; y: number }[], bottom: number) {
  const line = points.map((p, i) => `${i ? 'L' : 'M'} ${p.x} ${p.y}`).join(' ');
  const area = points.length
    ? `${line} L ${points[points.length - 1].x} ${bottom} L ${points[0].x} ${bottom} Z`
    : '';
  return { line, area };
}

/**
 * Busiest bucket across the whole extent. Used as the y-axis max so panning and
 * zooming never rescale the chart; only a new bucket size or station does.
 */
export function peakBucket(flow: ScanFlowPoint[], extent: TimeRange, minutes: number): number {
  const { buckets } = bucketize(flow, extent, minutes);
  return Math.max(0, ...buckets.map((b) => b.scans));
}

export function buildFlowChart(
  flow: ScanFlowPoint[],
  view: TimeRange,
  minutes: number,
  peak: number,
): FlowChart {
  const span = view.end - view.start;
  const { buckets, step } = bucketize(flow, view, minutes);

  const yMax = niceMax(peak);
  const bottom = CHART_H - 2;
  // Each point sits at its bucket's end (the 9 AM dot = scans 8–9 AM), so dots line up with axis labels.
  const points = buckets.map((b) => {
    const x = ((b.t + step - view.start) / span) * CHART_W;
    const y = bottom - (Math.min(b.scans, yMax) / yMax) * (bottom - TOP);
    return { ...b, x, y, leftPct: (x / CHART_W) * 100, topPct: (y / CHART_H) * 100 };
  });
  const { line, area } = linePath(points, bottom);

  // Any bucket overlapping the view counts toward its total.
  const inView = points.filter((p) => p.t < view.end && p.t + step > view.start);
  const total = inView.reduce((sum, p) => sum + p.scans, 0);
  const best = total ? inView.reduce((top, p) => (p.scans > top.scans ? p : top)) : null;

  return {
    points,
    line,
    area,
    yMax,
    bucketMinutes: minutes,
    ticks: timeTicks(view),
    total,
    peak: best,
    pointFormat: span > DAY ? 'MMM d, h:mm a' : 'h:mm a',
  };
}

/** Above this many, only label dots are drawn so a dense view stays readable. */
const MAX_DOTS = 60;

/**
 * Dots on visible points where the line changes (a rise, fall or turn), plus
 * zero points that sit under an axis label. Flat runs and quiet stretches stay bare.
 */
export function flowDots(chart: FlowChart): FlowChartPoint[] {
  if (!chart.total) return [];
  const step = chart.bucketMinutes * MINUTE;
  const labels = new Set(chart.ticks.map((t) => t.t));
  const pts = chart.points;
  const onScreen = (p: FlowChartPoint) => p.leftPct >= 0 && p.leftPct <= 100;
  const atLabel = (p: FlowChartPoint) => labels.has(p.t + step);
  const changes = pts.filter(
    (p, i) => onScreen(p) && p.scans > 0 && (p.scans !== pts[i - 1]?.scans || p.scans !== pts[i + 1]?.scans),
  );
  if (changes.length > MAX_DOTS) return pts.filter((p) => onScreen(p) && atLabel(p));
  const zeros = pts.filter((p) => onScreen(p) && p.scans === 0 && atLabel(p));
  return [...changes, ...zeros];
}

/** Mini overview of the whole extent for the navigator strip. */
export function buildMiniPath(flow: ScanFlowPoint[], extent: TimeRange): string {
  const span = extent.end - extent.start;
  const { buckets, step } = bucketize(flow, extent, overviewBucket(span));
  const max = Math.max(1, ...buckets.map((b) => b.scans));
  const bottom = MINI_H - 1;
  const points = buckets.map((b) => ({
    x: ((b.t + step - extent.start) / span) * CHART_W,
    y: bottom - (b.scans / max) * (bottom - 4),
  }));
  return linePath(points, bottom).area;
}

/** Axis ticks on round local times; midnight ticks show the date instead. */
export function timeTicks(view: TimeRange, maxTicks = 6): { leftPct: number; t: number; format: string }[] {
  const span = view.end - view.start;
  const steps = [15, 30, 60, 120, 180, 360, 720, 1440].map((m) => m * MINUTE);
  const step = steps.find((s) => span / s <= maxTicks) ?? DAY * Math.ceil(span / DAY / maxTicks);
  const midnight = new Date(view.start);
  midnight.setHours(0, 0, 0, 0);
  const ticks = [];
  // Walk from local midnight so ticks land on round local hours (DST shifts are tolerated).
  for (let t = midnight.getTime(); t <= view.end; t += step) {
    if (t < view.start) continue;
    const d = new Date(t);
    const isMidnight = d.getHours() === 0 && d.getMinutes() === 0;
    ticks.push({
      t,
      leftPct: ((t - view.start) / span) * 100,
      format: isMidnight ? 'MMM d' : step < HOUR ? 'h:mm a' : 'h a',
    });
  }
  return ticks;
}

/** Local calendar days the extent touches, for the day jump chips. */
export function eventDays(extent: TimeRange): TimeRange[] {
  const days: TimeRange[] = [];
  const d = new Date(extent.start);
  d.setHours(0, 0, 0, 0);
  while (d.getTime() < extent.end) {
    const dayStart = d.getTime();
    d.setDate(d.getDate() + 1);
    days.push({ start: Math.max(dayStart, extent.start), end: Math.min(d.getTime(), extent.end) });
  }
  return days;
}

/** Round an axis max up to 1, 2, 2.5 or 5 × 10^k (at least 4). */
export function niceMax(value: number): number {
  if (value <= 4) return 4;
  const mag = 10 ** Math.floor(Math.log10(value));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * mag >= value) return m * mag;
  return 10 * mag;
}
