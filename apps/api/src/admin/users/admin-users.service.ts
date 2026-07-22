import { Injectable } from '@nestjs/common';
import { Prisma } from '@shopagent/database';
import { PrismaService } from '../../database/prisma.service';
import { BusinessException } from '../../common/business.exception';
import { AuditService } from '../../audit/audit.service';
import type { AdminPrincipal } from '../auth/admin-auth.types';
import type { AdminUpdateUserDto, AdminUsersQueryDto } from './dto/admin-users.dto';

@Injectable()
export class AdminUsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(query: AdminUsersQueryDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const where: Prisma.UserWhereInput = {};
    if (query.status) where.status = query.status;
    if (query.q?.trim()) {
      const q = query.q.trim();
      where.OR = [
        { email: { contains: q } },
        { nickname: { contains: q } },
        { publicId: { contains: q } },
      ];
      if (/^\d+$/.test(q)) {
        where.OR.push({ id: BigInt(q) });
      }
    }

    const [total, users] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    const accounts = await this.prisma.pointAccount.findMany({
      where: { userId: { in: users.map((u) => u.id) } },
    });
    const accountMap = new Map(accounts.map((a) => [a.userId.toString(), a]));

    return {
      items: users.map((user) => this.serialize(user, accountMap.get(user.id.toString()))),
      total,
      page,
      pageSize,
    };
  }

  async getOne(userId: string) {
    const user = await this.findUser(userId);
    const account = await this.prisma.pointAccount.findUnique({ where: { userId: user.id } });
    const recentTx = await this.prisma.pointTransaction.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    return {
      ...this.serialize(user, account),
      recentTransactions: recentTx.map((tx) => ({
        id: tx.id.toString(),
        transactionNo: tx.transactionNo,
        type: tx.type,
        changeAvailable: Number(tx.changeAvailable),
        changeFrozen: Number(tx.changeFrozen),
        balanceAvailable: Number(tx.balanceAvailable),
        balanceFrozen: Number(tx.balanceFrozen),
        remark: tx.remark,
        createdAt: tx.createdAt.toISOString(),
      })),
    };
  }

  async update(admin: AdminPrincipal, userId: string, dto: AdminUpdateUserDto, ip?: string) {
    const user = await this.findUser(userId);
    const data: Prisma.UserUpdateInput = { updatedAt: new Date() };
    if (dto.status !== undefined) data.status = dto.status;
    if (dto.shareProgramEnabled !== undefined) data.shareProgramEnabled = dto.shareProgramEnabled;
    if (dto.nickname !== undefined) data.nickname = dto.nickname;

    const updated = await this.prisma.user.update({ where: { id: user.id }, data });
    await this.audit.write({
      adminUserId: admin.id,
      module: 'users',
      action: 'update',
      targetType: 'user',
      targetId: user.id,
      beforeData: {
        status: user.status,
        shareProgramEnabled: user.shareProgramEnabled,
        nickname: user.nickname,
      },
      afterData: {
        status: updated.status,
        shareProgramEnabled: updated.shareProgramEnabled,
        nickname: updated.nickname,
      },
      ip,
    });
    const account = await this.prisma.pointAccount.findUnique({ where: { userId: user.id } });
    return this.serialize(updated, account);
  }

  private async findUser(userId: string) {
    let user = null;
    if (/^\d+$/.test(userId)) {
      user = await this.prisma.user.findUnique({ where: { id: BigInt(userId) } });
    }
    if (!user) {
      user = await this.prisma.user.findUnique({ where: { publicId: userId } });
    }
    if (!user) {
      user = await this.prisma.user.findUnique({ where: { email: userId.toLowerCase() } });
    }
    if (!user) throw new BusinessException('USER_NOT_FOUND', '用户不存在', 404);
    return user;
  }

  private serialize(
    user: {
      id: bigint;
      publicId: string;
      email: string;
      nickname: string | null;
      status: string;
      shareProgramEnabled: boolean;
      lastLoginAt: Date | null;
      createdAt: Date;
      updatedAt: Date;
    },
    account?: {
      availablePoints: bigint;
      frozenPoints: bigint;
      totalRechargePoints: bigint;
      totalConsumedPoints: bigint;
    } | null,
  ) {
    return {
      id: user.id.toString(),
      publicId: user.publicId,
      email: user.email,
      nickname: user.nickname,
      status: user.status,
      shareProgramEnabled: user.shareProgramEnabled,
      availablePoints: Number(account?.availablePoints ?? 0n),
      frozenPoints: Number(account?.frozenPoints ?? 0n),
      totalRechargePoints: Number(account?.totalRechargePoints ?? 0n),
      totalConsumedPoints: Number(account?.totalConsumedPoints ?? 0n),
      lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString(),
    };
  }
}
