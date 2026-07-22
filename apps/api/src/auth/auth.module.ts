import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { RefreshTokenService } from './refresh-token.service';
import { UserJwtStrategy } from './user-jwt.strategy';
import { UserJwtAuthGuard } from './user-auth.guard';

@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'user-jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('USER_JWT_SECRET', 'dev-user-jwt-secret'),
        signOptions: {
          expiresIn: Number(config.get<string>('USER_JWT_EXPIRES_IN_SECONDS', '3600')),
        },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, RefreshTokenService, UserJwtStrategy, UserJwtAuthGuard],
  exports: [AuthService, UserJwtAuthGuard, JwtModule],
})
export class AuthModule {}
