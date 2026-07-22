import { Injectable } from '@nestjs/common';
import { Prisma } from '@shopagent/database';
import { PrismaService } from '../database/prisma.service';
import { nextSnowflakeId } from '../common/id.util';

export type AuditLogInput = {
  adminUserId: bigint;
  module: string;
  action: string;
  targetType?: string;
  targetId?: bigint;
  reason?: string;
  beforeData?: Prisma.InputJsonValue;
  afterData?: Prisma.InputJsonValue;
  ip?: string;
};

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async write(input: AuditLogInput) {
    return this.prisma.auditLog.create({
      data: {
        id: nextSnowflakeId(),
        adminUserId: input.adminUserId,
        module: input.module,
        action: input.action,
        targetType: input.targetType ?? null,
        targetId: input.targetId ?? null,
        reason: input.reason ?? null,
        beforeData: input.beforeData ?? undefined,
        afterData: input.afterData ?? undefined,
        ip: input.ip ?? null,
        createdAt: new Date(),
      },
    });
  }
}
