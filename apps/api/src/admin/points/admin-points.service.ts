import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';
import { BusinessException } from '../../common/business.exception';
import { AuditService } from '../../audit/audit.service';
import { CreditsLedgerService } from '../../credits/credits-ledger.service';
import type { AdminPrincipal } from '../auth/admin-auth.types';
import type { AdminPointsAdjustDto } from './dto/admin-points.dto';

@Injectable()
export class AdminPointsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: CreditsLedgerService,
    private readonly audit: AuditService,
  ) {}

  async grant(admin: AdminPrincipal, dto: AdminPointsAdjustDto, ip?: string) {
    return this.adjust(admin, dto, 1n, ip);
  }

  async deduct(admin: AdminPrincipal, dto: AdminPointsAdjustDto, ip?: string) {
    return this.adjust(admin, dto, -1n, ip);
  }

  private async adjust(
    admin: AdminPrincipal,
    dto: AdminPointsAdjustDto,
    sign: 1n | -1n,
    ip?: string,
  ) {
    const user = await this.resolveUser(dto);
    const before = await this.prisma.pointAccount.findUnique({ where: { userId: user.id } });
    const idempotencyKey =
      dto.idempotencyKey?.trim() || `admin:${admin.id.toString()}:adjust:${randomUUID()}`;
    const delta = BigInt(dto.points) * sign;

    const result = await this.ledger.adjustPoints({
      userId: user.id,
      delta,
      remark: dto.remark,
      operatorAdminId: admin.id,
      idempotencyKey,
    });

    if (!result.replayed) {
      await this.audit.write({
        adminUserId: admin.id,
        module: 'points',
        action: sign > 0n ? 'grant' : 'deduct',
        targetType: 'user',
        targetId: user.id,
        reason: dto.remark,
        beforeData: {
          available: before ? Number(before.availablePoints) : 0,
          frozen: before ? Number(before.frozenPoints) : 0,
        },
        afterData: {
          available: Number(result.available),
          frozen: Number(result.frozen),
          appliedDelta: Number(result.appliedDelta),
          transactionId: result.transactionId.toString(),
        },
        ip,
      });
    }

    return {
      userId: user.id.toString(),
      email: user.email,
      available: Number(result.available),
      frozen: Number(result.frozen),
      appliedDelta: Number(result.appliedDelta),
      transactionId: result.transactionId.toString(),
      transactionNo: result.transactionNo,
      idempotencyKey: result.idempotencyKey,
      replayed: result.replayed,
    };
  }

  private async resolveUser(dto: AdminPointsAdjustDto) {
    if (!dto.userId && !dto.email) {
      throw new BusinessException('VALIDATION_ERROR', 'userId or email is required', 400);
    }
    if (dto.userId) {
      const byId = await this.prisma.user.findUnique({ where: { id: BigInt(dto.userId) } });
      if (byId) return byId;
      const byPublic = await this.prisma.user.findUnique({ where: { publicId: dto.userId } });
      if (byPublic) return byPublic;
    }
    if (dto.email) {
      const byEmail = await this.prisma.user.findUnique({
        where: { email: dto.email.toLowerCase() },
      });
      if (byEmail) return byEmail;
    }
    throw new BusinessException('USER_NOT_FOUND', '用户不存在', 404);
  }
}
