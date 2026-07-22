import 'reflect-metadata';
import { ValidationPipe, RequestMethod } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { loadRuntimeEnv } from './config/runtime-env';

async function bootstrap() {
  loadRuntimeEnv();
  const { AppModule } = await import('./app.module');
  const app = await NestFactory.create(AppModule);
  const prefix = process.env.API_GLOBAL_PREFIX ?? 'v1';
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );
  app.setGlobalPrefix(prefix, {
    exclude: [
      { path: 'health', method: RequestMethod.GET },
      { path: 'health/ready', method: RequestMethod.GET },
      { path: 'admin/auth/login', method: RequestMethod.POST },
      { path: 'admin/me', method: RequestMethod.GET },
      { path: 'admin/ping', method: RequestMethod.GET },
      { path: 'admin/models', method: RequestMethod.GET },
      { path: 'admin/models', method: RequestMethod.POST },
      { path: 'admin/models/{*path}', method: RequestMethod.ALL },
      { path: 'admin/users', method: RequestMethod.GET },
      { path: 'admin/users/{*path}', method: RequestMethod.ALL },
      { path: 'admin/points/{*path}', method: RequestMethod.ALL },
      { path: 'admin/tasks', method: RequestMethod.GET },
      { path: 'admin/tasks/{*path}', method: RequestMethod.ALL },
      { path: 'admin/invitation-codes', method: RequestMethod.GET },
      { path: 'admin/invitation-codes', method: RequestMethod.POST },
      { path: 'admin/invitation-codes/{*path}', method: RequestMethod.ALL },
      { path: 'admin/audit-logs', method: RequestMethod.GET },
      { path: 'admin/point-transactions', method: RequestMethod.GET },
      { path: 'admin/provider-metrics', method: RequestMethod.GET },
      { path: 'admin/stats/summary', method: RequestMethod.GET },
      { path: 'admin/announcement', method: RequestMethod.GET },
      { path: 'admin/announcement', method: RequestMethod.PATCH },
      { path: 'admin/explore', method: RequestMethod.GET },
      { path: 'admin/explore', method: RequestMethod.POST },
      { path: 'admin/explore', method: RequestMethod.PATCH },
      { path: 'admin/explore', method: RequestMethod.DELETE },
      { path: 'admin/explore/{*path}', method: RequestMethod.ALL },
    ],
  });

  const port = Number(process.env.PORT ?? 5321);
  await app.listen(port);
  console.log(`ShopAgent API listening on http://localhost:${port} (prefix /${prefix})`);
}

void bootstrap();
