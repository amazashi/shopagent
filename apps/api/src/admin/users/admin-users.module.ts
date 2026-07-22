import { Module } from '@nestjs/common';
import { AuditModule } from '../../audit/audit.module';
import { AdminAuthModule } from '../admin.module';
import { AdminUsersController } from './admin-users.controller';
import { AdminUsersService } from './admin-users.service';

@Module({
  imports: [AuditModule, AdminAuthModule],
  controllers: [AdminUsersController],
  providers: [AdminUsersService],
})
export class AdminUsersModule {}
