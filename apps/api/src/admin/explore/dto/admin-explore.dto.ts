import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class AdminExploreQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize = 24;

  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  selected?: boolean;
}

export class UpdateExploreSelectionDto {
  @IsBoolean()
  selected!: boolean;
}

export class CreateExploreUploadDto {
  @IsString()
  @MinLength(1)
  fileName!: string;

  @IsString()
  @IsIn(['image/png', 'image/jpeg', 'image/webp', 'video/mp4', 'video/quicktime', 'video/webm'])
  mimeType!: string;

  @IsInt()
  @Min(1)
  size!: number;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  title?: string;
}

export class CompleteExploreUploadDto {
  @IsOptional()
  @IsString()
  etag?: string;
}
