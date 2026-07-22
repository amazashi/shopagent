import { HttpStatus } from '@nestjs/common';
import { BusinessException } from '../common/business.exception';
import type { UploadPurpose } from '../storage/storage.types';

type PurposeRule = {
  mimes: string[];
  maxBytes: number;
  maxCount: number;
};

const RULES: Record<UploadPurpose, PurposeRule> = {
  product: {
    mimes: ['image/png', 'image/jpeg'],
    maxBytes: 10 * 1024 * 1024,
    maxCount: 10,
  },
  reference: {
    mimes: ['image/png', 'image/jpeg'],
    maxBytes: 10 * 1024 * 1024,
    maxCount: 10,
  },
  video: {
    mimes: ['video/mp4', 'video/quicktime', 'video/x-m4v'],
    maxBytes: 1024 * 1024 * 1024,
    maxCount: 1,
  },
  audio: {
    mimes: ['audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/x-wav'],
    maxBytes: 20 * 1024 * 1024,
    maxCount: 1,
  },
  explore: {
    mimes: ['image/png', 'image/jpeg', 'image/webp', 'video/mp4', 'video/quicktime', 'video/webm'],
    maxBytes: 1024 * 1024 * 1024,
    maxCount: 1,
  },
  avatar: {
    mimes: ['video/mp4', 'video/quicktime', 'image/png', 'image/jpeg'],
    maxBytes: 512 * 1024 * 1024,
    maxCount: 20,
  },
};

const PREVIEW_PLACEHOLDER: Record<UploadPurpose, string> = {
  product: 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=400&h=400&fit=crop',
  reference: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=400&h=400&fit=crop',
  avatar: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=400&h=600&fit=crop',
  audio: 'https://images.unsplash.com/photo-1478737270239-2f02ca77fc88?w=400&h=400&fit=crop',
  video: 'https://images.unsplash.com/photo-1565008576549-57569a49371d?w=400&h=600&fit=crop',
  explore: 'https://images.unsplash.com/photo-1565008576549-57569a49371d?w=400&h=600&fit=crop',
};

export function validateUpload(
  purpose: UploadPurpose,
  mimeType: string,
  size: number,
  currentCount = 0,
) {
  const rule = RULES[purpose];
  if (!rule) {
    throw new BusinessException('VALIDATION_ERROR', `Unsupported purpose: ${purpose}`);
  }
  if (!rule.mimes.includes(mimeType)) {
    throw new BusinessException(
      'VALIDATION_ERROR',
      `MIME ${mimeType} not allowed for purpose ${purpose}`,
    );
  }
  if (size > rule.maxBytes) {
    throw new BusinessException('VALIDATION_ERROR', 'File size exceeds limit', HttpStatus.PAYLOAD_TOO_LARGE);
  }
  if (currentCount >= rule.maxCount) {
    throw new BusinessException('VALIDATION_ERROR', 'Too many files for this purpose');
  }
}

export function purposeToKind(purpose: UploadPurpose): 'avatar' | 'voice' | 'image' | 'video' | 'audio' {
  if (purpose === 'avatar') return 'avatar';
  if (purpose === 'audio') return 'voice';
  if (purpose === 'video') return 'video';
  if (purpose === 'explore') return 'video';
  return 'image';
}

export function purposeToMediaType(purpose: UploadPurpose): string {
  if (purpose === 'audio') return 'audio';
  if (purpose === 'video' || purpose === 'avatar') return 'video';
  if (purpose === 'explore') return 'video';
  return 'image';
}

export function parsePurposeFromObjectKey(objectKey: string): UploadPurpose {
  const purpose = objectKey.split('/')[0] as UploadPurpose;
  return purpose;
}

export function previewPlaceholder(purpose: UploadPurpose) {
  return PREVIEW_PLACEHOLDER[purpose] ?? PREVIEW_PLACEHOLDER.product;
}

export function toAssetPublicId(id: bigint): string {
  return `asset_${id.toString()}`;
}

export function parseAssetPublicId(publicId: string): bigint | null {
  if (!publicId.startsWith('asset_')) return null;
  try {
    return BigInt(publicId.slice('asset_'.length));
  } catch {
    return null;
  }
}
