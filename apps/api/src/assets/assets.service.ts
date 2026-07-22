import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { nextSnowflakeId } from '../common/id.util';
import { BusinessException } from '../common/business.exception';
import { STORAGE_PROVIDER } from '../storage/storage.types';
import type { StorageProvider, UploadPurpose } from '../storage/storage.types';
import type { UserPrincipal } from '../auth/auth.types';
import {
  parseAssetPublicId,
  parsePurposeFromObjectKey,
  previewPlaceholder,
  purposeToKind,
  purposeToMediaType,
  toAssetPublicId,
  validateUpload,
} from './asset-rules';
import type { CompleteUploadDto, UploadUrlDto } from './dto/assets.dto';
import { HiflyCatalogService } from '../content/hifly-catalog.service';

@Injectable()
export class AssetsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
    private readonly hiflyCatalog: HiflyCatalogService,
  ) {}

  async createUploadUrl(user: UserPrincipal, dto: UploadUrlDto) {
    const purpose = dto.purpose as UploadPurpose;

    // Upload intents are temporary. A browser refresh, cancelled request, or failed
    // OSS PUT used to leave the row in `uploading` forever and permanently consume
    // the single-file video/audio concurrency slot.
    await this.prisma.mediaAsset.updateMany({
      where: {
        userId: user.id,
        status: 'uploading',
        objectKey: { startsWith: `${purpose}/` },
        deletedAt: null,
        OR: [{ expiresAt: { lte: new Date() } }, { expiresAt: null }],
      },
      data: { status: 'failed' },
    });

    const currentCount = await this.prisma.mediaAsset.count({
      where: {
        userId: user.id,
        status: 'uploading',
        objectKey: { startsWith: `${purpose}/` },
        deletedAt: null,
        expiresAt: { gt: new Date() },
      },
    });
    validateUpload(purpose, dto.mimeType, dto.size, currentCount);

    const id = nextSnowflakeId();
    const publicId = toAssetPublicId(id);
    const intent = await this.storage.createUploadIntent({
      assetId: publicId,
      userId: user.id,
      fileName: dto.fileName,
      mimeType: dto.mimeType,
      size: dto.size,
      purpose,
    });

    await this.prisma.mediaAsset.create({
      data: {
        id,
        userId: user.id,
        storageProvider: intent.provider,
        bucket: intent.bucket,
        objectKey: intent.objectKey,
        mediaType: purposeToMediaType(purpose),
        mimeType: dto.mimeType,
        fileSize: BigInt(dto.size),
        sourceType: 'user_upload',
        status: 'uploading',
        expiresAt: intent.expiresAt,
        createdAt: new Date(),
      },
    });

    return {
      assetId: publicId,
      uploadUrl: intent.uploadUrl,
      headers: intent.headers,
      expiresAt: intent.expiresAt.toISOString(),
    };
  }

  async completeUpload(user: UserPrincipal, dto: CompleteUploadDto) {
    const assetId = parseAssetPublicId(dto.assetId);
    if (!assetId) {
      throw new BusinessException('VALIDATION_ERROR', '上传记录不存在');
    }

    const record = await this.prisma.mediaAsset.findFirst({
      where: { id: assetId, userId: user.id, deletedAt: null },
    });
    if (!record || record.status !== 'uploading') {
      throw new BusinessException('VALIDATION_ERROR', '上传记录不存在');
    }

    const purpose = parsePurposeFromObjectKey(record.objectKey);
    const { previewUrl } = await this.storage.completeUpload(
      {
        provider: record.storageProvider,
        bucket: record.bucket,
        objectKey: record.objectKey,
      },
      { assetId: dto.assetId, userId: user.id, etag: dto.etag },
    );

    const finalPreview =
      record.storageProvider === 'local' || previewUrl.includes('/preview')
        ? previewPlaceholder(purpose)
        : previewUrl;

    await this.prisma.mediaAsset.update({
      where: { id: assetId },
      data: { status: 'ready', url: finalPreview, expiresAt: null },
    });

    return {
      id: dto.assetId,
      mimeType: record.mimeType ?? 'application/octet-stream',
      size: Number(record.fileSize ?? 0),
      previewUrl: finalPreview,
      status: 'ready' as const,
    };
  }

  async list(
    user: UserPrincipal,
    query: { kind?: string; purpose?: string; scope?: string },
  ) {
    const includeMine = query.scope !== 'public';
    const includePublic = query.scope !== 'mine';
    const rows = includeMine
      ? await this.prisma.mediaAsset.findMany({
          where: {
            userId: user.id,
            status: { in: ['ready', 'generating', 'failed'] },
            deletedAt: null,
          },
          orderBy: { createdAt: 'desc' },
          take: 100,
        })
      : [];

    const items = rows
      .map((row) => {
        const purpose = parsePurposeFromObjectKey(row.objectKey);
        const kind = purposeToKind(purpose);
        if (query.kind && query.kind !== kind) return null;
        if (query.purpose && query.purpose !== purpose) return null;
        const parts = row.objectKey.split('/');
        const fileName = row.displayName || parts[parts.length - 1] || 'asset';
        return {
          id: toAssetPublicId(row.id),
          name: fileName,
          kind,
          purpose,
          previewUrl: row.url ?? undefined,
          status: row.status as 'generating' | 'ready' | 'failed',
          scope: 'mine' as const,
        };
      })
      .filter(Boolean);

    const publicItems =
      includePublic && (query.kind === 'avatar' || query.kind === 'voice')
        ? await this.hiflyCatalog.listPublic(query.kind)
        : [];

    return { items: [...publicItems, ...items] };
  }

  async getAsset(user: UserPrincipal, assetPublicId: string) {
    const assetId = parseAssetPublicId(assetPublicId);
    if (!assetId) {
      throw new BusinessException('VALIDATION_ERROR', '资产不存在');
    }

    const record = await this.prisma.mediaAsset.findFirst({
      where: { id: assetId, userId: user.id, deletedAt: null },
    });
    if (!record) {
      throw new BusinessException('VALIDATION_ERROR', '资产不存在');
    }

    return {
      id: assetPublicId,
      mimeType: record.mimeType ?? 'application/octet-stream',
      size: Number(record.fileSize ?? 0),
      previewUrl: record.url ?? undefined,
      status: record.status === 'ready' ? ('ready' as const) : ('uploading' as const),
    };
  }

  async deleteAsset(user: UserPrincipal, assetPublicId: string) {
    const assetId = parseAssetPublicId(assetPublicId);
    if (!assetId) {
      throw new BusinessException('VALIDATION_ERROR', '资产不存在');
    }

    const record = await this.prisma.mediaAsset.findFirst({
      where: { id: assetId, userId: user.id, deletedAt: null },
    });
    if (!record) {
      throw new BusinessException('VALIDATION_ERROR', '资产不存在');
    }

    await this.storage.deleteObject({
      provider: record.storageProvider,
      bucket: record.bucket,
      objectKey: record.objectKey,
    });

    await this.prisma.mediaAsset.update({
      where: { id: assetId },
      data: { deletedAt: new Date(), status: 'deleted' },
    });

    return null;
  }

  getPreviewUrl(assetPublicId: string) {
    const assetId = parseAssetPublicId(assetPublicId);
    if (!assetId) return null;
    return this.prisma.mediaAsset.findFirst({
      where: { id: assetId, deletedAt: null, status: 'ready' },
      select: { url: true, objectKey: true },
    });
  }
}
