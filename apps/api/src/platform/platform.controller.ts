/**
 * Platform-admin (super-admin) endpoints for cross-tenant organization and member management.
 * Every access or change is audited against the organization being managed.
 */
import { Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  auditLogQuerySchema,
  platformMemberUpdateSchema,
  suspendMemberSchema,
  updateOrganizationSchema,
  type PlatformOrganizationDto,
} from '@esports/shared';
import { eq, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { AccessService } from '../authz/access.service.js';
import { AuditService } from '../audit/audit.service.js';
import { type AuthContext, Ctx, PlatformAdminOnly } from '../authz/context.js';
import { Errors } from '../common/errors.js';
import { UuidPipe, ZodBody, ZodQuery } from '../common/zod.js';
import { DB, type Database } from '../db/client.js';
import { organizations } from '../db/schema.js';
import { MembersService } from '../members/members.service.js';

@ApiTags('platform')
@Controller('platform')
@PlatformAdminOnly()
export class PlatformController {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly audit: AuditService,
    private readonly members: MembersService,
    private readonly access: AccessService,
  ) {}

  @Get('organizations')
  async list(): Promise<PlatformOrganizationDto[]> {
    const rows = await this.db.execute<{
      id: string;
      name: string;
      slug: string;
      created_at: Date;
      archived_at: Date | null;
      member_count: number;
      active_member_count: number;
      owner_emails: string[] | null;
    }>(sql`
      select o.id, o.name, o.slug, o.created_at, o.archived_at,
        (select count(*)::int from app.organization_members m where m.organization_id = o.id) as member_count,
        (select count(*)::int from app.organization_members m where m.organization_id = o.id and m.status = 'active') as active_member_count,
        (select array_agg(u.email order by u.email) from app.user_role_assignments a
           join app.roles r on r.id = a.role_id and r.grants_all
           join app.users u on u.id = a.user_id
          where a.organization_id = o.id) as owner_emails
      from app.organizations o
      order by o.created_at asc
    `);
    return [...rows].map((r) => ({
      id: r.id,
      name: r.name,
      slug: r.slug,
      createdAt: new Date(r.created_at).toISOString(),
      archivedAt: r.archived_at?.toISOString() ?? null,
      memberCount: r.member_count,
      activeMemberCount: r.active_member_count,
      ownerEmails: r.owner_emails ?? [],
    }));
  }

  @Patch('organizations/:id')
  async updateOrganization(
    @Ctx() ctx: AuthContext,
    @Param('id', UuidPipe) id: string,
    @ZodBody(updateOrganizationSchema) body: z.infer<typeof updateOrganizationSchema>,
  ) {
    await this.db.transaction(async (tx) => {
      const [before] = await tx
        .select()
        .from(organizations)
        .where(eq(organizations.id, id))
        .for('update');
      if (!before) throw Errors.notFound('Organization');
      await tx
        .update(organizations)
        .set({ ...body, updatedAt: new Date() })
        .where(eq(organizations.id, id));
      await this.audit.log(
        {
          organizationId: id,
          actorUserId: ctx.user.id,
          actorType: 'platform_admin',
          action: 'platform.organization_updated',
          targetType: 'organization',
          targetId: id,
          metadata: {
            before: { name: before.name, defaultLocale: before.defaultLocale },
            after: body,
          },
          ip: ctx.ip,
          userAgent: ctx.userAgent,
        },
        tx,
      );
    });
    return { id, ...body };
  }

  @Post('organizations/:id/archive')
  @HttpCode(200)
  async archiveOrganization(@Ctx() ctx: AuthContext, @Param('id', UuidPipe) id: string) {
    let archivedAt: Date | null = null;
    let changed = false;
    await this.db.transaction(async (tx) => {
      const [org] = await tx
        .select({ archivedAt: organizations.archivedAt })
        .from(organizations)
        .where(eq(organizations.id, id))
        .for('update');
      if (!org) throw Errors.notFound('Organization');
      if (org.archivedAt) {
        archivedAt = org.archivedAt;
        return;
      }

      archivedAt = new Date();
      changed = true;
      await tx
        .update(organizations)
        .set({ archivedAt, updatedAt: archivedAt })
        .where(eq(organizations.id, id));
      await this.audit.log(
        {
          organizationId: id,
          actorUserId: ctx.user.id,
          actorType: 'platform_admin',
          action: 'platform.organization_archived',
          targetType: 'organization',
          targetId: id,
          ip: ctx.ip,
          userAgent: ctx.userAgent,
        },
        tx,
      );
    });
    if (changed) await this.access.invalidate(id);
    return { archivedAt: archivedAt!.toISOString() };
  }

  @Post('organizations/:id/restore')
  @HttpCode(200)
  async restoreOrganization(@Ctx() ctx: AuthContext, @Param('id', UuidPipe) id: string) {
    let changed = false;
    await this.db.transaction(async (tx) => {
      const [org] = await tx
        .select({ archivedAt: organizations.archivedAt })
        .from(organizations)
        .where(eq(organizations.id, id))
        .for('update');
      if (!org) throw Errors.notFound('Organization');
      if (!org.archivedAt) return;

      changed = true;
      await tx
        .update(organizations)
        .set({ archivedAt: null, updatedAt: new Date() })
        .where(eq(organizations.id, id));
      await this.audit.log(
        {
          organizationId: id,
          actorUserId: ctx.user.id,
          actorType: 'platform_admin',
          action: 'platform.organization_restored',
          targetType: 'organization',
          targetId: id,
          ip: ctx.ip,
          userAgent: ctx.userAgent,
        },
        tx,
      );
    });
    if (changed) await this.access.invalidate(id);
    return { archivedAt: null };
  }

  @Get('organizations/:id/members')
  async listMembers(@Ctx() ctx: AuthContext, @Param('id', UuidPipe) id: string) {
    const [org] = await this.db
      .select({ id: organizations.id })
      .from(organizations)
      .where(eq(organizations.id, id));
    if (!org) throw Errors.notFound('Organization');
    await this.audit.log({
      organizationId: id,
      actorUserId: ctx.user.id,
      actorType: 'platform_admin',
      action: 'platform.members_viewed',
      targetType: 'organization',
      targetId: id,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
    });
    return this.members.list(id);
  }

  @Patch('organizations/:id/members/:userId')
  updateMember(
    @Ctx() ctx: AuthContext,
    @Param('id', UuidPipe) id: string,
    @Param('userId', UuidPipe) userId: string,
    @ZodBody(platformMemberUpdateSchema) body: z.infer<typeof platformMemberUpdateSchema>,
  ) {
    return this.members.updateForPlatform(ctx, id, userId, body.displayName);
  }

  @Post('organizations/:id/members/:userId/suspend')
  @HttpCode(200)
  suspendMember(
    @Ctx() ctx: AuthContext,
    @Param('id', UuidPipe) id: string,
    @Param('userId', UuidPipe) userId: string,
    @ZodBody(suspendMemberSchema) body: z.infer<typeof suspendMemberSchema>,
  ) {
    return this.members.suspendForPlatform(ctx, id, userId, body.reason);
  }

  @Post('organizations/:id/members/:userId/reactivate')
  @HttpCode(200)
  reactivateMember(
    @Ctx() ctx: AuthContext,
    @Param('id', UuidPipe) id: string,
    @Param('userId', UuidPipe) userId: string,
  ) {
    return this.members.reactivateForPlatform(ctx, id, userId);
  }

  @Delete('organizations/:id/members/:userId')
  @HttpCode(204)
  async removeMember(
    @Ctx() ctx: AuthContext,
    @Param('id', UuidPipe) id: string,
    @Param('userId', UuidPipe) userId: string,
  ): Promise<void> {
    await this.members.removeForPlatform(ctx, id, userId);
  }

  @Get('organizations/:id/audit-logs')
  async auditLogs(
    @Ctx() ctx: AuthContext,
    @Param('id', UuidPipe) id: string,
    @ZodQuery(auditLogQuerySchema) q: z.infer<typeof auditLogQuerySchema>,
  ) {
    const [org] = await this.db
      .select({ id: organizations.id })
      .from(organizations)
      .where(eq(organizations.id, id));
    if (!org) throw Errors.notFound('Organization');
    await this.audit.log({
      organizationId: id,
      actorUserId: ctx.user.id,
      actorType: 'platform_admin',
      action: 'platform.audit_viewed',
      targetType: 'organization',
      targetId: id,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
    });
    return this.audit.list(id, q);
  }
}
