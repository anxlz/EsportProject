import { describe, expect, test } from 'bun:test';
import { PgDialect } from 'drizzle-orm/pg-core';
import { overviewQuerySchema } from '../../../packages/shared/src/overview/schemas.js';
import {
  fillOverviewTrend,
  overviewBucketUnitSql,
  overviewWindow,
} from '../src/overview/range.js';
import { isMissingRelationError } from '../src/overview/overview.service.js';

describe('overview range validation', () => {
  test('accepts supported ranges and defaults to 30 days', () => {
    expect(overviewQuerySchema.parse({})).toEqual({ range: '30d' });
    expect(overviewQuerySchema.parse({ range: '7d' })).toEqual({ range: '7d' });
    expect(overviewQuerySchema.parse({ range: '90d' })).toEqual({ range: '90d' });
    expect(overviewQuerySchema.parse({ range: '12m' })).toEqual({ range: '12m' });
  });

  describe('overview migration fallback', () => {
    test('recognizes PostgreSQL undefined-table errors directly and through Drizzle cause', () => {
      expect(isMissingRelationError({ code: '42P01' })).toBe(true);
      expect(isMissingRelationError({ cause: { code: '42P01' } })).toBe(true);
      expect(isMissingRelationError({ code: '23505' })).toBe(false);
    });
  });

  test('rejects unknown ranges', () => {
    expect(overviewQuerySchema.safeParse({ range: 'all' }).success).toBe(false);
  });
});

describe('overview trend buckets', () => {
  const now = new Date('2026-12-02T01:00:00.000Z');

  test('SQL bucket units are fixed literals, not ambiguous bind parameters', () => {
    const dialect = new PgDialect();
    for (const [bucket, literal] of [
      ['day', "'day'"],
      ['week', "'week'"],
      ['month', "'month'"],
    ] as const) {
      expect(dialect.sqlToQuery(overviewBucketUnitSql(bucket))).toEqual({
        sql: literal,
        params: [],
      });
    }
  });

  test('7d uses seven UTC day buckets including today', () => {
    const window = overviewWindow('7d', now);
    expect(window.bucket).toBe('day');
    expect(window.dates).toEqual([
      '2026-11-26',
      '2026-11-27',
      '2026-11-28',
      '2026-11-29',
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
    ]);
  });

  test('30d keeps a daily bucket for each of the last 30 UTC dates', () => {
    const window = overviewWindow('30d', now);
    expect(window.bucket).toBe('day');
    expect(window.dates).toHaveLength(30);
    expect(window.dates[0]).toBe('2026-11-03');
    expect(window.dates.at(-1)).toBe('2026-12-02');
  });

  test('90d uses Monday-aligned weekly buckets and fills gaps with zero', () => {
    const window = overviewWindow('90d', now);
    expect(window.bucket).toBe('week');
    expect(window.dates).toHaveLength(13);
    expect(window.dates[0]).toBe('2026-09-07');
    expect(window.dates.at(-1)).toBe('2026-11-30');
    expect(
      fillOverviewTrend(window, [
        { date: '2026-09-07', value: '2' },
        { date: '2026-11-30', value: 1 },
      ]).map((point) => point.value),
    ).toEqual([2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
  });

  test('12m uses twelve month-start buckets, including December', () => {
    const window = overviewWindow('12m', now);
    expect(window.bucket).toBe('month');
    expect(window.dates).toHaveLength(12);
    expect(window.dates[0]).toBe('2026-01-01');
    expect(window.dates.at(-1)).toBe('2026-12-01');
  });
});
