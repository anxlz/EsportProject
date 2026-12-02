import { Inject, Injectable } from '@nestjs/common';
import type { TripCreateInput, TripDto, TripUpdateInput } from '@esports/shared';
import { and, asc, eq } from 'drizzle-orm';
import type { TenantContext } from '../authz/context.js';
import { Errors } from '../common/errors.js';
import { DB, type Database } from '../db/client.js';
import { trips } from '../db/schema-work.js';
import { requireAny } from '../work/access.js';

const READ = ['trips.view', 'trips.create', 'trips.edit', 'trips.delete'] as const;

function dto(row: typeof trips.$inferSelect): TripDto {
  return {
    id: row.id,
    title: row.title,
    destination: row.destination,
    purpose: row.purpose,
    startDate: row.startDate,
    endDate: row.endDate,
    status: row.status as TripDto['status'],
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

@Injectable()
export class TripsService {
  constructor(@Inject(DB) private readonly db: Database) {}

  async list(ctx: TenantContext) {
    requireAny(ctx, [...READ]);
    const rows = await this.db
      .select()
      .from(trips)
      .where(eq(trips.organizationId, ctx.organizationId))
      .orderBy(asc(trips.startDate), asc(trips.title));
    return rows.map(dto);
  }

  async get(ctx: TenantContext, id: string) {
    requireAny(ctx, [...READ]);
    const [row] = await this.db
      .select()
      .from(trips)
      .where(and(eq(trips.organizationId, ctx.organizationId), eq(trips.id, id)));
    if (!row) throw Errors.notFound('Trip');
    return dto(row);
  }

  async create(ctx: TenantContext, input: TripCreateInput) {
    requireAny(ctx, ['trips.create']);
    const [row] = await this.db
      .insert(trips)
      .values({
        ...input,
        organizationId: ctx.organizationId,
        createdByUserId: ctx.user.id,
      })
      .returning();
    if (!row) throw Errors.notFound('Trip');
    return dto(row);
  }

  async update(ctx: TenantContext, id: string, input: TripUpdateInput) {
    requireAny(ctx, ['trips.edit']);
    const [current] = await this.db
      .select()
      .from(trips)
      .where(and(eq(trips.organizationId, ctx.organizationId), eq(trips.id, id)));
    if (!current) throw Errors.notFound('Trip');
    const startDate = input.startDate ?? current.startDate;
    const endDate = input.endDate ?? current.endDate;
    if (endDate < startDate)
      throw Errors.validation([{ path: 'endDate', message: 'end_before_start', code: 'custom' }]);
    const [row] = await this.db
      .update(trips)
      .set({ ...input, updatedAt: new Date() })
      .where(and(eq(trips.organizationId, ctx.organizationId), eq(trips.id, id)))
      .returning();
    if (!row) throw Errors.notFound('Trip');
    return dto(row);
  }

  async delete(ctx: TenantContext, id: string) {
    requireAny(ctx, ['trips.delete']);
    const [row] = await this.db
      .delete(trips)
      .where(and(eq(trips.organizationId, ctx.organizationId), eq(trips.id, id)))
      .returning({ id: trips.id });
    if (!row) throw Errors.notFound('Trip');
    return { deleted: true };
  }
}
