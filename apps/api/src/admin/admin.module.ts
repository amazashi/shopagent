import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuditModule } from '../audit/audit.module';
import { AdminAuthController } from './auth/admin-auth.controller';
import { AdminAuthService } from './auth/admin-auth.service';
import { AdminJwtStrategy } from './auth/admin-jwt.strategy';
import { AdminJwtAuthGuard, AdminRoleGuard } from './auth/admin-auth.guard';

@Module({
  imports: [
    AuditModule,
    PassportModule.register({ defaultStrategy: 'admin-jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('ADMIN_JWT_SECRET', 'dev-admin-jwt-secret'),
        signOptions: {
          expiresIn: config.get('ADMIN_JWT_EXPIRES_IN', '8h') as `${number}h`,
        },
      }),
    }),
  ],
  controllers: [AdminAuthController],
  providers: [AdminAuthService, AdminJwtStrategy, AdminJwtAuthGuard, AdminRoleGuard],
  exports: [AdminAuthService, AdminJwtAuthGuard, AdminRoleGuard, JwtModule],
})
export class AdminAuthModule {}
