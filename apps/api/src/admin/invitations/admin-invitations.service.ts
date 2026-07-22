import { Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { Prisma } from '@shopagent/database';
import { PrismaService } from '../../database/prisma.service';
import { BusinessException } from '../../common/business.exception';
import { nextSnowflakeId } from '../../common/id.util';
import { AuditService } from '../../audit/audit.service';
import type { AdminPrincipal } from '../auth/admin-auth.types';
import type {
  AdminInvitationsQueryDto,
  CreateInvitationDto,
  UpdateInvitationDto,
} from './dto/admin-invitations.dto';

@Injectable()
export class AdminInvitationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(query: AdminInvitationsQueryDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const where: Prisma.InvitationCodeWhereInput = {};
    if (query.status) where.status = query.status;

    const [total, items] = await Promise.all([
      this.prisma.invitationCode.count({ where }),
      this.prisma.invitationCode.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return {
      items: items.map((item) => this.serialize(item)),
      total,
      page,
      pageSize,
    };
  }

  async create(admin: AdminPrincipal, dto: CreateInvitationDto, ip?: string) {
    const code = (dto.code?.trim() || this.generateCode()).toUpperCase();
    const existing = await this.prisma.invitationCode.findUnique({ where: { code } });
    if (existing) {
      throw new BusinessException('VALIDATION_ERROR', '邀请码已存在', 409);
    }

    const now = new Date();
    const created = await this.prisma.invitationCode.create({
      data: {
        id: nextSnowflakeId(),
        code,
        codeType: dto.codeType ?? 'register',
        maxUses: dto.maxUses ?? 100,
        usedCount: 0,
        campaignName: dto.campaignName ?? null,
        expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      },
    });

    await this.audit.write({
      adminUserId: admin.id,
      module: 'invitations',
      action: 'create',
      targetType: 'invitation_code',
      targetId: created.id,
      afterData: this.serialize(created),
      ip,
    });

    return this.serialize(created);
  }

  async update(
    admin: AdminPrincipal,
    id: string,
    dto: UpdateInvitationDto,
    ip?: string,
  ) {
    const row = await this.prisma.invitationCode.findUnique({ where: { id: BigInt(id) } });
    if (!row) throw new BusinessException('NOT_FOUND', '邀请码不存在', 404);

    const data: Prisma.InvitationCodeUpdateInput = { updatedAt: new Date() };
    if (dto.status !== undefined) data.status = dto.status;
    if (dto.maxUses !== undefined) data.maxUses = dto.maxUses;
    if (dto.expiresAt !== undefined) {
      data.expiresAt = dto.expiresAt ? new Date(dto.expiresAt) : null;
    }

    const updated = await this.prisma.invitationCode.update({
      where: { id: row.id },
      data,
    });

    await this.audit.write({
      adminUserId: admin.id,
      module: 'invitations',
      action: 'update',
      targetType: 'invitation_code',
      targetId: row.id,
      beforeData: this.serialize(row),
      afterData: this.serialize(updated),
      ip,
    });

    return this.serialize(updated);
  }

  private generateCode() {
    return `SA-${randomBytes(4).toString('hex').toUpperCase()}`;
  }

  private serialize(item: {
    id: bigint;
    code: string;
    codeType: string;
    maxUses: number;
    usedCount: number;
    campaignName: string | null;
    expiresAt: Date | null;
    status: string;
    createdAt: Date;
    updatedAt: Date;
  }) {
    return {
      id: item.id.toString(),
      code: item.code,
      codeType: item.codeType,
      maxUses: item.maxUses,
      usedCount: item.usedCount,
      campaignName: item.campaignName,
      expiresAt: item.expiresAt?.toISOString() ?? null,
      status: item.status,
      createdAt: item.createdAt.toISOString(),
      updatedAt: item.updatedAt.toISOString(),
    };
  }
}
