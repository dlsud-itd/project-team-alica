import {
  buildFlowChart,
  clampView,
  defaultBucket,
  minSpanFor,
  peakBucket,
  eventDays,
  flowDots,
  flowExtent,
  niceMax,
  sliderFromSpan,
  spanFromSlider,
  timeTicks,
} from './scan-flow-chart';

const at = (iso: string) => Date.parse(iso);
const HOUR = 3_600_000;
const flow = [
  { stationId: 'a', bucketStart: '2026-09-24T08:00:00.000Z', scans: 2 },
  { stationId: 'b', bucketStart: '2026-09-24T08:10:00.000Z', scans: 1 },
  { stationId: 'a', bucketStart: '2026-09-24T08:40:00.000Z', scans: 3 },
];

describe('scan flow timeline', () => {
  it('spans the event schedule up to now, ignoring stray scans outside it', () => {
    const stray = [{ stationId: 'a', bucketStart: '2026-09-10T08:00:00.000Z', scans: 1 }, ...flow];
    expect(flowExtent(stray, '2026-09-24T07:00:00Z', '2026-09-24T15:00:00Z', at('2026-09-24T12:00:00Z'))).toEqual({
      start: at('2026-09-24T07:00:00Z'),
      end: at('2026-09-24T12:00:00Z'),
    });
  });

  it('falls back to recent scan activity when none fall in the schedule, keeping at least an hour', () => {
    const ext = flowExtent(flow, '2026-09-25T00:00:00Z', '2026-09-25T01:00:00Z', at('2026-09-20T00:00:00Z'));
    expect(ext).toEqual({ start: at('2026-09-24T08:00:00Z'), end: at('2026-09-24T09:00:00Z') });
  });

  it('defaults to hourly buckets for an event day and limits zoom to four buckets', () => {
    expect(defaultBucket({ start: 0, end: 8 * HOUR })).toBe(60);
    expect(defaultBucket({ start: 0, end: 3 * HOUR })).toBe(15);
    expect(minSpanFor(60)).toBe(4 * HOUR);
    expect(minSpanFor(5)).toBe(HOUR);
  });

  it('keeps the y-axis at the whole-event peak no matter where you pan', () => {
    const ext = { start: at('2026-09-24T07:00:00Z'), end: at('2026-09-24T12:00:00Z') };
    const peak = peakBucket(flow, ext, 60);
    expect(peak).toBe(6);

    const quiet = buildFlowChart(flow, { start: at('2026-09-24T10:00:00Z'), end: at('2026-09-24T12:00:00Z') }, 60, peak);
    expect(quiet.total).toBe(0);
    expect(quiet.yMax).toBe(10);
    expect(quiet.line).not.toContain('C'); // straight segments
  });

  it('plots each bucket at its end so points line up with hour labels', () => {
    const view = { start: at('2026-09-24T08:00:00Z'), end: at('2026-09-24T12:00:00Z') };
    const chart = buildFlowChart(flow, view, 60, 6);
    const eightToNine = chart.points.find((p) => p.t === at('2026-09-24T08:00:00Z'))!;
    expect(eightToNine.scans).toBe(6);
    expect(eightToNine.leftPct).toBe(25); // 9:00 in a 4-hour view
  });

  it('counts only scans whose bucket sits in the view', () => {
    const chart = buildFlowChart(flow, { start: at('2026-09-24T08:00:00Z'), end: at('2026-09-24T09:00:00Z') }, 5, 3);
    expect(chart.total).toBe(6);
    expect(chart.peak?.scans).toBe(3);

    const later = buildFlowChart(flow, { start: at('2026-09-24T08:30:00Z'), end: at('2026-09-24T09:30:00Z') }, 5, 3);
    expect(later.total).toBe(3);
  });

  it('clamps a pan or zoom to the extent', () => {
    const ext = { start: 0, end: 10 * HOUR };
    expect(clampView(-5 * HOUR, 2 * HOUR, ext)).toEqual({ start: 0, end: 2 * HOUR });
    expect(clampView(9 * HOUR, 2 * HOUR, ext)).toEqual({ start: 8 * HOUR, end: 10 * HOUR });
    expect(clampView(0, 60_000, ext)).toEqual({ start: 0, end: HOUR }); // min zoom: one hour
    expect(clampView(0, HOUR, ext, minSpanFor(60))).toEqual({ start: 0, end: 4 * HOUR });
  });

  it('maps the zoom slider to spans on a log scale', () => {
    const ext = { start: 0, end: 16 * HOUR };
    expect(spanFromSlider(0, ext)).toBe(16 * HOUR);
    expect(spanFromSlider(100, ext)).toBe(HOUR);
    expect(spanFromSlider(50, ext)).toBeCloseTo(4 * HOUR);
    expect(sliderFromSpan(4 * HOUR, ext)).toBe(50);
  });

  it('puts axis ticks on round local hours and lists each event day', () => {
    const start = new Date(2026, 8, 24, 7, 40).getTime();
    const ticks = timeTicks({ start, end: start + 5 * HOUR });
    expect(new Date(ticks[0].t).getHours()).toBe(8);
    expect(new Date(ticks[0].t).getMinutes()).toBe(0);

    const days = eventDays({ start, end: new Date(2026, 8, 26, 10).getTime() });
    expect(days).toHaveLength(3);
    expect(days[0].start).toBe(start);
  });

  it('dots every change in the line, but zero stretches only under labels', () => {
    const steady = [
      { stationId: 'a', bucketStart: '2026-09-24T08:00:00.000Z', scans: 4 },
      { stationId: 'a', bucketStart: '2026-09-24T08:15:00.000Z', scans: 4 },
      { stationId: 'a', bucketStart: '2026-09-24T08:30:00.000Z', scans: 4 },
      { stationId: 'a', bucketStart: '2026-09-24T09:00:00.000Z', scans: 1 },
    ];
    const view = { start: at('2026-09-24T07:00:00Z'), end: at('2026-09-24T11:00:00Z') };
    const dots = flowDots(buildFlowChart(steady, view, 15, 4)).map((p) => new Date(p.t).toISOString().slice(11, 16));
    // 08:15 is mid-run (4,4,4) so it is skipped; zero buckets get a dot only where they end on a label.
    expect(dots).toEqual(expect.arrayContaining(['08:00', '08:30', '09:00']));
    expect(dots).not.toContain('08:15');
    expect(dots).not.toContain('10:00');
  });

  it('rounds the y axis to readable maxima', () => {
    expect([niceMax(0), niceMax(7), niceMax(23), niceMax(240)]).toEqual([4, 10, 25, 250]);
  });
});
