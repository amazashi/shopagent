import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { LocalStorageProvider, OssStorageProvider } from './storage.providers';
import { STORAGE_PROVIDER } from './storage.types';
import type { StorageProvider } from './storage.types';

@Module({
  imports: [ConfigModule],
  providers: [
    LocalStorageProvider,
    OssStorageProvider,
    {
      provide: STORAGE_PROVIDER,
      inject: [ConfigService, LocalStorageProvider, OssStorageProvider],
      useFactory: (
        config: ConfigService,
        local: LocalStorageProvider,
        oss: OssStorageProvider,
      ): StorageProvider => {
        const provider = config.get<string>('STORAGE_PROVIDER', 'local');
        return provider === 'oss' ? oss : local;
      },
    },
  ],
  exports: [STORAGE_PROVIDER, LocalStorageProvider, OssStorageProvider],
})
export class StorageModule {}
