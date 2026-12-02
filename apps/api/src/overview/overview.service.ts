import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { OverviewDto, OverviewRange } from '@esports/shared';
import { and, desc, eq, gt, gte, inArray, lte, sql } from 'drizzle-orm';
import type { Redis } from 'ioredis';
import type { TenantContext } from '../authz/context.js';
import { scopeCondition } from '../authz/scope-filter.js';
import { DB, type Database } from '../db/client.js';
import { REDIS } from '../core/core.module.js';
import { auditLogs, games, invitations, organizationMembers, teams, users } from '../db/schema.js';
import { projects, tasks, trips } from '../db/schema-work.js';
import { fillOverviewTrend, overviewBucketUnitSql, overviewWindow } from './range.js';

const CACHE_TTL_SECONDS = 60;

export function isMissingRelationError(error: unknown): boolean {
  const current = error as { code?: string; cause?: { code?: string } } | null;
  return current?.code === '42P01' || current?.cause?.code === '42P01';
}

function accessFingerprint(ctx: TenantContext): string {
  const grants = ctx.access
    .toJSON()
    .map(({ key, scope }) => ({
      key,
      scope:
        scope.all === true
          ? scope
          : {
              all: false,
              departmentIds: [...scope.departmentIds].sort(),
              teamIds: [...scope.teamIds].sort(),
            },
    }))
    .sort((a, b) => a.key.localeCompare(b.key));
  return createHash('sha256').update(JSON.stringify(grants)).digest('hex').slice(0, 16);
}

@Injectable()
export class OverviewService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async get(ctx: TenantContext, range: OverviewRange): Promise<OverviewDto> {
    const key = `overview:v1:${ctx.organizationId}:${ctx.user.id}:${accessFingerprint(ctx)}:${range}`;
    try {
      const cached = await this.redis.get(key);
      if (cached) return JSON.parse(cached) as OverviewDto;
    } catch {
      // The database remains the source of truth when Redis is unavailable.
    }

    const now = new Date();
    const window = overviewWindow(range, now);
    const teamsVisible = ctx.access.has('teams.view');
    const membersVisible = ctx.access.has('members.view');
    const auditVisible = ctx.access.has('audit.view');

    const [teamData, memberCount, activity, work] = await Promise.all([
      teamsVisible ? this.teamOverview(ctx, window) : Promise.resolve(null),
      membersVisible ? this.memberCount(ctx.organizationId) : Promise.resolve(null),
      auditVisible ? this.recentActivity(ctx.organizationId) : Promise.resolve(null),
      this.workOverview(ctx.organizationId, now),
    ]);

    const result: OverviewDto = {
      range,
      generatedAt: now.toISOString(),
      kpis: {
        teams: teamData?.counts ?? null,
        members: memberCount?.members ?? null,
        pendingInvitations: memberCount?.pendingInvitations ?? null,
        work,
      },
      trend: teamData ? { teamsCreated: teamData.trend } : null,
      breakdown: teamData ? { teamsByGame: teamData.breakdown } : null,
      activity,
    };

    try {
      await this.redis.set(key, JSON.stringify(result), 'EX', CACHE_TTL_SECONDS);
    } catch {
      // Cache writes are best effort; never fail a dashboard request because Redis is down.
    }
    return result;
  }

  private async teamOverview(ctx: TenantContext, window: ReturnType<typeof overviewWindow>) {
    const visibleTeams = and(
      eq(teams.organizationId, ctx.organizationId),
      scopeCondition(ctx.access.scope('teams.view'), {
        teamId: teams.id,
        departmentId: teams.departmentId,
      }),
    );
    const bucket = window.bucket;
    const bucketUnit = overviewBucketUnitSql(bucket);
    const bucketDate = sql<string>`to_char(date_trunc(${bucketUnit}, ${teams.createdAt} at time zone 'UTC'), 'YYYY-MM-DD')`;

    const [counts, trendRows, breakdownRows] = await Promise.all([
      this.db
        .select({
          total: sql<number>`count(*)::int`,
          active: sql<number>`count(*) filter (where ${teams.status} = 'active')::int`,
        })
        .from(teams)
        .where(visibleTeams),
      this.db
        .select({ date: bucketDate, value: sql<number>`count(*)::int` })
        .from(teams)
        .where(
          and(visibleTeams, gte(teams.createdAt, window.from), lte(teams.createdAt, window.to)),
        )
        .groupBy(bucketDate)
        .orderBy(bucketDate),
      this.db
        .select({
          name: games.name,
          count: sql<number>`count(*)::int`,
        })
        .from(teams)
        .leftJoin(
          games,
          and(eq(games.id, teams.gameId), eq(games.organizationId, teams.organizationId)),
        )
        .where(visibleTeams)
        .groupBy(games.name)
        .orderBy(desc(sql`count(*)`), games.name),
    ]);

    return {
      counts: { total: counts[0]?.total ?? 0, active: counts[0]?.active ?? 0 },
      trend: fillOverviewTrend(window, trendRows),
      breakdown: breakdownRows.map((row) => ({ name: row.name, count: row.count })),
    };
  }

  private async memberCount(organizationId: string) {
    const [active] = await this.db
      .select({ members: sql<number>`count(*)::int` })
      .from(organizationMembers)
      .where(
        and(
          eq(organizationMembers.organizationId, organizationId),
          eq(organizationMembers.status, 'active'),
        ),
      );
    const [pending] = await this.db
      .select({ pendingInvitations: sql<number>`count(*)::int` })
      .from(invitations)
      .where(
        and(
          eq(invitations.organizationId, organizationId),
          sql`${invitations.acceptedAt} is null`,
          sql`${invitations.revokedAt} is null`,
          gt(invitations.expiresAt, new Date()),
        ),
      );
    return {
      members: active?.members ?? 0,
      pendingInvitations: pending?.pendingInvitations ?? 0,
    };
  }

  private async workOverview(organizationId: string, now: Date) {
    const today = now.toISOString().slice(0, 10);
    const fallback = {
      activeProjects: 0,
      openTasks: 0,
      upcomingTrips: 0,
    };
    let activeProjects: Array<{ count: number }> = [];
    let openTasks: Array<{ count: number }> = [];
    let upcomingTrips: Array<{ count: number }> = [];
    try {
      [activeProjects, openTasks, upcomingTrips] = await Promise.all([
        this.db
          .select({ count: sql<number>`count(*)::int` })
          .from(projects)
          .where(and(eq(projects.organizationId, organizationId), eq(projects.status, 'active'))),
        this.db
          .select({ count: sql<number>`count(*)::int` })
          .from(tasks)
          .where(
            and(
              eq(tasks.organizationId, organizationId),
              inArray(tasks.status, ['todo', 'in_progress']),
            ),
          ),
        this.db
          .select({ count: sql<number>`count(*)::int` })
          .from(trips)
          .where(
            and(
              eq(trips.organizationId, organizationId),
              gte(trips.startDate, today),
              inArray(trips.status, ['planned', 'booked']),
            ),
          ),
      ]);
    } catch (error) {
      // Deployments can serve new API code briefly before migrations finish. Degrade this
      // optional widget to zero instead of turning the entire Overview endpoint into a 500.
      if (isMissingRelationError(error)) return fallback;
      throw error;
    }
    return {
      activeProjects: activeProjects[0]?.count ?? 0,
      openTasks: openTasks[0]?.count ?? 0,
      upcomingTrips: upcomingTrips[0]?.count ?? 0,
    };
  }

  private async recentActivity(organizationId: string): Promise<OverviewDto['activity']> {
    const rows = await this.db
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        actorDisplayName: users.displayName,
        targetType: auditLogs.targetType,
        createdAt: auditLogs.createdAt,
      })
      .from(auditLogs)
      .leftJoin(users, eq(users.id, auditLogs.actorUserId))
      .where(eq(auditLogs.organizationId, organizationId))
      .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
      .limit(8);
    return rows.map((row) => ({
      id: String(row.id),
      action: row.action,
      actorDisplayName: row.actorDisplayName,
      targetType: row.targetType,
      createdAt: row.createdAt.toISOString(),
    }));
  }
}
