import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../admin.module';
import { AdminTasksController } from './admin-tasks.controller';
import { AdminTasksService } from './admin-tasks.service';

@Module({
  imports: [AdminAuthModule],
  controllers: [AdminTasksController],
  providers: [AdminTasksService],
})
export class AdminTasksModule {}
