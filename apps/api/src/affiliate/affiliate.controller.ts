import { Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { AffiliateService } from './affiliate.service';
import { UserJwtAuthGuard } from '../auth/user-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import type { UserPrincipal } from '../auth/auth.types';

@Controller('affiliate')
@UseGuards(UserJwtAuthGuard)
export class AffiliateController {
  constructor(private readonly affiliate: AffiliateService) {}

  @Get('summary')
  getSummary(@CurrentUser() user: UserPrincipal) {
    return this.affiliate.getSummary(user);
  }

  @Post('share-code')
  @HttpCode(200)
  getShareCode(@CurrentUser() user: UserPrincipal) {
    return this.affiliate.getShareCode(user);
  }

  @Post('withdraw')
  @HttpCode(200)
  requestWithdraw(@CurrentUser() user: UserPrincipal) {
    return this.affiliate.requestWithdraw(user);
  }
}
