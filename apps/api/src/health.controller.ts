import { Controller, Get, Inject } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { sql } from 'drizzle-orm';
import type { Redis } from 'ioredis';
import { Public } from './authz/context.js';
import { REDIS } from './core/core.module.js';
import { DB, type Database } from './db/client.js';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  @Get()
  @Public()
  async check() {
    const [db, redis, workSchema] = await Promise.allSettled([
      this.db.execute(sql`select 1`),
      this.redis.ping(),
      this.db.execute(sql`
        select
          to_regclass('app.projects') is not null as projects,
          to_regclass('app.tasks') is not null as tasks,
          to_regclass('app.trips') is not null as trips
      `),
    ]);
    return {
      status: db.status === 'fulfilled' && redis.status === 'fulfilled' ? 'ok' : 'degraded',
      database: db.status === 'fulfilled' ? 'up' : 'down',
      redis: redis.status === 'fulfilled' ? 'up' : 'down',
      workSchema: workSchema.status === 'fulfilled' ? 'ready' : 'missing',
    };
  }
}
