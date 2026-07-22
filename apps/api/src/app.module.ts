import { Module } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { ApiExceptionFilter } from './common/api-exception.filter';
import { ApiResponseInterceptor } from './common/api-response.interceptor';
import { HealthModule } from './health/health.module';
import { DatabaseModule } from './database/database.module';
import { AdminAuthModule } from './admin/admin.module';
import { AdminModelsModule } from './admin/models/admin-models.module';
import { AdminUsersModule } from './admin/users/admin-users.module';
import { AdminPointsModule } from './admin/points/admin-points.module';
import { AdminTasksModule } from './admin/tasks/admin-tasks.module';
import { AdminInvitationsModule } from './admin/invitations/admin-invitations.module';
import { AdminOpsModule } from './admin/ops/admin-ops.module';
import { AuthModule } from './auth/auth.module';
import { AssetsModule } from './assets/assets.module';
import { ModelsModule } from './models/models.module';
import { OutboxModule } from './outbox/outbox.module';
import { TasksModule } from './tasks/tasks.module';
import { CreditsModule } from './credits/credits.module';
import { WorksModule } from './works/works.module';
import { AffiliateModule } from './affiliate/affiliate.module';
import { ContentModule } from './content/content.module';
import { AdminAnnouncementModule } from './admin/announcement/admin-announcement.module';
import { RateLimitModule } from './rate-limit/rate-limit.module';
import { AdminExploreModule } from './admin/explore/admin-explore.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvFile: true,
    }),
    DatabaseModule,
    RateLimitModule,
    HealthModule,
    AdminAuthModule,
    AdminModelsModule,
    AdminUsersModule,
    AdminPointsModule,
    AdminTasksModule,
    AdminInvitationsModule,
    AdminOpsModule,
    AdminAnnouncementModule,
    AdminExploreModule,
    AuthModule,
    AssetsModule,
    ModelsModule,
    OutboxModule,
    TasksModule,
    CreditsModule,
    WorksModule,
    AffiliateModule,
    ContentModule,
  ],
  providers: [
    { provide: APP_INTERCEPTOR, useClass: ApiResponseInterceptor },
    { provide: APP_FILTER, useClass: ApiExceptionFilter },
  ],
})
export class AppModule {}
