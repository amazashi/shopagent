import { Module } from '@nestjs/common';
import { ContentController } from './content.controller';
import { ContentService } from './content.service';
import { HiflyCatalogService } from './hifly-catalog.service';
import { AuthModule } from '../auth/auth.module';
import { StorageModule } from '../storage/storage.module';

@Module({
  imports: [AuthModule, StorageModule],
  controllers: [ContentController],
  providers: [ContentService, HiflyCatalogService],
  exports: [ContentService, HiflyCatalogService],
})
export class ContentModule {}
