import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class AdminUsersQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number = 20;

  @IsOptional()
  @IsString()
  q?: string;

  @IsOptional()
  @IsString()
  status?: string;
}

export class AdminUpdateUserDto {
  @IsOptional()
  @IsIn(['active', 'disabled', 'banned'])
  status?: string;

  @IsOptional()
  @IsBoolean()
  shareProgramEnabled?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  nickname?: string;
}
