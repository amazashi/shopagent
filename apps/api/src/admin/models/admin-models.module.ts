import { Module } from '@nestjs/common';
import { AuditModule } from '../../audit/audit.module';
import { AdminAuthModule } from '../admin.module';
import { AdminModelsController } from './admin-models.controller';
import { AdminModelsService } from './admin-models.service';

@Module({
  imports: [AuditModule, AdminAuthModule],
  controllers: [AdminModelsController],
  providers: [AdminModelsService],
})
export class AdminModelsModule {}
