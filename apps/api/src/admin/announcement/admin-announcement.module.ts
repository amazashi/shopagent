import { Module } from '@nestjs/common';
import { AuditModule } from '../../audit/audit.module';
import { ContentModule } from '../../content/content.module';
import { AdminAuthModule } from '../admin.module';
import { AdminAnnouncementController } from './admin-announcement.controller';
import { AdminAnnouncementService } from './admin-announcement.service';

@Module({
  imports: [AuditModule, AdminAuthModule, ContentModule],
  controllers: [AdminAnnouncementController],
  providers: [AdminAnnouncementService],
})
export class AdminAnnouncementModule {}
