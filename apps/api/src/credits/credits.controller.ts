import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { CreditsService } from './credits.service';
import { UserJwtAuthGuard } from '../auth/user-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import type { UserPrincipal } from '../auth/auth.types';

@Controller('points')
@UseGuards(UserJwtAuthGuard)
export class CreditsController {
  constructor(private readonly credits: CreditsService) {}

  @Get('account')
  getAccount(@CurrentUser() user: UserPrincipal) {
    return this.credits.getAccount(user);
  }

  @Get('transactions')
  listTransactions(
    @CurrentUser() user: UserPrincipal,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.credits.listTransactions(
      user,
      page ? Number(page) : 1,
      pageSize ? Number(pageSize) : 20,
    );
  }
}
