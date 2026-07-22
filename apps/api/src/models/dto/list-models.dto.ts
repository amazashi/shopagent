import { IsNotEmpty, IsString } from 'class-validator';

export class ListModelsQueryDto {
  @IsString()
  @IsNotEmpty()
  featureCode!: string;
}
