import { sql } from 'drizzle-orm';
import type { OverviewRange, OverviewTrendPoint } from '@esports/shared';

export type OverviewBucket = 'day' | 'week' | 'month';

export function overviewBucketUnitSql(bucket: OverviewBucket) {
  switch (bucket) {
    case 'day':
      return sql.raw("'day'");
    case 'week':
      return sql.raw("'week'");
    case 'month':
      return sql.raw("'month'");
  }
}

export interface OverviewWindow {
  bucket: OverviewBucket;
  from: Date;
  to: Date;
  dates: string[];
}

function utcBucketStart(date: Date, bucket: OverviewBucket): Date {
  if (bucket === 'month') return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
  const day = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  if (bucket === 'week') day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day;
}

function dateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function overviewWindow(range: OverviewRange, now: Date): OverviewWindow {
  const bucket: OverviewBucket = range === '90d' ? 'week' : range === '12m' ? 'month' : 'day';
  const current = utcBucketStart(now, bucket);
  const count = range === '7d' ? 7 : range === '30d' ? 30 : range === '90d' ? 13 : 12;
  const from = new Date(current);
  if (bucket === 'day') from.setUTCDate(from.getUTCDate() - count + 1);
  else if (bucket === 'week') from.setUTCDate(from.getUTCDate() - (count - 1) * 7);
  else from.setUTCMonth(from.getUTCMonth() - count + 1);

  const dates = Array.from({ length: count }, (_, index) => {
    const date = new Date(from);
    if (bucket === 'day') date.setUTCDate(date.getUTCDate() + index);
    else if (bucket === 'week') date.setUTCDate(date.getUTCDate() + index * 7);
    else date.setUTCMonth(date.getUTCMonth() + index);
    return dateKey(date);
  });

  return { bucket, from, to: new Date(now), dates };
}

export function fillOverviewTrend(
  window: OverviewWindow,
  rows: { date: string; value: number | string }[],
): OverviewTrendPoint[] {
  const counts = new Map(rows.map((row) => [row.date, Number(row.value)]));
  return window.dates.map((date) => ({ date, value: counts.get(date) ?? 0 }));
}
