import { HttpStatus, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../database/prisma.service';
import { BusinessException } from '../common/business.exception';
import { bigintToString, nextSnowflakeId } from '../common/id.util';
import { RefreshTokenService } from './refresh-token.service';
import type { ForgotPasswordDto, LoginDto, RefreshDto, RegisterDto, ResetPasswordDto } from './dto/auth.dto';
import type { UserJwtPayload, UserPrincipal } from './auth.types';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly refreshTokens: RefreshTokenService,
  ) {}

  private accessExpiresIn(): number {
    return Number(process.env.USER_JWT_EXPIRES_IN_SECONDS ?? '3600');
  }

  serializeUser(user: UserPrincipal) {
    return {
      id: user.publicId,
      email: user.email,
      roles: ['user'],
      displayName: user.nickname ?? undefined,
      avatarUrl: user.avatarUrl ?? undefined,
      publicId: user.publicId,
      shareProgramEnabled: user.shareProgramEnabled,
    };
  }

  private async issueTokens(user: UserPrincipal) {
    const payload: UserJwtPayload = {
      sub: bigintToString(user.id),
      email: user.email,
      typ: 'user',
    };

    const accessToken = await this.jwt.signAsync(payload, {
      expiresIn: this.accessExpiresIn(),
    });
    const refreshToken = await this.refreshTokens.issue(user.id);

    return {
      accessToken,
      refreshToken,
      expiresIn: this.accessExpiresIn(),
    };
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase() },
    });

    if (!user || user.status !== 'active') {
      throw new BusinessException('VALIDATION_ERROR', '邮箱或密码错误');
    }

    const ok = await bcrypt.compare(dto.password, user.passwordHash);
    if (!ok) {
      throw new BusinessException('VALIDATION_ERROR', '邮箱或密码错误');
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const principal = this.toPrincipal(user);
    return {
      user: this.serializeUser(principal),
      tokens: await this.issueTokens(principal),
    };
  }

  async register(dto: RegisterDto) {
    const email = dto.email.toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new BusinessException('VALIDATION_ERROR', '该邮箱已注册', HttpStatus.CONFLICT);
    }

    const invitation = await this.prisma.invitationCode.findUnique({
      where: { code: dto.invitationCode.trim() },
    });

    if (!this.isInvitationUsable(invitation)) {
      throw new BusinessException('INVITATION_REQUIRED', '邀请码无效');
    }

    const userId = nextSnowflakeId();
    const publicId = bigintToString(userId).slice(-9).padStart(9, '0');
    const passwordHash = await bcrypt.hash(dto.password, 10);
    const now = new Date();

    const principal = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          id: userId,
          publicId,
          email,
          passwordHash,
          nickname: email.split('@')[0],
          locale: 'en',
          status: 'active',
          inviterUserId: invitation!.distributorUserId ?? invitation!.createdByUserId,
          shareProgramEnabled: false,
          createdAt: now,
          updatedAt: now,
        },
      });

      await tx.pointAccount.create({
        data: {
          userId: created.id,
          availablePoints: 0,
          frozenPoints: 0,
          totalRechargePoints: 0,
          totalConsumedPoints: 0,
          version: 0,
          updatedAt: now,
        },
      });

      await tx.invitationRecord.create({
        data: {
          id: nextSnowflakeId(),
          invitationCodeId: invitation!.id,
          inviterUserId: invitation!.distributorUserId ?? invitation!.createdByUserId,
          invitedUserId: created.id,
          createdAt: now,
        },
      });

      await tx.invitationCode.update({
        where: { id: invitation!.id },
        data: { usedCount: invitation!.usedCount + 1 },
      });

      return created;
    });

    const userPrincipal = this.toPrincipal(principal);
    return {
      user: this.serializeUser(userPrincipal),
      tokens: await this.issueTokens(userPrincipal),
    };
  }

  async refresh(dto: RefreshDto) {
    const userId = await this.refreshTokens.validate(dto.refreshToken);
    if (!userId) {
      throw new BusinessException('AUTH_EXPIRED', 'Refresh token 无效', HttpStatus.UNAUTHORIZED);
    }

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.status !== 'active') {
      throw new BusinessException('AUTH_EXPIRED', '登录已过期', HttpStatus.UNAUTHORIZED);
    }

    const principal = this.toPrincipal(user);
    const newRefresh = await this.refreshTokens.rotate(principal.id, dto.refreshToken);
    if (!newRefresh) {
      throw new BusinessException('AUTH_EXPIRED', 'Refresh token 无效', HttpStatus.UNAUTHORIZED);
    }

    const payload: UserJwtPayload = {
      sub: bigintToString(principal.id),
      email: principal.email,
      typ: 'user',
    };

    return {
      accessToken: await this.jwt.signAsync(payload, { expiresIn: this.accessExpiresIn() }),
      refreshToken: newRefresh,
      expiresIn: this.accessExpiresIn(),
    };
  }

  async logout(user: UserPrincipal) {
    await this.refreshTokens.revoke(user.id);
    return null;
  }

  me(user: UserPrincipal) {
    return this.serializeUser(user);
  }

  forgotPassword(dto: ForgotPasswordDto) {
    void dto;
    return { sent: true };
  }

  resetPassword(dto: ResetPasswordDto) {
    if (!dto.token || dto.password.length < 6) {
      throw new BusinessException('VALIDATION_ERROR', '重置链接无效或密码为空');
    }
    return { reset: true };
  }

  private toPrincipal(user: {
    id: bigint;
    publicId: string;
    email: string;
    nickname: string | null;
    avatarUrl: string | null;
    shareProgramEnabled: boolean;
  }): UserPrincipal {
    return {
      id: user.id,
      publicId: user.publicId,
      email: user.email,
      nickname: user.nickname,
      avatarUrl: user.avatarUrl,
      shareProgramEnabled: user.shareProgramEnabled,
    };
  }

  private isInvitationUsable(
    invitation: {
      status: string;
      expiresAt: Date | null;
      maxUses: number;
      usedCount: number;
      codeType: string;
    } | null,
  ) {
    if (!invitation || invitation.status !== 'active') return false;
    if (invitation.expiresAt && invitation.expiresAt < new Date()) return false;
    if (invitation.usedCount >= invitation.maxUses) return false;
    return ['register', 'internal', 'distributor', 'campaign'].includes(invitation.codeType);
  }
}
