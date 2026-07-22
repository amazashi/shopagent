import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma } from '@shopagent/database';
import { PrismaService } from '../database/prisma.service';
import { BusinessException } from '../common/business.exception';
import { nextSnowflakeId } from '../common/id.util';
import type { UserPrincipal } from '../auth/auth.types';

export type AffiliateSummary = {
  enabled: boolean;
  commissionHkd: number;
  shareCode?: string;
  currency: 'HKD';
};

@Injectable()
export class AffiliateService {
  constructor(private readonly prisma: PrismaService) {}

  async getSummary(user: UserPrincipal): Promise<AffiliateSummary> {
    if (!user.shareProgramEnabled) {
      return { enabled: false, commissionHkd: 0, currency: 'HKD' };
    }

    const [profile, shareCode] = await Promise.all([
      this.prisma.distributorProfile.findUnique({ where: { userId: user.id } }),
      this.findShareCode(user.id),
    ]);

    return {
      enabled: true,
      commissionHkd: profile ? Number(profile.availableCommission) : 0,
      shareCode: shareCode ?? undefined,
      currency: 'HKD',
    };
  }

  async getShareCode(user: UserPrincipal) {
    this.requireShareEnabled(user);
    const code = await this.ensureShareCode(user);
    return { shareCode: code.code };
  }

  async requestWithdraw(user: UserPrincipal) {
    this.requireShareEnabled(user);

    const profile = await this.prisma.distributorProfile.findUnique({
      where: { userId: user.id },
    });
    const amount = profile ? Number(profile.availableCommission) : 0;
    if (!profile || amount <= 0) {
      throw new BusinessException('VALIDATION_ERROR', '暂无可提现佣金', HttpStatus.BAD_REQUEST);
    }

    const now = new Date();
    const requestId = nextSnowflakeId();
    const amountDecimal = new Prisma.Decimal(amount);

    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        INSERT INTO withdrawal_requests (
          id, user_id, amount, currency, payout_method, payout_account, status, created_at, updated_at
        ) VALUES (
          ${requestId}, ${user.id}, ${amountDecimal}, 'HKD', 'manual', CAST('{}' AS JSON), 'pending', ${now}, ${now}
        )`;

      await tx.distributorProfile.update({
        where: { userId: user.id },
        data: {
          availableCommission: new Prisma.Decimal(0),
          withdrawnCommission: profile.withdrawnCommission.add(amountDecimal),
          updatedAt: now,
        },
      });
    });

    return { requested: true };
  }

  private requireShareEnabled(user: UserPrincipal) {
    if (!user.shareProgramEnabled) {
      throw new BusinessException('AUTH_FORBIDDEN', '分享功能未开启', HttpStatus.FORBIDDEN);
    }
  }

  private async findShareCode(userId: bigint) {
    const row = await this.prisma.invitationCode.findFirst({
      where: {
        distributorUserId: userId,
        codeType: 'distributor',
        status: 'active',
      },
      orderBy: { createdAt: 'asc' },
    });
    return row?.code ?? null;
  }

  private async ensureShareCode(user: UserPrincipal) {
    const existing = await this.prisma.invitationCode.findFirst({
      where: {
        distributorUserId: user.id,
        codeType: 'distributor',
        status: 'active',
      },
    });
    if (existing) return existing;

    const now = new Date();
    return this.prisma.invitationCode.create({
      data: {
        id: nextSnowflakeId(),
        code: `SHOP-${user.publicId}`,
        codeType: 'distributor',
        createdByUserId: user.id,
        distributorUserId: user.id,
        maxUses: 9999,
        usedCount: 0,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      },
    });
  }
}
