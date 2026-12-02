import { Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  type TaskCreateInput,
  taskCreateSchema,
  type TaskListQuery,
  taskListQuerySchema,
  type TaskUpdateInput,
  taskUpdateSchema,
} from '@esports/shared';
import { RequireOrg, TenantCtx, type TenantContext } from '../authz/context.js';
import { UuidPipe, ZodBody, ZodQuery } from '../common/zod.js';
import { TasksService } from './tasks.service.js';

@ApiTags('tasks')
@Controller('tasks')
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @Get()
  @RequireOrg()
  list(@TenantCtx() ctx: TenantContext, @ZodQuery(taskListQuerySchema) query: TaskListQuery) {
    return this.tasks.list(ctx, query);
  }

  @Get(':id')
  @RequireOrg()
  get(@TenantCtx() ctx: TenantContext, @Param('id', UuidPipe) id: string) {
    return this.tasks.get(ctx, id);
  }

  @Post()
  @RequireOrg()
  create(@TenantCtx() ctx: TenantContext, @ZodBody(taskCreateSchema) body: TaskCreateInput) {
    return this.tasks.create(ctx, body);
  }

  @Patch(':id')
  @RequireOrg()
  update(
    @TenantCtx() ctx: TenantContext,
    @Param('id', UuidPipe) id: string,
    @ZodBody(taskUpdateSchema) body: TaskUpdateInput,
  ) {
    return this.tasks.update(ctx, id, body);
  }

  @Delete(':id')
  @RequireOrg()
  delete(@TenantCtx() ctx: TenantContext, @Param('id', UuidPipe) id: string) {
    return this.tasks.delete(ctx, id);
  }
}
