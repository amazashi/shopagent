import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@shopagent/database';

async function connectWithRetry(client: PrismaClient, attempts = 30, delayMs = 2000) {
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      await client.$connect();
      return;
    } catch (error) {
      if (attempt === attempts) throw error;
      console.warn(`Prisma connect attempt ${attempt}/${attempts} failed, retrying...`);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor() {
    super({ datasourceUrl: process.env.DATABASE_URL });
  }

  async onModuleInit() {
    await connectWithRetry(this);
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
