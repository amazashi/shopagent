import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Min,
  MinLength,
} from 'class-validator';

export class CreateModelDto {
  @IsString()
  @MinLength(1)
  modelCode!: string;

  @IsString()
  @MinLength(1)
  displayName!: string;

  @IsString()
  @MinLength(1)
  provider!: string;

  @IsIn(['image', 'video', 'audio', 'multimodal'])
  modelType!: string;

  @IsString()
  @MinLength(1)
  providerModelCode!: string;

  @IsOptional()
  @IsIn(['active', 'inactive'])
  status?: string;

  @IsOptional()
  @IsBoolean()
  nsfwAllowed?: boolean;
}

export class UpdateModelDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  displayName?: string;

  @IsOptional()
  @IsIn(['active', 'inactive'])
  status?: string;

  @IsOptional()
  @IsBoolean()
  nsfwAllowed?: boolean;
}

export class CreatePricingRuleDto {
  @IsOptional()
  @IsString()
  capability?: string;

  @IsOptional()
  @IsString()
  resolution?: string;

  @IsOptional()
  @IsString()
  aspectRatio?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  durationSeconds?: number;

  @IsInt()
  @Min(0)
  basePoints!: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  priority?: number;
}

export class UpdatePricingRuleDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  basePoints?: number;

  @IsOptional()
  @IsIn(['active', 'inactive'])
  status?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  priority?: number;
}

export class UpdateFeaturePricingDto {
  @IsInt()
  @Min(0)
  points!: number;
}
