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
import { ContentService } from './content.service';
import { UserJwtAuthGuard } from '../auth/user-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import type { UserPrincipal } from '../auth/auth.types';
import { AddGalleryItemDto } from './dto/gallery.dto';

@Controller('content')
export class ContentController {
  constructor(private readonly content: ContentService) {}

  @Get('announcement')
  getAnnouncement() {
    return this.content.getAnnouncement();
  }

  @Get('explore')
  getExplore() {
    return this.content.getExplore();
  }

  @Get('hub')
  getHub(@Query('category') category?: string) {
    return this.content.getHub(category);
  }

  @Get('subtitle-style')
  getSubtitleStyle() {
    return this.content.getSubtitleStyle();
  }

  @Get('voice-presets')
  @UseGuards(UserJwtAuthGuard)
  getVoicePresets() {
    return this.content.getVoicePresets();
  }

  @Get('gallery')
  @UseGuards(UserJwtAuthGuard)
  getGallery(
    @CurrentUser() user: UserPrincipal,
    @Query('category') category?: string,
  ) {
    return this.content.getGallery(user, category);
  }

  @Post('gallery')
  @UseGuards(UserJwtAuthGuard)
  addGalleryItem(
    @CurrentUser() user: UserPrincipal,
    @Body() dto: AddGalleryItemDto,
  ) {
    return this.content.addGalleryItem(user, dto);
  }

  @Delete('gallery/:galleryItemId')
  @UseGuards(UserJwtAuthGuard)
  @HttpCode(200)
  deleteGalleryItem(
    @CurrentUser() user: UserPrincipal,
    @Param('galleryItemId') galleryItemId: string,
  ) {
    return this.content.deleteGalleryItem(user, galleryItemId);
  }
}
