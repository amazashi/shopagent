import { Injectable } from '@nestjs/common';
import { AuditService } from '../../audit/audit.service';
import {
  normalizeAnnouncement,
  type AnnouncementConfig,
} from '../../content/announcement.defaults';
import { ContentService } from '../../content/content.service';
import type { AdminPrincipal } from '../auth/admin-auth.types';
import type { UpdateAnnouncementDto } from './dto/admin-announcement.dto';

@Injectable()
export class AdminAnnouncementService {
  constructor(
    private readonly content: ContentService,
    private readonly audit: AuditService,
  ) {}

  get() {
    return this.content.getAnnouncement();
  }

  async update(admin: AdminPrincipal, dto: UpdateAnnouncementDto, ip?: string) {
    const before = await this.content.getAnnouncement();
    const bump = dto.bumpVersion !== false;
    const next: AnnouncementConfig = normalizeAnnouncement({
      version: bump ? before.version + 1 : before.version,
      titleZh: dto.titleZh,
      titleEn: dto.titleEn,
      bodyZh: dto.bodyZh,
      bodyEn: dto.bodyEn,
      enabled: dto.enabled ?? before.enabled,
    });

    const after = await this.content.upsertAnnouncement(next, admin.id);

    await this.audit.write({
      adminUserId: admin.id,
      module: 'announcement',
      action: 'update',
      targetType: 'system_config',
      beforeData: before,
      afterData: after,
      ip,
    });

    return after;
  }
}
