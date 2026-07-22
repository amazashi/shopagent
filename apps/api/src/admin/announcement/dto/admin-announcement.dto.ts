import { IsBoolean, IsOptional, IsString, MinLength } from 'class-validator';

export class UpdateAnnouncementDto {
  @IsString()
  @MinLength(1)
  titleZh!: string;

  @IsString()
  @MinLength(1)
  titleEn!: string;

  @IsString()
  @MinLength(1)
  bodyZh!: string;

  @IsString()
  @MinLength(1)
  bodyEn!: string;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  /** When true, bump version so clients auto-open the modal again. Default true. */
  @IsOptional()
  @IsBoolean()
  bumpVersion?: boolean;
}
