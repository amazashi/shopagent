import { Module } from '@nestjs/common';
import { AuditModule } from '../../audit/audit.module';
import { AdminAuthModule } from '../admin.module';
import { AdminInvitationsController } from './admin-invitations.controller';
import { AdminInvitationsService } from './admin-invitations.service';

@Module({
  imports: [AuditModule, AdminAuthModule],
  controllers: [AdminInvitationsController],
  providers: [AdminInvitationsService],
})
export class AdminInvitationsModule {}
