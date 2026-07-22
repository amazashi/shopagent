import { Inject, Injectable } from '@nestjs/common';
import { AuditService } from '../../audit/audit.service';
import { BusinessException } from '../../common/business.exception';
import { ContentService } from '../../content/content.service';
import { nextSnowflakeId } from '../../common/id.util';
import { STORAGE_PROVIDER } from '../../storage/storage.types';
import type { StorageProvider } from '../../storage/storage.types';
import { validateUpload } from '../../assets/asset-rules';
import { PrismaService } from '../../database/prisma.service';
import type { AdminPrincipal } from '../auth/admin-auth.types';
import type {
  AdminExploreQueryDto,
  CompleteExploreUploadDto,
  CreateExploreUploadDto,
} from './dto/admin-explore.dto';

@Injectable()
export class AdminExploreService {
  constructor(
    private readonly content: ContentService,
    private readonly audit: AuditService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
    private readonly prisma: PrismaService,
  ) {}

  list(query: AdminExploreQueryDto) {
    return this.content.getExploreCandidates({
      page: query.page,
      pageSize: query.pageSize,
      selected: query.selected,
    });
  }

  async update(
    admin: AdminPrincipal,
    workPublicId: string,
    selected: boolean,
    ip?: string,
  ) {
    if (workPublicId.startsWith('explore_')) {
      return this.updateUpload(admin, workPublicId, selected, ip);
    }
    const rawId = workPublicId.startsWith('work_') ? workPublicId.slice(5) : workPublicId;
    if (!/^\d+$/.test(rawId)) {
      throw new BusinessException('VALIDATION_ERROR', '作品编号无效');
    }
    const workId = BigInt(rawId);
    const result = await this.content.setExploreSelected(workId, selected);
    await this.audit.write({
      adminUserId: admin.id,
      module: 'explore',
      action: selected ? 'publish' : 'unpublish',
      targetType: 'work',
      targetId: workId,
      beforeData: result.before,
      afterData: { selected: result.after.selected },
      ip,
    });
    return result.after;
  }

  async createUploadUrl(admin: AdminPrincipal, dto: CreateExploreUploadDto) {
    const mediaType = dto.mimeType.startsWith('video/') ? 'video' : 'image';
    validateUpload('explore', dto.mimeType, dto.size, 0);
    const id = nextSnowflakeId();
    const publicId = `explore_${id.toString()}`;
    const intent = await this.storage.createUploadIntent({
      assetId: publicId,
      userId: admin.id,
      fileName: dto.fileName,
      mimeType: dto.mimeType,
      size: dto.size,
      purpose: 'explore',
    });
    await this.prisma.exploreUpload.create({
      data: {
        id,
        adminUserId: admin.id,
        title: dto.title?.trim() || dto.fileName,
        mediaType,
        mimeType: dto.mimeType,
        fileSize: BigInt(dto.size),
        storageProvider: intent.provider,
        bucket: intent.bucket,
        objectKey: intent.objectKey,
        status: 'uploading',
        selected: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    });
    return {
      id: publicId,
      uploadUrl: intent.uploadUrl,
      headers: intent.headers,
      expiresAt: intent.expiresAt.toISOString(),
    };
  }

  async completeUpload(
    admin: AdminPrincipal,
    publicId: string,
    dto: CompleteExploreUploadDto,
    ip?: string,
  ) {
    const id = this.parseUploadId(publicId);
    const row = await this.prisma.exploreUpload.findFirst({
      where: { id, adminUserId: admin.id, status: 'uploading', deletedAt: null },
    });
    if (!row) throw new BusinessException('VALIDATION_ERROR', '上传记录不存在');
    const { previewUrl } = await this.storage.completeUpload(
      { provider: row.storageProvider, bucket: row.bucket, objectKey: row.objectKey },
      { assetId: publicId, userId: admin.id, etag: dto.etag },
    );
    const updated = await this.prisma.exploreUpload.update({
      where: { id: row.id },
      data: { status: 'ready', url: previewUrl, selected: true, updatedAt: new Date() },
    });
    await this.audit.write({
      adminUserId: admin.id,
      module: 'explore',
      action: 'upload',
      targetType: 'explore_upload',
      targetId: row.id,
      afterData: { selected: true, title: updated.title, mediaType: updated.mediaType },
      ip,
    });
    return this.serializeUpload(updated);
  }

  async deleteUpload(admin: AdminPrincipal, publicId: string, ip?: string) {
    const id = this.parseUploadId(publicId);
    const row = await this.prisma.exploreUpload.findFirst({
      where: { id, deletedAt: null },
    });
    if (!row) throw new BusinessException('VALIDATION_ERROR', '上传样片不存在', 404);
    await this.storage.deleteObject({
      provider: row.storageProvider,
      bucket: row.bucket,
      objectKey: row.objectKey,
    });
    await this.prisma.exploreUpload.update({
      where: { id: row.id },
      data: { status: 'deleted', selected: false, deletedAt: new Date(), updatedAt: new Date() },
    });
    await this.audit.write({
      adminUserId: admin.id,
      module: 'explore',
      action: 'delete_upload',
      targetType: 'explore_upload',
      targetId: row.id,
      beforeData: { selected: row.selected, title: row.title },
      afterData: { deleted: true },
      ip,
    });
    return null;
  }

  private async updateUpload(
    admin: AdminPrincipal,
    publicId: string,
    selected: boolean,
    ip?: string,
  ) {
    const id = this.parseUploadId(publicId);
    const row = await this.prisma.exploreUpload.findFirst({
      where: { id, status: 'ready', deletedAt: null },
    });
    if (!row) throw new BusinessException('VALIDATION_ERROR', '上传样片不存在', 404);
    const updated = await this.prisma.exploreUpload.update({
      where: { id },
      data: { selected, updatedAt: new Date() },
    });
    await this.audit.write({
      adminUserId: admin.id,
      module: 'explore',
      action: selected ? 'publish_upload' : 'unpublish_upload',
      targetType: 'explore_upload',
      targetId: id,
      beforeData: { selected: row.selected },
      afterData: { selected },
      ip,
    });
    return this.serializeUpload(updated);
  }

  private parseUploadId(publicId: string): bigint {
    const raw = publicId.startsWith('explore_') ? publicId.slice('explore_'.length) : '';
    if (!/^\d+$/.test(raw)) throw new BusinessException('VALIDATION_ERROR', '上传样片编号无效');
    return BigInt(raw);
  }

  private serializeUpload(row: {
    id: bigint;
    title: string;
    mediaType: string;
    url: string | null;
    selected: boolean;
    createdAt: Date;
  }) {
    if (!row.url) throw new BusinessException('SERVER_ERROR', '上传完成但没有可访问地址');
    return {
      id: `explore_${row.id.toString()}`,
      title: row.title,
      mediaType: row.mediaType === 'video' ? 'video' : 'image',
      previewUrl: row.url,
      selected: row.selected,
      sourceType: 'upload' as const,
      canDelete: true,
      createdAt: row.createdAt.toISOString(),
    };
  }
}
