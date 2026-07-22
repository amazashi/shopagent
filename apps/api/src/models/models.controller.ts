import { Controller, Get, Param, Query } from '@nestjs/common';
import { ModelsService } from './models.service';
import { ListModelsQueryDto } from './dto/list-models.dto';

@Controller('models')
export class ModelsController {
  constructor(private readonly models: ModelsService) {}

  @Get()
  list(@Query() query: ListModelsQueryDto) {
    return this.models.listByFeature(query.featureCode);
  }

  @Get(':modelId/capability')
  getCapability(@Param('modelId') modelId: string) {
    return this.models.getCapability(modelId);
  }
}
