import { IsIn, IsString, MinLength } from 'class-validator';

export class AddGalleryItemDto {
  @IsString()
  @MinLength(1)
  assetId!: string;

  @IsIn(['role', 'other'])
  category!: 'role' | 'other';
}
