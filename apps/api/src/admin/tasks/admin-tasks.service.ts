import { Injectable } from '@nestjs/common';
import { Prisma } from '@shopagent/database';
import { PrismaService } from '../../database/prisma.service';
import { BusinessException } from '../../common/business.exception';
import type { AdminTasksQueryDto } from './dto/admin-tasks.dto';

@Injectable()
export class AdminTasksService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: AdminTasksQueryDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const where: Prisma.GenerationTaskWhereInput = {};
    if (query.status) where.status = query.status;
    if (query.userId) where.userId = BigInt(query.userId);
    if (query.featureCode) {
      where.featureSnapshot = {
        path: '$.featureCode',
        equals: query.featureCode,
      };
    }
    if (query.from || query.to) {
      where.createdAt = {};
      if (query.from) where.createdAt.gte = new Date(query.from);
      if (query.to) where.createdAt.lte = new Date(query.to);
    }

    const [total, tasks] = await Promise.all([
      this.prisma.generationTask.count({ where }),
      this.prisma.generationTask.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    const modelIds = [
      ...new Set(
        tasks
          .map((t) => t.selectedModelId)
          .filter((id): id is bigint => id != null)
          .map((id) => id.toString()),
      ),
    ].map((id) => BigInt(id));
    const models = modelIds.length
      ? await this.prisma.aiModel.findMany({ where: { id: { in: modelIds } } })
      : [];
    const modelMap = new Map(models.map((m) => [m.id.toString(), m]));

    const userIds = [...new Set(tasks.map((t) => t.userId.toString()))].map((id) => BigInt(id));
    const users = userIds.length
      ? await this.prisma.user.findMany({ where: { id: { in: userIds } } })
      : [];
    const userMap = new Map(users.map((u) => [u.id.toString(), u]));

    return {
      items: tasks.map((task) => this.serialize(task, modelMap, userMap)),
      total,
      page,
      pageSize,
    };
  }

  async getOne(taskId: string) {
    const id = this.parseTaskId(taskId);
    const task = await this.prisma.generationTask.findUnique({ where: { id } });
    if (!task) throw new BusinessException('TASK_NOT_FOUND', '任务不存在', 404);

    const model = task.selectedModelId
      ? await this.prisma.aiModel.findUnique({ where: { id: task.selectedModelId } })
      : null;
    const user = await this.prisma.user.findUnique({ where: { id: task.userId } });
    const modelMap = new Map(model ? [[model.id.toString(), model]] : []);
    const userMap = new Map(user ? [[user.id.toString(), user]] : []);

    return {
      ...this.serialize(task, modelMap, userMap),
      inputData: task.inputData,
      outputData: task.outputData,
      pricingSnapshot: task.pricingSnapshot,
      featureSnapshot: task.featureSnapshot,
    };
  }

  private parseTaskId(taskId: string): bigint {
    const raw = taskId.startsWith('task_') ? taskId.slice(5) : taskId;
    if (!/^\d+$/.test(raw)) {
      throw new BusinessException('VALIDATION_ERROR', 'invalid task id', 400);
    }
    return BigInt(raw);
  }

  private serialize(
    task: {
      id: bigint;
      taskNo: string;
      userId: bigint;
      selectedModelId: bigint | null;
      title: string | null;
      status: string;
      settlementStatus: string;
      progress: number;
      estimatedPoints: bigint;
      frozenPoints: bigint;
      consumedPoints: bigint;
      errorCode: string | null;
      errorMessage: string | null;
      featureSnapshot: unknown;
      startedAt: Date | null;
      finishedAt: Date | null;
      createdAt: Date;
      updatedAt: Date;
    },
    modelMap: Map<string, { modelCode: string; displayName: string }>,
    userMap: Map<string, { email: string; publicId: string }>,
  ) {
    const featureSnapshot = (task.featureSnapshot ?? {}) as {
      featureCode?: string;
      modelCode?: string;
    };
    const model = task.selectedModelId
      ? modelMap.get(task.selectedModelId.toString())
      : undefined;
    const user = userMap.get(task.userId.toString());
    return {
      id: `task_${task.id.toString()}`,
      taskNo: task.taskNo,
      userId: task.userId.toString(),
      userEmail: user?.email ?? null,
      userPublicId: user?.publicId ?? null,
      featureCode: featureSnapshot.featureCode ?? null,
      modelCode: featureSnapshot.modelCode ?? model?.modelCode ?? null,
      modelDisplayName: model?.displayName ?? null,
      title: task.title,
      status: task.status,
      settlementStatus: task.settlementStatus,
      progress: task.progress,
      estimatedPoints: Number(task.estimatedPoints),
      frozenPoints: Number(task.frozenPoints),
      consumedPoints: Number(task.consumedPoints),
      errorCode: task.errorCode,
      errorMessage: task.errorMessage,
      startedAt: task.startedAt?.toISOString() ?? null,
      finishedAt: task.finishedAt?.toISOString() ?? null,
      createdAt: task.createdAt.toISOString(),
      updatedAt: task.updatedAt.toISOString(),
    };
  }
}
