import type { Prisma, PrismaClient } from '@shopagent/database';
import { nextSnowflakeId } from '../id.util';

export async function completeTaskWithConsumedPoints(
  prisma: PrismaClient,
  taskId: bigint,
  completion: Prisma.GenerationTaskUpdateInput,
) {
  await prisma.$transaction(async (tx) => {
    const task = await tx.generationTask.findUnique({ where: { id: taskId } });
    if (!task) throw new Error(`Task ${taskId} not found during settlement`);

    const reservation = await tx.creditReservation.findUnique({ where: { taskId } });
    if (!reservation) throw new Error(`Reservation for task ${taskId} not found`);

    if (reservation.status === 'consumed') {
      await tx.generationTask.update({ where: { id: taskId }, data: completion });
      return;
    }
    if (reservation.status !== 'frozen') {
      throw new Error(`Reservation for task ${taskId} is ${reservation.status}`);
    }

    const claimed = await tx.creditReservation.updateMany({
      where: { taskId, status: 'frozen' },
      data: { status: 'consumed', updatedAt: new Date() },
    });
    if (claimed.count !== 1) {
      throw new Error(`Reservation for task ${taskId} was already settled`);
    }

    const points = reservation.reservedPoints;
    const account = await tx.pointAccount.update({
      where: { userId: task.userId },
      data: {
        frozenPoints: { decrement: points },
        totalConsumedPoints: { increment: points },
        version: { increment: 1 },
        updatedAt: new Date(),
      },
    });

    await tx.generationTask.update({
      where: { id: taskId },
      data: {
        ...completion,
        consumedPoints: points,
        settlementStatus: 'consumed',
        updatedAt: new Date(),
      },
    });

    await tx.pointTransaction.create({
      data: {
        id: nextSnowflakeId(),
        userId: task.userId,
        transactionNo: `ptx_${nextSnowflakeId()}`,
        idempotencyKey: `consume:task:${taskId.toString()}`,
        type: 'consume',
        changeAvailable: 0n,
        changeFrozen: -points,
        balanceAvailable: account.availablePoints,
        balanceFrozen: account.frozenPoints,
        relatedType: 'task',
        relatedId: taskId,
        remark: 'Task succeeded',
        createdAt: new Date(),
      },
    });
  });
}

export async function releaseFrozenPoints(prisma: PrismaClient, taskId: bigint) {
  const task = await prisma.generationTask.findUnique({ where: { id: taskId } });
  if (!task || task.frozenPoints <= 0n) return;

  const reservation = await prisma.creditReservation.findUnique({ where: { taskId } });
  if (!reservation || reservation.status !== 'frozen') return;

  const points = reservation.reservedPoints;
  const account = await prisma.pointAccount.findUnique({ where: { userId: task.userId } });
  if (!account) return;

  await prisma.$transaction(async (tx) => {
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
        remark: 'Task failed — points released',
        createdAt: new Date(),
      },
    });
  });
}
