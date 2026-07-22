import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { WorksService } from './works.service';
import { UserJwtAuthGuard } from '../auth/user-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import type { UserPrincipal } from '../auth/auth.types';
import { ListWorksQueryDto } from './dto/works.dto';

@Controller('works')
@UseGuards(UserJwtAuthGuard)
export class WorksController {
  constructor(private readonly works: WorksService) {}

  @Get()
  list(@CurrentUser() user: UserPrincipal, @Query() query: ListWorksQueryDto) {
    return this.works.list(user, query.page ?? 1, query.pageSize ?? 20);
  }

  @Get(':workId')
  getOne(@CurrentUser() user: UserPrincipal, @Param('workId') workId: string) {
    return this.works.getById(user, workId);
  }
}
