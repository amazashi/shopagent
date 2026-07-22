import { Injectable } from '@nestjs/common';
import { Prisma } from '@shopagent/database';
import { PrismaService } from '../database/prisma.service';
import { BusinessException } from '../common/business.exception';
import { nextSnowflakeId } from '../common/id.util';

@Injectable()
export class CreditsLedgerService {
  constructor(private readonly prisma: PrismaService) {}

  async freezeForTask(
    tx: Prisma.TransactionClient,
    input: {
      userId: bigint;
      taskId: bigint;
      quoteId: bigint;
      points: bigint;
      idempotencyKey: string;
    },
  ) {
    const existing = await tx.creditReservation.findUnique({
      where: { userId_idempotencyKey: { userId: input.userId, idempotencyKey: input.idempotencyKey } },
    });
    if (existing) {
      return existing;
    }

    const account = await tx.pointAccount.findUnique({ where: { userId: input.userId } });
    if (!account || account.availablePoints < input.points) {
      throw new BusinessException('INSUFFICIENT_CREDITS', '当前积分不足，请先充值', 409);
    }

    const now = new Date();
    await tx.pointAccount.update({
      where: { userId: input.userId },
      data: {
        availablePoints: account.availablePoints - input.points,
        frozenPoints: account.frozenPoints + input.points,
        version: account.version + 1,
        updatedAt: now,
      },
    });

    await tx.pointTransaction.create({
      data: {
        id: nextSnowflakeId(),
        userId: input.userId,
        transactionNo: `ptx_${nextSnowflakeId()}`,
        idempotencyKey: `freeze:task:${input.taskId.toString()}`,
        type: 'freeze',
        changeAvailable: -input.points,
        changeFrozen: input.points,
        balanceAvailable: account.availablePoints - input.points,
        balanceFrozen: account.frozenPoints + input.points,
        relatedType: 'task',
        relatedId: input.taskId,
        remark: 'Task created — points frozen',
        createdAt: now,
      },
    });

    return tx.creditReservation.create({
      data: {
        id: nextSnowflakeId(),
        userId: input.userId,
        taskId: input.taskId,
        quoteId: input.quoteId,
        reservedPoints: input.points,
        status: 'frozen',
        idempotencyKey: input.idempotencyKey,
        createdAt: now,
        updatedAt: now,
      },
    });
  }

  async releaseFrozenPoints(taskId: bigint) {
    const task = await this.prisma.generationTask.findUnique({ where: { id: taskId } });
    if (!task || task.frozenPoints <= 0n) return;

    const reservation = await this.prisma.creditReservation.findUnique({ where: { taskId } });
    if (!reservation || reservation.status !== 'frozen') return;

    const points = reservation.reservedPoints;
    const account = await this.prisma.pointAccount.findUnique({ where: { userId: task.userId } });
    if (!account) return;

    await this.prisma.$transaction(async (tx) => {
      await tx.pointAccount.update({
        where: { userId: task.userId },
        data: {
          availablePoints: account.availablePoints + points,
          frozenPoints: account.frozenPoints - points,
          version: account.version + 1,
          updatedAt: new Date(),
        },
      });

      await tx.creditReservation.update({
        where: { taskId },
        data: { status: 'released', updatedAt: new Date() },
      });

      await tx.generationTask.update({
        where: { id: taskId },
        data: {
          settlementStatus: 'released',
          updatedAt: new Date(),
        },
      });

      await tx.pointTransaction.create({
        data: {
          id: nextSnowflakeId(),
          userId: task.userId,
          transactionNo: `ptx_${nextSnowflakeId()}`,
          idempotencyKey: `release:task:${taskId.toString()}`,
          type: 'release',
          changeAvailable: points,
          changeFrozen: -points,
          balanceAvailable: account.availablePoints + points,
          balanceFrozen: account.frozenPoints - points,
          relatedType: 'task',
          relatedId: taskId,
          remark: 'Task cancelled — points released',
          createdAt: new Date(),
        },
      });
    });
  }

  /**
   * Admin manual adjust (UC-BILL-001).
   * Positive delta = grant; negative = deduct (clamped so available never goes below 0).
   */
  async adjustPoints(input: {
    userId: bigint;
    delta: bigint;
    remark: string;
    operatorAdminId: bigint;
    idempotencyKey: string;
  }) {
    if (input.delta === 0n) {
      throw new BusinessException('VALIDATION_ERROR', 'points delta must not be zero', 400);
    }

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.pointTransaction.findUnique({
        where: {
          userId_idempotencyKey: {
            userId: input.userId,
            idempotencyKey: input.idempotencyKey,
          },
        },
      });
      if (existing) {
        const account = await tx.pointAccount.findUnique({ where: { userId: input.userId } });
        return {
          replayed: true as const,
          transactionId: existing.id,
          transactionNo: existing.transactionNo,
          idempotencyKey: existing.idempotencyKey,
          available: account?.availablePoints ?? existing.balanceAvailable,
          frozen: account?.frozenPoints ?? existing.balanceFrozen,
          appliedDelta: existing.changeAvailable,
        };
      }

      let account = await tx.pointAccount.findUnique({ where: { userId: input.userId } });
      const now = new Date();
      if (!account) {
        account = await tx.pointAccount.create({
          data: {
            userId: input.userId,
            availablePoints: 0n,
            frozenPoints: 0n,
            totalRechargePoints: 0n,
            totalConsumedPoints: 0n,
            version: 0,
            updatedAt: now,
          },
        });
      }

      let appliedDelta = input.delta;
      if (appliedDelta < 0n && account.availablePoints + appliedDelta < 0n) {
        appliedDelta = -account.availablePoints;
      }
      if (appliedDelta === 0n) {
        throw new BusinessException('INSUFFICIENT_CREDITS', '可用积分已为 0，无法继续扣减', 409);
      }

      const nextAvailable = account.availablePoints + appliedDelta;
      const nextRecharge =
        appliedDelta > 0n
          ? account.totalRechargePoints + appliedDelta
          : account.totalRechargePoints;

      await tx.pointAccount.update({
        where: { userId: input.userId },
        data: {
          availablePoints: nextAvailable,
          totalRechargePoints: nextRecharge,
          version: account.version + 1,
          updatedAt: now,
        },
      });

      const txId = nextSnowflakeId();
      const transactionNo = `ptx_${nextSnowflakeId()}`;
      await tx.pointTransaction.create({
        data: {
          id: txId,
          userId: input.userId,
          transactionNo,
          idempotencyKey: input.idempotencyKey,
          type: 'admin_adjust',
          changeAvailable: appliedDelta,
          changeFrozen: 0n,
          balanceAvailable: nextAvailable,
          balanceFrozen: account.frozenPoints,
          relatedType: 'admin',
          relatedId: input.operatorAdminId,
          remark: input.remark,
          operatorUserId: input.operatorAdminId,
          createdAt: now,
        },
      });

      return {
        replayed: false as const,
        transactionId: txId,
        transactionNo,
        idempotencyKey: input.idempotencyKey,
        available: nextAvailable,
        frozen: account.frozenPoints,
        appliedDelta,
      };
    });
  }
}
