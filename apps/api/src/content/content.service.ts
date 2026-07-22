import { Injectable } from '@nestjs/common';
import { Prisma } from '@shopagent/database';
import { PrismaService } from '../database/prisma.service';
import { nextSnowflakeId } from '../common/id.util';
import {
  ANNOUNCEMENT_CONFIG_KEY,
  DEFAULT_ANNOUNCEMENT,
  normalizeAnnouncement,
  type AnnouncementConfig,
} from './announcement.defaults';
import {
  DEFAULT_SUBTITLE_STYLE,
  type SubtitleStyleConfig,
} from './subtitle-style.defaults';
import { HiflyCatalogService } from './hifly-catalog.service';
import type { UserPrincipal } from '../auth/auth.types';
import { BusinessException } from '../common/business.exception';
import { parseAssetPublicId, toAssetPublicId } from '../assets/asset-rules';
import type { AddGalleryItemDto } from './dto/gallery.dto';
import { OssStorageProvider } from '../storage/storage.providers';

type ExploreAsset = {
  id: bigint;
  url: string | null;
  mediaType: string;
  mimeType: string | null;
  storageProvider: string;
  bucket: string;
  objectKey: string;
};

type ExploreWork = {
  id: bigint;
  taskId: bigint;
  workType: string;
  title: string;
  coverAssetId: bigint | null;
  finalAssetId: bigint | null;
  visibility: string;
  createdAt: Date;
};

export type ExploreItem = {
  id: string;
  title: string;
  mediaType: 'image' | 'video';
  previewUrl: string;
  coverUrl?: string;
  selected: boolean;
  sourceType: 'work' | 'upload';
  canDelete: boolean;
  createdAt: string;
};

const ECOMMERCE_HUB_FEATURES = [
  {
    id: 'hub_v1', category: 'video', path: '/ecommerce/video/viral-copy',
    title: 'Viral Fission', description: 'One-click video cloning for multi-platform distribution.',
    image: '/hero/v2_tf6b76.png',
  },
  {
    id: 'hub_v2', category: 'video', path: '/ecommerce/video/translate',
    title: 'Viral Translator', description: 'Instantly translate your viral videos into any target language.',
    image: '/hero/v2_tf6b6c.png',
  },
  {
    id: 'hub_v3', category: 'video', path: '/ecommerce/video/create',
    title: 'Viral Generator', description: 'AI-powered tool to create high-converting, trending videos.',
    image: '/hero/v2_tf6b5m.png',
  },
  {
    id: 'hub_i1', category: 'image', path: '/ecommerce/image/listing-images',
    title: 'Listing Images', description: 'One-click generation of high-converting hero images and feature sets.',
    image: '/hero/v2_tf6b6t.png',
  },
  {
    id: 'hub_i2', category: 'image', path: '/ecommerce/image/try-on',
    title: 'Virtual Try-On', description: 'Smartly generate realistic model try-ons to perfectly showcase apparel details.',
    image: '/hero/v2_tf6b6c.png',
  },
] as const;

@Injectable()
export class ContentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly hiflyCatalog: HiflyCatalogService,
    private readonly ossStorage: OssStorageProvider,
  ) {}

  async getAnnouncement(): Promise<AnnouncementConfig> {
    const row = await this.prisma.systemConfig.findUnique({
      where: { configKey: ANNOUNCEMENT_CONFIG_KEY },
    });
    if (!row) return { ...DEFAULT_ANNOUNCEMENT };
    return normalizeAnnouncement(row.configValue);
  }

  getSubtitleStyle(): SubtitleStyleConfig {
    return {
      ...DEFAULT_SUBTITLE_STYLE,
      fonts: [...DEFAULT_SUBTITLE_STYLE.fonts],
      sizes: [...DEFAULT_SUBTITLE_STYLE.sizes],
    };
  }

  getHub(category?: string) {
    if (category !== 'video' && category !== 'image') {
      throw new BusinessException('VALIDATION_ERROR', '功能分类必须是 video 或 image');
    }
    return {
      items: ECOMMERCE_HUB_FEATURES.filter((item) => item.category === category),
    };
  }

  async getExplore() {
    const [rows, uploads] = await Promise.all([
      this.prisma.work.findMany({
        where: { visibility: 'public', status: 'ready', deletedAt: null },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      this.prisma.exploreUpload.findMany({
        where: { selected: true, status: 'ready', deletedAt: null },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
    ]);
    const items = [
      ...(await this.resolveExploreItems(rows)),
      ...(await this.resolveExploreUploadItems(uploads)),
    ]
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
      .slice(0, 100);
    return { items };
  }

  async getExploreCandidates(input: {
    page: number;
    pageSize: number;
    selected?: boolean;
  }) {
    const where: Prisma.WorkWhereInput = {
      status: 'ready',
      deletedAt: null,
      ...(input.selected === undefined
        ? {}
        : { visibility: input.selected ? 'public' : 'private' }),
    };
    const [rows, uploads, totalWorks, totalUploads] = await Promise.all([
      this.prisma.work.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: 5000,
      }),
      this.prisma.exploreUpload.findMany({
        where: {
          status: 'ready',
          deletedAt: null,
          ...(input.selected === undefined ? {} : { selected: input.selected }),
        },
        orderBy: { createdAt: 'desc' },
        take: 5000,
      }),
      this.prisma.work.count({ where }),
      this.prisma.exploreUpload.count({
        where: {
          status: 'ready',
          deletedAt: null,
          ...(input.selected === undefined ? {} : { selected: input.selected }),
        },
      }),
    ]);
    const allItems = [
      ...(await this.resolveExploreItems(rows)),
      ...(await this.resolveExploreUploadItems(uploads)),
    ].sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    const start = (input.page - 1) * input.pageSize;
    return {
      items: allItems.slice(start, start + input.pageSize),
      total: totalWorks + totalUploads,
      page: input.page,
      pageSize: input.pageSize,
    };
  }

  async getExploreUpload(workId: bigint) {
    return this.prisma.exploreUpload.findFirst({
      where: { id: workId, status: 'ready', deletedAt: null },
    });
  }

  async setExploreSelected(workId: bigint, selected: boolean) {
    const work = await this.prisma.work.findFirst({
      where: { id: workId, status: 'ready', deletedAt: null },
    });
    if (!work) {
      throw new BusinessException('VALIDATION_ERROR', '作品不存在或尚未生成完成', 404);
    }

    const [resolved] = await this.resolveExploreItems([work]);
    if (!resolved) {
      throw new BusinessException('VALIDATION_ERROR', '作品没有可展示的图片或视频');
    }

    const updated = await this.prisma.work.update({
      where: { id: work.id },
      data: { visibility: selected ? 'public' : 'private', updatedAt: new Date() },
    });
    return {
      before: { selected: work.visibility === 'public' },
      after: { ...resolved, selected: updated.visibility === 'public' },
    };
  }

  private async resolveExploreItems(rows: ExploreWork[]): Promise<ExploreItem[]> {
    if (rows.length === 0) return [];

    const tasks = await this.prisma.generationTask.findMany({
      where: { id: { in: rows.map((row) => row.taskId) } },
      select: { id: true, outputData: true },
    });
    const taskById = new Map(tasks.map((task) => [task.id.toString(), task]));
    const outputAssetIds = tasks.flatMap((task) => {
      const output = (task.outputData ?? {}) as { assetIds?: unknown };
      return Array.isArray(output.assetIds)
        ? output.assetIds.flatMap((value) => {
            if (typeof value !== 'string') return [];
            const id = parseAssetPublicId(value);
            return id ? [id] : [];
          })
        : [];
    });
    const assetIds = [
      ...rows.flatMap((row) => [row.finalAssetId, row.coverAssetId]),
      ...outputAssetIds,
    ].filter((id): id is bigint => id !== null);
    const assets = assetIds.length
      ? await this.prisma.mediaAsset.findMany({
          where: { id: { in: assetIds }, status: 'ready', deletedAt: null },
          select: {
            id: true,
            url: true,
            mediaType: true,
            mimeType: true,
            storageProvider: true,
            bucket: true,
            objectKey: true,
          },
        })
      : [];
    const assetById = new Map(assets.map((asset) => [asset.id.toString(), asset]));

    return rows.flatMap((work) => {
      const task = taskById.get(work.taskId.toString());
      const output = (task?.outputData ?? {}) as {
        assetIds?: unknown;
        previewUrl?: unknown;
      };
      const taskAssets = Array.isArray(output.assetIds)
        ? output.assetIds.flatMap((value) => {
            if (typeof value !== 'string') return [];
            const id = parseAssetPublicId(value);
            const asset = id ? assetById.get(id.toString()) : undefined;
            return asset ? [asset] : [];
          })
        : [];
      const finalAsset = work.finalAssetId
        ? assetById.get(work.finalAssetId.toString())
        : undefined;
      const coverAsset = work.coverAssetId
        ? assetById.get(work.coverAssetId.toString())
        : undefined;
      const primary = finalAsset ?? taskAssets[0];
      const fallbackUrl =
        typeof output.previewUrl === 'string' && output.previewUrl.trim()
          ? output.previewUrl
          : undefined;
      const previewUrl = this.resolveExploreAssetUrl(primary) ?? fallbackUrl;
      if (!previewUrl) return [];

      const mediaType = this.resolveExploreMediaType(primary, work.workType, previewUrl);
      const coverUrl = this.resolveExploreAssetUrl(coverAsset);
      return [{
        id: `work_${work.id.toString()}`,
        title: work.title,
        mediaType,
        previewUrl,
        ...(coverUrl ? { coverUrl } : {}),
        selected: work.visibility === 'public',
        sourceType: 'work',
        canDelete: false,
        createdAt: work.createdAt.toISOString(),
      }];
    });
  }

  private async resolveExploreUploadItems(rows: Array<{
    id: bigint;
    title: string;
    mediaType: string;
    storageProvider: string;
    bucket: string;
    objectKey: string;
    url: string | null;
    selected: boolean;
    createdAt: Date;
  }>): Promise<ExploreItem[]> {
    return rows.flatMap((row) => {
      const previewUrl = this.resolveExploreAssetUrl({
        id: row.id,
        url: row.url,
        mediaType: row.mediaType,
        mimeType: null,
        storageProvider: row.storageProvider,
        bucket: row.bucket,
        objectKey: row.objectKey,
      });
      if (!previewUrl) return [];
      return [{
        id: `explore_${row.id.toString()}`,
        title: row.title,
        mediaType: row.mediaType === 'video' ? 'video' : 'image',
        previewUrl,
        selected: row.selected,
        sourceType: 'upload',
        canDelete: true,
        createdAt: row.createdAt.toISOString(),
      }];
    });
  }

  private resolveExploreMediaType(
    asset: ExploreAsset | undefined,
    workType: string,
    url: string,
  ): 'image' | 'video' {
    if (asset?.mediaType === 'video' || asset?.mimeType?.startsWith('video/')) return 'video';
    if (asset?.mediaType === 'image' || asset?.mimeType?.startsWith('image/')) return 'image';
    if (/\.(mp4|mov|m4v|webm)(?:[?#]|$)/i.test(url)) return 'video';
    return workType.includes('video') || workType.includes('digital_human')
      ? 'video'
      : 'image';
  }

  private resolveExploreAssetUrl(asset: ExploreAsset | undefined): string | undefined {
    if (!asset) return undefined;
    if (asset.storageProvider !== 'oss') return asset.url ?? undefined;
    try {
      return this.ossStorage.createReadUrl({
        provider: asset.storageProvider,
        bucket: asset.bucket,
        objectKey: asset.objectKey,
      });
    } catch {
      return asset.url ?? undefined;
    }
  }

  async getVoicePresets() {
    const items = await this.hiflyCatalog.listPublic('voice');
    return {
      items: items.map((item) => ({ id: item.id, name: item.name })),
    };
  }

  async getGallery(user: UserPrincipal, category?: string) {
    if (category && !['all', 'role', 'other'].includes(category)) {
      throw new BusinessException('VALIDATION_ERROR', '图库分类不受支持');
    }
    const rows = await this.prisma.galleryItem.findMany({
      where: {
        userId: user.id,
        ...(category && category !== 'all' ? { category } : {}),
      },
      orderBy: { createdAt: 'desc' },
    });
    const assets = await this.prisma.mediaAsset.findMany({
      where: {
        id: { in: rows.map((row) => row.assetId) },
        userId: user.id,
        status: 'ready',
        deletedAt: null,
      },
      select: { id: true, url: true },
    });
    const assetById = new Map(assets.map((asset) => [asset.id.toString(), asset]));

    return {
      items: rows.flatMap((row) => {
        const asset = assetById.get(row.assetId.toString());
        if (!asset?.url) return [];
        return [{
          id: `gallery_${row.id.toString()}`,
          previewUrl: asset.url,
          category: row.category as 'role' | 'other',
          assetId: toAssetPublicId(asset.id),
        }];
      }),
    };
  }

  async addGalleryItem(user: UserPrincipal, dto: AddGalleryItemDto) {
    const assetId = parseAssetPublicId(dto.assetId);
    if (!assetId) {
      throw new BusinessException('VALIDATION_ERROR', '图片资产不存在');
    }
    const asset = await this.prisma.mediaAsset.findFirst({
      where: {
        id: assetId,
        userId: user.id,
        status: 'ready',
        deletedAt: null,
        OR: [{ mediaType: 'image' }, { mimeType: { startsWith: 'image/' } }],
      },
      select: { id: true, url: true },
    });
    if (!asset?.url) {
      throw new BusinessException('VALIDATION_ERROR', '只能将已生成完成的图片加入图库');
    }

    const now = new Date();
    const row = await this.prisma.galleryItem.upsert({
      where: { userId_assetId: { userId: user.id, assetId } },
      create: {
        id: nextSnowflakeId(),
        userId: user.id,
        assetId,
        category: dto.category,
        createdAt: now,
        updatedAt: now,
      },
      update: { category: dto.category, updatedAt: now },
    });
    return {
      id: `gallery_${row.id.toString()}`,
      previewUrl: asset.url,
      category: row.category as 'role' | 'other',
      assetId: toAssetPublicId(asset.id),
    };
  }

  async deleteGalleryItem(user: UserPrincipal, galleryItemId: string) {
    const rawId = galleryItemId.startsWith('gallery_')
      ? galleryItemId.slice('gallery_'.length)
      : '';
    if (!/^\d+$/.test(rawId)) {
      throw new BusinessException('VALIDATION_ERROR', '图库记录不存在');
    }
    const removed = await this.prisma.galleryItem.deleteMany({
      where: { id: BigInt(rawId), userId: user.id },
    });
    if (removed.count !== 1) {
      throw new BusinessException('VALIDATION_ERROR', '图库记录不存在');
    }
    return null;
  }

  async upsertAnnouncement(
    next: AnnouncementConfig,
    adminUserId?: bigint,
  ): Promise<AnnouncementConfig> {
    const value = normalizeAnnouncement(next);
    const now = new Date();
    const existing = await this.prisma.systemConfig.findUnique({
      where: { configKey: ANNOUNCEMENT_CONFIG_KEY },
    });

    if (existing) {
      await this.prisma.systemConfig.update({
        where: { id: existing.id },
        data: {
          configValue: value as unknown as Prisma.InputJsonValue,
          description: 'Site announcement & help modal content',
          updatedBy: adminUserId ?? null,
          updatedAt: now,
        },
      });
    } else {
      await this.prisma.systemConfig.create({
        data: {
          id: nextSnowflakeId(),
          configKey: ANNOUNCEMENT_CONFIG_KEY,
          configValue: value as unknown as Prisma.InputJsonValue,
          description: 'Site announcement & help modal content',
          updatedBy: adminUserId ?? null,
          createdAt: now,
          updatedAt: now,
        },
      });
    }

    return value;
  }
}
