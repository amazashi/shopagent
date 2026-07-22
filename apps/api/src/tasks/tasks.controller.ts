import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { TasksService } from './tasks.service';
import { UserJwtAuthGuard } from '../auth/user-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import type { UserPrincipal } from '../auth/auth.types';
import { CreateTaskDto, CreateTaskQuoteDto, ListTasksQueryDto } from './dto/tasks.dto';
import { createRequestId } from '../common/request-id.util';

@Controller('tasks')
@UseGuards(UserJwtAuthGuard)
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @Post('quote')
  @HttpCode(200)
  quote(@CurrentUser() user: UserPrincipal, @Body() dto: CreateTaskQuoteDto) {
    return this.tasks.createQuote(user, dto);
  }

  @Get()
  list(@CurrentUser() user: UserPrincipal, @Query() query: ListTasksQueryDto) {
    return this.tasks.listTasks(user, query.page ?? 1, query.pageSize ?? 20);
  }

  @Post()
  @HttpCode(201)
  create(
    @CurrentUser() user: UserPrincipal,
    @Body() dto: CreateTaskDto,
    @Headers('x-request-id') requestId?: string,
    @Headers('x-idempotency-key') idempotencyKey?: string,
  ) {
    return this.tasks.createTask(
      user,
      dto,
      createRequestId(requestId),
      idempotencyKey,
    );
  }

  @Post(':taskId/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() user: UserPrincipal, @Param('taskId') taskId: string) {
    return this.tasks.cancelTask(user, taskId);
  }

  @Post(':taskId/retry')
  @HttpCode(200)
  retry(
    @CurrentUser() user: UserPrincipal,
    @Param('taskId') taskId: string,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.tasks.retryTask(user, taskId, createRequestId(requestId));
  }

  @Get(':taskId/steps')
  listSteps(@CurrentUser() user: UserPrincipal, @Param('taskId') taskId: string) {
    return this.tasks.listTaskSteps(user, taskId);
  }

  @Get(':taskId')
  getOne(@CurrentUser() user: UserPrincipal, @Param('taskId') taskId: string) {
    return this.tasks.getTask(user, taskId);
  }
}
