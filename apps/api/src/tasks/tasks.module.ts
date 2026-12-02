import { Module } from '@nestjs/common';
import { IntegrationsModule } from '../integrations/integrations.module.js';
import { TasksController } from './tasks.controller.js';
import { TasksService } from './tasks.service.js';

@Module({
  imports: [IntegrationsModule],
  controllers: [TasksController],
  providers: [TasksService],
})
export class TasksModule {}
