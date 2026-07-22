import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export type HiflyLibraryItem = {
  id: string;
  name: string;
  kind: 'avatar' | 'voice';
  purpose: string;
  previewUrl?: string;
  status: 'ready';
  scope: 'public';
  gradient?: string;
};

type HiflyListResponse = {
  code?: number;
  message?: string;
  data?: Array<Record<string, unknown>>;
};

type CacheEntry = {
  expiresAt: number;
  items: HiflyLibraryItem[];
};

const DEFAULT_AVATAR_PLACEHOLDER =
  'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=400&h=600&fit=crop';
const VOICE_GRADIENTS = [
  'linear-gradient(135deg, #5f72bd, #9b23ea)',
  'linear-gradient(135deg, #11998e, #38ef7d)',
  'linear-gradient(135deg, #ee0979, #ff6a00)',
  'linear-gradient(135deg, #4568dc, #b06ab3)',
];

@Injectable()
export class HiflyCatalogService {
  private readonly cache = new Map<'avatar' | 'voice', CacheEntry>();

  constructor(private readonly config: ConfigService) {}

  async listPublic(kind: 'avatar' | 'voice'): Promise<HiflyLibraryItem[]> {
    const apiKey = this.config.get<string>('HIFLY_API_KEY', '').trim();
    if (!apiKey) return [];

    const cached = this.cache.get(kind);
    if (cached && cached.expiresAt > Date.now()) return cached.items;

    const baseUrl = this.config
      .get<string>('HIFLY_BASE_URL', 'https://hfw-api.hifly.cc')
      .replace(/\/$/, '');
    const size = Math.min(
      kind === 'voice' ? 300 : 100,
      Math.max(1, Number(this.config.get<string>('HIFLY_CATALOG_PAGE_SIZE', '100'))),
    );
    const query = new URLSearchParams({ page: '1', size: String(size), kind: '2' });

    try {
      const response = await fetch(`${baseUrl}/api/v2/hifly/${kind}/list?${query}`, {
        headers: {
          authorization: `Bearer ${apiKey}`,
          accept: 'application/json',
        },
        signal: AbortSignal.timeout(
          Number(this.config.get<string>('HIFLY_HTTP_TIMEOUT_MS', '60000')),
        ),
      });
      const payload = (await response.json()) as HiflyListResponse;
      if (!response.ok || payload.code !== 0 || !Array.isArray(payload.data)) {
        throw new Error(payload.message || `HTTP ${response.status}`);
      }

      const avatarPlaceholder = this.config.get<string>(
        'HIFLY_PUBLIC_AVATAR_PLACEHOLDER_URL',
        DEFAULT_AVATAR_PLACEHOLDER,
      );
      const items = payload.data.flatMap((item, index): HiflyLibraryItem[] => {
        const remoteId = String(item[kind] ?? '').trim();
        if (!remoteId) return [];
        return [
          {
            id: `hifly-${kind}:${remoteId}`,
            name: String(item.title ?? `${kind} ${index + 1}`),
            kind,
            purpose: `hifly_${kind}`,
            previewUrl: kind === 'avatar' ? avatarPlaceholder : undefined,
            status: 'ready',
            scope: 'public',
            gradient: kind === 'voice' ? VOICE_GRADIENTS[index % VOICE_GRADIENTS.length] : undefined,
          },
        ];
      });
      this.cache.set(kind, {
        items,
        expiresAt:
          Date.now() +
          Number(this.config.get<string>('HIFLY_CATALOG_CACHE_TTL_MS', '300000')),
      });
      return items;
    } catch (error) {
      console.warn(
        `[hifly-catalog] failed to list public ${kind}s: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return [];
    }
  }
}
