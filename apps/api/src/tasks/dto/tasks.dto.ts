import { IsInt, IsObject, IsOptional, IsString, Max, Min, MinLength } from 'class-validator';
import { Type } from 'class-transformer';

export class ListTasksQueryDto {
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
}


export class CreateTaskQuoteDto {
  @IsString()
  @MinLength(1)
  featureCode!: string;

  @IsString()
  @MinLength(1)
  modelCode!: string;

  @IsOptional()
  @IsObject()
  input?: Record<string, unknown>;
}

export class CreateTaskDto {
  @IsString()
  @MinLength(1)
  featureCode!: string;

  @IsString()
  @MinLength(1)
  modelCode!: string;

  @IsString()
  @MinLength(1)
  quoteId!: string;

  @IsObject()
  input!: Record<string, unknown>;
}
