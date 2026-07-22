import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AssetsService } from './assets.service';
import { UserJwtAuthGuard } from '../auth/user-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import type { UserPrincipal } from '../auth/auth.types';
import { CompleteUploadDto, UploadUrlDto } from './dto/assets.dto';

@Controller('assets')
@UseGuards(UserJwtAuthGuard)
export class AssetsController {
  constructor(private readonly assets: AssetsService) {}

  @Get()
  list(
    @CurrentUser() user: UserPrincipal,
    @Query('kind') kind?: string,
    @Query('purpose') purpose?: string,
    @Query('scope') scope?: string,
  ) {
    return this.assets.list(user, { kind, purpose, scope });
  }

  @Post('upload-url')
  @HttpCode(200)
  createUploadUrl(@CurrentUser() user: UserPrincipal, @Body() dto: UploadUrlDto) {
    return this.assets.createUploadUrl(user, dto);
  }

  @Post('complete')
  @HttpCode(200)
  complete(@CurrentUser() user: UserPrincipal, @Body() dto: CompleteUploadDto) {
    return this.assets.completeUpload(user, dto);
  }

  @Get(':assetId/preview')
  async preview(@Param('assetId') assetId: string) {
    const record = await this.assets.getPreviewUrl(assetId);
    if (!record?.url) {
      return { previewUrl: null };
    }
    return { previewUrl: record.url };
  }

  @Get(':assetId')
  getOne(@CurrentUser() user: UserPrincipal, @Param('assetId') assetId: string) {
    return this.assets.getAsset(user, assetId);
  }

  @Delete(':assetId')
  @HttpCode(200)
  remove(@CurrentUser() user: UserPrincipal, @Param('assetId') assetId: string) {
    return this.assets.deleteAsset(user, assetId);
  }
}
