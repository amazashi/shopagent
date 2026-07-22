import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import type { UserPrincipal } from '../auth/auth.types';

@Injectable()
export class CreditsService {
  constructor(private readonly prisma: PrismaService) {}

  async getAccount(user: UserPrincipal) {
    const account = await this.prisma.pointAccount.findUnique({
      where: { userId: user.id },
    });
    if (!account) {
      return { available: 0, frozen: 0 };
    }
    return {
      available: Number(account.availablePoints),
      frozen: Number(account.frozenPoints),
    };
  }

  async listTransactions(user: UserPrincipal, page = 1, pageSize = 20) {
    const skip = (page - 1) * pageSize;
    const [items, total] = await Promise.all([
      this.prisma.pointTransaction.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: 'desc' },
        skip,
        take: pageSize,
      }),
      this.prisma.pointTransaction.count({ where: { userId: user.id } }),
    ]);

    return {
      items: items.map((tx) => ({
        id: `ptx_${tx.id.toString()}`,
        type: tx.type,
        amount: Number(tx.changeAvailable + tx.changeFrozen),
        balanceAfter: Number(tx.balanceAvailable),
        createdAt: tx.createdAt.toISOString(),
        referenceId: tx.relatedId?.toString(),
      })),
      total,
    };
  }
}
