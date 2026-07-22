import { Module } from '@nestjs/common';
import { AuditModule } from '../../audit/audit.module';
import { ContentModule } from '../../content/content.module';
import { AdminAuthModule } from '../admin.module';
import { AdminExploreController } from './admin-explore.controller';
import { AdminExploreService } from './admin-explore.service';
import { StorageModule } from '../../storage/storage.module';

@Module({
  imports: [AuditModule, AdminAuthModule, ContentModule, StorageModule],
  controllers: [AdminExploreController],
  providers: [AdminExploreService],
})
export class AdminExploreModule {}
