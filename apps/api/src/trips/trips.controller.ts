import { Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  type TripCreateInput,
  tripCreateSchema,
  type TripUpdateInput,
  tripUpdateSchema,
} from '@esports/shared';
import { RequireOrg, TenantCtx, type TenantContext } from '../authz/context.js';
import { UuidPipe, ZodBody } from '../common/zod.js';
import { TripsService } from './trips.service.js';

@ApiTags('trips')
@Controller('trips')
export class TripsController {
  constructor(private readonly trips: TripsService) {}

  @Get()
  @RequireOrg()
  list(@TenantCtx() ctx: TenantContext) {
    return this.trips.list(ctx);
  }

  @Get(':id')
  @RequireOrg()
  get(@TenantCtx() ctx: TenantContext, @Param('id', UuidPipe) id: string) {
    return this.trips.get(ctx, id);
  }

  @Post()
  @RequireOrg()
  create(@TenantCtx() ctx: TenantContext, @ZodBody(tripCreateSchema) body: TripCreateInput) {
    return this.trips.create(ctx, body);
  }

  @Patch(':id')
  @RequireOrg()
  update(
    @TenantCtx() ctx: TenantContext,
    @Param('id', UuidPipe) id: string,
    @ZodBody(tripUpdateSchema) body: TripUpdateInput,
  ) {
    return this.trips.update(ctx, id, body);
  }

  @Delete(':id')
  @RequireOrg()
  delete(@TenantCtx() ctx: TenantContext, @Param('id', UuidPipe) id: string) {
    return this.trips.delete(ctx, id);
  }
}
