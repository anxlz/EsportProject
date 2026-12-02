import { Inject, Injectable } from '@nestjs/common';
import type { ProjectCreateInput, ProjectDto, ProjectUpdateInput } from '@esports/shared';
import { and, asc, eq } from 'drizzle-orm';
import type { TenantContext } from '../authz/context.js';
import { Errors } from '../common/errors.js';
import { DB, type Database } from '../db/client.js';
import { projects, tasks } from '../db/schema-work.js';
import { requireAny } from '../work/access.js';

const READ = ['projects.view', 'projects.create', 'projects.edit', 'projects.delete'] as const;

function dto(row: typeof projects.$inferSelect): ProjectDto {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    status: row.status as ProjectDto['status'],
    startDate: row.startDate,
    dueDate: row.dueDate,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

@Injectable()
export class ProjectsService {
  constructor(@Inject(DB) private readonly db: Database) {}

  async list(ctx: TenantContext) {
    requireAny(ctx, [...READ]);
    const rows = await this.db
      .select()
      .from(projects)
      .where(eq(projects.organizationId, ctx.organizationId))
      .orderBy(asc(projects.name));
    return rows.map(dto);
  }

  async get(ctx: TenantContext, id: string) {
    requireAny(ctx, [...READ]);
    const [row] = await this.db
      .select()
      .from(projects)
      .where(and(eq(projects.organizationId, ctx.organizationId), eq(projects.id, id)));
    if (!row) throw Errors.notFound('Project');
    return dto(row);
  }

  async create(ctx: TenantContext, input: ProjectCreateInput) {
    requireAny(ctx, ['projects.create']);
    const [row] = await this.db
      .insert(projects)
      .values({
        ...input,
        organizationId: ctx.organizationId,
        createdByUserId: ctx.user.id,
      })
      .returning();
    if (!row) throw Errors.notFound('Project');
    return dto(row);
  }

  async update(ctx: TenantContext, id: string, input: ProjectUpdateInput) {
    requireAny(ctx, ['projects.edit']);
    const [current] = await this.db
      .select()
      .from(projects)
      .where(and(eq(projects.organizationId, ctx.organizationId), eq(projects.id, id)));
    if (!current) throw Errors.notFound('Project');
    const startDate = input.startDate === undefined ? current.startDate : input.startDate;
    const dueDate = input.dueDate === undefined ? current.dueDate : input.dueDate;
    if (startDate && dueDate && startDate > dueDate)
      throw Errors.validation([{ path: 'dueDate', message: 'due_before_start', code: 'custom' }]);
    const [row] = await this.db
      .update(projects)
      .set({ ...input, updatedAt: new Date() })
      .where(and(eq(projects.organizationId, ctx.organizationId), eq(projects.id, id)))
      .returning();
    if (!row) throw Errors.notFound('Project');
    return dto(row);
  }

  async delete(ctx: TenantContext, id: string) {
    requireAny(ctx, ['projects.delete']);
    await this.db.transaction(async (tx) => {
      const [row] = await tx
        .select({ id: projects.id })
        .from(projects)
        .where(and(eq(projects.organizationId, ctx.organizationId), eq(projects.id, id)));
      if (!row) throw Errors.notFound('Project');
      await tx
        .update(tasks)
        .set({ projectId: null, updatedAt: new Date() })
        .where(and(eq(tasks.organizationId, ctx.organizationId), eq(tasks.projectId, id)));
      await tx
        .delete(projects)
        .where(and(eq(projects.organizationId, ctx.organizationId), eq(projects.id, id)));
    });
    return { deleted: true };
  }
}
