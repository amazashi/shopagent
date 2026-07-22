import { IsIn, IsInt, IsOptional, IsString, Min, MinLength } from 'class-validator';
import type { UploadPurpose } from '../../storage/storage.types';

export class UploadUrlDto {
  @IsString()
  @MinLength(1)
  fileName!: string;

  @IsString()
  @MinLength(1)
  mimeType!: string;

  @IsInt()
  @Min(1)
  size!: number;

  @IsIn(['product', 'avatar', 'reference', 'audio', 'video'])
  purpose!: UploadPurpose;
}

export class CompleteUploadDto {
  @IsString()
  @MinLength(1)
  assetId!: string;

  @IsOptional()
  @IsString()
  etag?: string;
}
