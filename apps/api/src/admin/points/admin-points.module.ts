import { Module } from '@nestjs/common';
import { AuditModule } from '../../audit/audit.module';
import { CreditsModule } from '../../credits/credits.module';
import { AdminAuthModule } from '../admin.module';
import { AdminPointsController } from './admin-points.controller';
import { AdminPointsService } from './admin-points.service';

@Module({
  imports: [AuditModule, CreditsModule, AdminAuthModule],
  controllers: [AdminPointsController],
  providers: [AdminPointsService],
})
export class AdminPointsModule {}
