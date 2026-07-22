import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CreditsController } from './credits.controller';
import { CreditsService } from './credits.service';
import { CreditsLedgerService } from './credits-ledger.service';

@Module({
  imports: [AuthModule],
  controllers: [CreditsController],
  providers: [CreditsService, CreditsLedgerService],
  exports: [CreditsService, CreditsLedgerService],
})
export class CreditsModule {}
