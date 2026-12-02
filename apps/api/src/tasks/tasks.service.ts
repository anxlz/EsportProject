import { Inject, Injectable } from '@nestjs/common';
import type { TaskCreateInput, TaskDto, TaskListQuery, TaskUpdateInput } from '@esports/shared';
import { and, asc, eq, inArray } from 'drizzle-orm';
import type { TenantContext } from '../authz/context.js';
import { Errors } from '../common/errors.js';
import { type Env, ENV } from '../config/env.js';
import { DB, type Database, type DbOrTx } from '../db/client.js';
import { integrationConnections } from '../db/schema-meetings.js';
import { organizationMembers, users } from '../db/schema.js';
import { projects, tasks } from '../db/schema-work.js';
import { JobsService } from '../integrations/jobs.service.js';
import { requireAny } from '../work/access.js';

const READ = ['tasks.view', 'tasks.create', 'tasks.edit', 'tasks.delete'] as const;

function dto(row: {
  task: typeof tasks.$inferSelect;
  projectName: string | null;
  assigneeName: string | null;
}): TaskDto {
  return {
    id: row.task.id,
    projectId: row.task.projectId,
    projectName: row.projectName,
    title: row.task.title,
    description: row.task.description,
    status: row.task.status as TaskDto['status'],
    priority: row.task.priority as TaskDto['priority'],
    assigneeUserId: row.task.assigneeUserId,
    assigneeName: row.assigneeName,
    createdByUserId: row.task.createdByUserId,
    dueDate: row.task.dueDate,
    createdAt: row.task.createdAt.toISOString(),
    updatedAt: row.task.updatedAt.toISOString(),
  };
}

@Injectable()
export class TasksService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
    private readonly jobs: JobsService,
  ) {}

  private async queueAssignment(ctx: TenantContext, task: TaskDto, db: DbOrTx = this.db) {
    if (!task.assigneeUserId) return;
    const destinations = await db
      .select({
        id: integrationConnections.id,
        organizationId: integrationConnections.organizationId,
        provider: integrationConnections.provider,
      })
      .from(integrationConnections)
      .where(
        and(
          eq(integrationConnections.organizationId, ctx.organizationId),
          inArray(integrationConnections.provider, ['slack', 'discord']),
          eq(integrationConnections.status, 'active'),
          eq(integrationConnections.paused, false),
        ),
      );
    await Promise.all(
      destinations.map((connection) =>
        this.jobs.enqueue(
          {
            organizationId: connection.organizationId,
            connectionId: connection.id,
            kind: 'notify_assignment',
            payload: {
              taskTitle: task.title,
              projectName: task.projectName,
              assigneeName: task.assigneeName,
              dueDate: task.dueDate,
              taskUrl: `${this.env.WEB_APP_URL.replace(/\/$/, '')}/dashboard/tasks/${task.id}`,
            },
            dedupeKey: `assignment:${task.id}:${task.assigneeUserId}:${task.updatedAt}`,
          },
          db,
        ),
      ),
    );
  }

  async list(ctx: TenantContext, query: TaskListQuery) {
    requireAny(ctx, [...READ]);
    const where = [eq(tasks.organizationId, ctx.organizationId)];
    if (query.mine === 'true') where.push(eq(tasks.assigneeUserId, ctx.user.id));
    if (query.projectId) where.push(eq(tasks.projectId, query.projectId));
    if (query.status) where.push(eq(tasks.status, query.status));
    const rows = await this.db
      .select({ task: tasks, projectName: projects.name, assigneeName: users.displayName })
      .from(tasks)
      .leftJoin(
        projects,
        and(eq(projects.id, tasks.projectId), eq(projects.organizationId, ctx.organizationId)),
      )
      .leftJoin(users, eq(users.id, tasks.assigneeUserId))
      .where(and(...where))
      .orderBy(asc(tasks.dueDate), asc(tasks.title));
    return rows.map(dto);
  }

  private async taskById(db: DbOrTx, organizationId: string, id: string) {
    const [row] = await db
      .select({ task: tasks, projectName: projects.name, assigneeName: users.displayName })
      .from(tasks)
      .leftJoin(
        projects,
        and(eq(projects.id, tasks.projectId), eq(projects.organizationId, organizationId)),
      )
      .leftJoin(users, eq(users.id, tasks.assigneeUserId))
      .where(and(eq(tasks.id, id), eq(tasks.organizationId, organizationId)));
    if (!row) throw Errors.notFound('Task');
    return dto(row);
  }

  async get(ctx: TenantContext, id: string) {
    requireAny(ctx, [...READ]);
    return this.taskById(this.db, ctx.organizationId, id);
  }

  private async validateReferences(
    db: DbOrTx,
    organizationId: string,
    projectId: string | null | undefined,
    assigneeUserId: string | null | undefined,
  ) {
    if (projectId) {
      const [project] = await db
        .select({ id: projects.id })
        .from(projects)
        .where(and(eq(projects.id, projectId), eq(projects.organizationId, organizationId)));
      if (!project)
        throw Errors.validation([
          { path: 'projectId', message: 'unknown_project', code: 'custom' },
        ]);
    }
    if (assigneeUserId) {
      const [member] = await db
        .select({ userId: organizationMembers.userId })
        .from(organizationMembers)
        .where(
          and(
            eq(organizationMembers.organizationId, organizationId),
            eq(organizationMembers.userId, assigneeUserId),
            eq(organizationMembers.status, 'active'),
          ),
        );
      if (!member)
        throw Errors.validation([
          { path: 'assigneeUserId', message: 'invalid_assignee', code: 'custom' },
        ]);
    }
  }

  async create(ctx: TenantContext, input: TaskCreateInput) {
    requireAny(ctx, ['tasks.create']);
    return this.db.transaction(async (tx) => {
      await this.validateReferences(tx, ctx.organizationId, input.projectId, input.assigneeUserId);
      const [row] = await tx
        .insert(tasks)
        .values({
          ...input,
          assigneeUserId: input.assigneeUserId === undefined ? ctx.user.id : input.assigneeUserId,
          organizationId: ctx.organizationId,
          createdByUserId: ctx.user.id,
        })
        .returning({ id: tasks.id });
      if (!row) throw Errors.notFound('Task');
      const task = await this.taskById(tx, ctx.organizationId, row.id);
      if (input.assigneeUserId) await this.queueAssignment(ctx, task, tx);
      return task;
    });
  }

  async update(ctx: TenantContext, id: string, input: TaskUpdateInput) {
    requireAny(ctx, ['tasks.edit']);
    return this.db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(tasks)
        .where(and(eq(tasks.id, id), eq(tasks.organizationId, ctx.organizationId)));
      if (!current) throw Errors.notFound('Task');
      await this.validateReferences(
        tx,
        ctx.organizationId,
        input.projectId === undefined ? current.projectId : input.projectId,
        input.assigneeUserId === undefined ? current.assigneeUserId : input.assigneeUserId,
      );
      const [row] = await tx
        .update(tasks)
        .set({ ...input, updatedAt: new Date() })
        .where(and(eq(tasks.id, id), eq(tasks.organizationId, ctx.organizationId)))
        .returning({ id: tasks.id });
      if (!row) throw Errors.notFound('Task');
      const task = await this.taskById(tx, ctx.organizationId, row.id);
      const nextAssignee =
        input.assigneeUserId === undefined ? current.assigneeUserId : input.assigneeUserId;
      if (nextAssignee && nextAssignee !== current.assigneeUserId)
        await this.queueAssignment(ctx, task, tx);
      return task;
    });
  }

  async delete(ctx: TenantContext, id: string) {
    requireAny(ctx, ['tasks.delete']);
    const [row] = await this.db
      .delete(tasks)
      .where(and(eq(tasks.id, id), eq(tasks.organizationId, ctx.organizationId)))
      .returning({ id: tasks.id });
    if (!row) throw Errors.notFound('Task');
    return { deleted: true };
  }
}
