import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { AdminJwtAuthGuard, AdminRoleGuard } from '../auth/admin-auth.guard';
import { AdminTasksService } from './admin-tasks.service';
import { AdminTasksQueryDto } from './dto/admin-tasks.dto';

@Controller('admin/tasks')
@UseGuards(AdminJwtAuthGuard, AdminRoleGuard)
export class AdminTasksController {
  constructor(private readonly tasks: AdminTasksService) {}

  @Get()
  list(@Query() query: AdminTasksQueryDto) {
    return this.tasks.list(query);
  }

  @Get(':taskId')
  getOne(@Param('taskId') taskId: string) {
    return this.tasks.getOne(taskId);
  }
}
