export interface EventDayOption {
  day: number;
  label: string;
  shortLabel: string;
}

const MAX_EVENT_DAYS = 30;

/**
 * Builds the list of calendar days covered by [startsAt, endsAt].
 * Falls back to a single Day 1 option if either date is missing or invalid.
 */
export function computeEventDays(
  startsAt: string | Date | null | undefined,
  endsAt: string | Date | null | undefined,
): EventDayOption[] {
  if (!startsAt || !endsAt) {
    return [{ day: 1, label: 'Day 1', shortLabel: 'Day 1' }];
  }

  const start = new Date(startsAt);
  const end = new Date(endsAt);
  if (isNaN(start.getTime()) || isNaN(end.getTime())) {
    return [{ day: 1, label: 'Day 1', shortLabel: 'Day 1' }];
  }

  const startDay = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const endDay = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  if (endDay < startDay) {
    const dateLabel = startDay.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    return [{ day: 1, label: `Day 1 · ${dateLabel}`, shortLabel: 'Day 1' }];
  }

  const diffDays = Math.round((endDay.getTime() - startDay.getTime()) / (1000 * 60 * 60 * 24)) + 1;
  const count = Math.min(Math.max(1, diffDays), MAX_EVENT_DAYS);
  const days: EventDayOption[] = [];

  for (let i = 0; i < count; i++) {
    const d = new Date(startDay.getFullYear(), startDay.getMonth(), startDay.getDate() + i);
    const dateLabel = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    days.push({
      day: i + 1,
      label: `Day ${i + 1} · ${dateLabel}`,
      shortLabel: `Day ${i + 1}`,
    });
  }

  return days;
}

export function normalizeScheduleDay(day?: number | null): number {
  return typeof day === 'number' && Number.isFinite(day) && day >= 1 ? Math.floor(day) : 1;
}
