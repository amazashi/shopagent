import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { HealthService } from './health.service';

@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  liveness() {
    return {
      status: 'ok',
      service: 'shopagent-api',
      timestamp: new Date().toISOString(),
    };
  }

  @Get('ready')
  async readiness() {
    const report = await this.healthService.checkReadiness();
    if (!report.ok) {
      throw new ServiceUnavailableException(report);
    }
    return report;
  }
}
