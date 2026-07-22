import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../admin.module';
import { AdminOpsController } from './admin-ops.controller';
import { AdminOpsService } from './admin-ops.service';
import { WorkerRuntimeService } from './worker-runtime.service';

@Module({
  imports: [AdminAuthModule],
  controllers: [AdminOpsController],
  providers: [AdminOpsService, WorkerRuntimeService],
})
export class AdminOpsModule {}
