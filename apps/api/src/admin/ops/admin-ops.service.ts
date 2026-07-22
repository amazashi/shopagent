import { Injectable } from '@nestjs/common';
import { Prisma } from '@shopagent/database';
import { PrismaService } from '../../database/prisma.service';
import type {
  AdminAuditQueryDto,
  AdminPointTxQueryDto,
  AdminProviderMetricsQueryDto,
} from './dto/admin-ops.dto';
import { evaluateProviderAlerts } from './provider-alerts';

@Injectable()
export class AdminOpsService {
  constructor(private readonly prisma: PrismaService) {}

  async listAuditLogs(query: AdminAuditQueryDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const where: Prisma.AuditLogWhereInput = {};
    if (query.module) where.module = query.module;
    if (query.adminUserId) where.adminUserId = BigInt(query.adminUserId);
    if (query.from || query.to) {
      where.createdAt = {};
      if (query.from) where.createdAt.gte = new Date(query.from);
      if (query.to) where.createdAt.lte = new Date(query.to);
    }

    const [total, items] = await Promise.all([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return {
      items: items.map((item) => ({
        id: item.id.toString(),
        adminUserId: item.adminUserId.toString(),
        module: item.module,
        action: item.action,
        targetType: item.targetType,
        targetId: item.targetId?.toString() ?? null,
        reason: item.reason,
        beforeData: item.beforeData,
        afterData: item.afterData,
        ip: item.ip,
        createdAt: item.createdAt.toISOString(),
      })),
      total,
      page,
      pageSize,
    };
  }

  async listPointTransactions(query: AdminPointTxQueryDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const where: Prisma.PointTransactionWhereInput = {};
    if (query.userId) where.userId = BigInt(query.userId);
    if (query.type) where.type = query.type;
    if (query.from || query.to) {
      where.createdAt = {};
      if (query.from) where.createdAt.gte = new Date(query.from);
      if (query.to) where.createdAt.lte = new Date(query.to);
    }

    const [total, items] = await Promise.all([
      this.prisma.pointTransaction.count({ where }),
      this.prisma.pointTransaction.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return {
      items: items.map((tx) => ({
        id: tx.id.toString(),
        userId: tx.userId.toString(),
        transactionNo: tx.transactionNo,
        type: tx.type,
        changeAvailable: Number(tx.changeAvailable),
        changeFrozen: Number(tx.changeFrozen),
        balanceAvailable: Number(tx.balanceAvailable),
        balanceFrozen: Number(tx.balanceFrozen),
        relatedType: tx.relatedType,
        relatedId: tx.relatedId?.toString() ?? null,
        remark: tx.remark,
        operatorUserId: tx.operatorUserId?.toString() ?? null,
        createdAt: tx.createdAt.toISOString(),
      })),
      total,
      page,
      pageSize,
    };
  }

  async summary() {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const last24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const [usersTotal, tasksToday, tasksFailed24h, grantsToday] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.generationTask.count({ where: { createdAt: { gte: startOfDay } } }),
      this.prisma.generationTask.count({
        where: { status: 'failed', createdAt: { gte: last24h } },
      }),
      this.prisma.pointTransaction.count({
        where: {
          type: 'admin_adjust',
          changeAvailable: { gt: 0 },
          createdAt: { gte: startOfDay },
        },
      }),
    ]);

    return {
      usersTotal,
      tasksToday,
      tasksFailed24h,
      pointsGrantOpsToday: grantsToday,
    };
  }

  async providerMetrics(query: AdminProviderMetricsQueryDto) {
    const hours = query.hours ?? 24;
    const to = new Date();
    const from = new Date(to.getTime() - hours * 60 * 60 * 1000);
    const where: Prisma.ProviderCallLogWhereInput = {
      createdAt: { gte: from, lte: to },
    };
    if (query.provider) where.provider = query.provider;
    if (query.operation) where.operation = query.operation;

    const [groups, samples, recentFailures] = await Promise.all([
      this.prisma.providerCallLog.groupBy({
        by: ['provider', 'operation', 'status'],
        where,
        _count: { _all: true },
        _avg: { latencyMs: true },
        _max: { latencyMs: true },
      }),
      this.prisma.providerCallLog.findMany({
        where,
        select: {
          operation: true,
          latencyMs: true,
          httpStatus: true,
          errorCode: true,
          requestSummary: true,
        },
        orderBy: { createdAt: 'desc' },
        take: 10_000,
      }),
      this.prisma.providerCallLog.findMany({
        where: {
          ...where,
          OR: [{ status: { in: ['failed', 'error'] } }, { errorCode: { not: null } }],
        },
        select: {
          id: true,
          taskStepId: true,
          provider: true,
          operation: true,
          requestId: true,
          providerTaskId: true,
          attemptNo: true,
          status: true,
          latencyMs: true,
          errorCode: true,
          errorMessage: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
    ]);

    const aggregate = new Map<
      string,
      {
        provider: string;
        operation: string;
        calls: number;
        succeeded: number;
        failed: number;
        weightedLatency: number;
        latencySamples: number;
        maxLatencyMs: number;
      }
    >();
    let totalCalls = 0;
    let totalSucceeded = 0;
    let totalFailed = 0;
    let alertSucceeded = 0;
    let alertFailed = 0;

    for (const group of groups) {
      const count = group._count._all;
      const key = `${group.provider}\u0000${group.operation}`;
      const item = aggregate.get(key) ?? {
        provider: group.provider,
        operation: group.operation,
        calls: 0,
        succeeded: 0,
        failed: 0,
        weightedLatency: 0,
        latencySamples: 0,
        maxLatencyMs: 0,
      };
      item.calls += count;
      totalCalls += count;
      if (group.status === 'succeeded') {
        item.succeeded += count;
        totalSucceeded += count;
        if (group.operation !== 'http') alertSucceeded += count;
      }
      if (['failed', 'error'].includes(group.status)) {
        item.failed += count;
        totalFailed += count;
        if (group.operation !== 'http') alertFailed += count;
      }
      if (group._avg.latencyMs != null) {
        item.weightedLatency += group._avg.latencyMs * count;
        item.latencySamples += count;
      }
      item.maxLatencyMs = Math.max(item.maxLatencyMs, group._max.latencyMs ?? 0);
      aggregate.set(key, item);
    }

    const latencyValues = samples
      .map((item) => item.latencyMs)
      .filter((value): value is number => value != null)
      .sort((a, b) => a - b);
    const percentile = (ratio: number) => {
      if (latencyValues.length === 0) return null;
      return latencyValues[Math.min(latencyValues.length - 1, Math.ceil(latencyValues.length * ratio) - 1)];
    };
    const avgLatencyMs = latencyValues.length
      ? Math.round(latencyValues.reduce((sum, value) => sum + value, 0) / latencyValues.length)
      : null;
    const totalTerminalCalls = totalSucceeded + totalFailed;
    const p95LatencyMs = percentile(0.95);
    const httpSamples = samples.filter((item) => item.operation === 'http');
    const transientErrors = httpSamples.filter(
      (item) =>
        item.httpStatus === 429 ||
        (item.httpStatus != null && item.httpStatus >= 500) ||
        ['NETWORK_ERROR', 'PROVIDER_TIMEOUT', 'PROVIDER_UNAVAILABLE'].includes(
          item.errorCode ?? '',
        ),
    ).length;
    const distributedDegradedCalls = samples.filter((item) => {
      const summary = item.requestSummary;
      if (!summary || typeof summary !== 'object' || Array.isArray(summary)) return false;
      const record = summary as Record<string, unknown>;
      return (
        record.distributedConcurrencyEnabled === true &&
        record.distributedConcurrencyAcquired === false
      );
    }).length;
    const alerts = evaluateProviderAlerts({
      terminalCalls: alertSucceeded + alertFailed,
      failedCalls: alertFailed,
      p95LatencyMs,
      latencySampleSize: latencyValues.length,
      httpAttempts: httpSamples.length,
      transientErrors,
      distributedDegradedCalls,
    });

    return {
      window: { hours, from: from.toISOString(), to: to.toISOString() },
      totals: {
        calls: totalCalls,
        succeeded: totalSucceeded,
        failed: totalFailed,
        terminalCalls: totalTerminalCalls,
        nonTerminalResponses: totalCalls - totalTerminalCalls,
        successRate:
          totalTerminalCalls > 0
            ? Number((totalSucceeded / totalTerminalCalls).toFixed(4))
            : null,
        avgLatencyMs,
        p95LatencyMs,
        p99LatencyMs: percentile(0.99),
        latencySampleSize: latencyValues.length,
        latencySampleLimit: 10_000,
      },
      alerts,
      byProviderOperation: [...aggregate.values()]
        .map((item) => ({
          provider: item.provider,
          operation: item.operation,
          calls: item.calls,
          succeeded: item.succeeded,
          failed: item.failed,
          terminalCalls: item.succeeded + item.failed,
          successRate:
            item.succeeded + item.failed > 0
              ? Number((item.succeeded / (item.succeeded + item.failed)).toFixed(4))
              : null,
          avgLatencyMs:
            item.latencySamples > 0
              ? Math.round(item.weightedLatency / item.latencySamples)
              : null,
          maxLatencyMs: item.maxLatencyMs || null,
        }))
        .sort((a, b) => b.calls - a.calls),
      recentFailures: recentFailures.map((item) => ({
        id: item.id.toString(),
        taskStepId: item.taskStepId.toString(),
        provider: item.provider,
        operation: item.operation,
        requestId: item.requestId,
        providerTaskId: item.providerTaskId,
        attemptNo: item.attemptNo,
        status: item.status,
        latencyMs: item.latencyMs,
        errorCode: item.errorCode,
        errorMessage: item.errorMessage,
        createdAt: item.createdAt.toISOString(),
      })),
    };
  }
}
