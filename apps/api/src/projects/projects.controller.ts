import { Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  type ProjectCreateInput,
  projectCreateSchema,
  type ProjectUpdateInput,
  projectUpdateSchema,
} from '@esports/shared';
import { RequireOrg, TenantCtx, type TenantContext } from '../authz/context.js';
import { UuidPipe, ZodBody } from '../common/zod.js';
import { ProjectsService } from './projects.service.js';

@ApiTags('projects')
@Controller('projects')
export class ProjectsController {
  constructor(private readonly projects: ProjectsService) {}

  @Get()
  @RequireOrg()
  list(@TenantCtx() ctx: TenantContext) {
    return this.projects.list(ctx);
  }

  @Get(':id')
  @RequireOrg()
  get(@TenantCtx() ctx: TenantContext, @Param('id', UuidPipe) id: string) {
    return this.projects.get(ctx, id);
  }

  @Post()
  @RequireOrg()
  create(@TenantCtx() ctx: TenantContext, @ZodBody(projectCreateSchema) body: ProjectCreateInput) {
    return this.projects.create(ctx, body);
  }

  @Patch(':id')
  @RequireOrg()
  update(
    @TenantCtx() ctx: TenantContext,
    @Param('id', UuidPipe) id: string,
    @ZodBody(projectUpdateSchema) body: ProjectUpdateInput,
  ) {
    return this.projects.update(ctx, id, body);
  }

  @Delete(':id')
  @RequireOrg()
  delete(@TenantCtx() ctx: TenantContext, @Param('id', UuidPipe) id: string) {
    return this.projects.delete(ctx, id);
  }
}
