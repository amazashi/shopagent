import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AdminJwtAuthGuard, AdminRoleGuard } from '../auth/admin-auth.guard';
import { AdminOpsService } from './admin-ops.service';
import { WorkerRuntimeService } from './worker-runtime.service';
import {
  AdminAuditQueryDto,
  AdminPointTxQueryDto,
  AdminProviderMetricsQueryDto,
} from './dto/admin-ops.dto';

@Controller('admin')
@UseGuards(AdminJwtAuthGuard, AdminRoleGuard)
export class AdminOpsController {
  constructor(private readonly ops: AdminOpsService, private readonly workerRuntime: WorkerRuntimeService) {}

  @Get('stats/summary')
  summary() {
    return this.ops.summary();
  }

  @Get('audit-logs')
  auditLogs(@Query() query: AdminAuditQueryDto) {
    return this.ops.listAuditLogs(query);
  }

  @Get('point-transactions')
  pointTransactions(@Query() query: AdminPointTxQueryDto) {
    return this.ops.listPointTransactions(query);
  }

  @Get('provider-metrics')
  providerMetrics(@Query() query: AdminProviderMetricsQueryDto) {
    return this.ops.providerMetrics(query);
  }

  @Get('worker-runtime')
  workerRuntimeStatus() {
    return this.workerRuntime.status();
  }
}
