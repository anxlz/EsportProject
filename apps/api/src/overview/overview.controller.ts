import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { overviewQuerySchema } from '@esports/shared';
import type { z } from 'zod';
import { RequireOrg, TenantCtx, type TenantContext } from '../authz/context.js';
import { ZodQuery } from '../common/zod.js';
import { OverviewService } from './overview.service.js';

@ApiTags('overview')
@Controller('overview')
@RequireOrg()
export class OverviewController {
  constructor(private readonly overview: OverviewService) {}

  @Get()
  get(
    @TenantCtx() ctx: TenantContext,
    @ZodQuery(overviewQuerySchema) query: z.infer<typeof overviewQuerySchema>,
  ) {
    return this.overview.get(ctx, query.range);
  }
}
