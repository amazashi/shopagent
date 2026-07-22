import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { BusinessException } from '../common/business.exception';
import type { UserPrincipal } from '../auth/auth.types';
import { parseWorkPublicId, toWorkItem } from './works.mapper';

@Injectable()
export class WorksService {
  constructor(private readonly prisma: PrismaService) {}

  async list(user: UserPrincipal, page = 1, pageSize = 20) {
    const skip = (page - 1) * pageSize;
    const where = { userId: user.id, deletedAt: null };

    const [rows, total] = await Promise.all([
      this.prisma.work.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: pageSize,
      }),
      this.prisma.work.count({ where }),
    ]);

    const taskIds = rows.map((row) => row.taskId);
    const tasks =
      taskIds.length > 0
        ? await this.prisma.generationTask.findMany({
            where: { id: { in: taskIds }, userId: user.id },
          })
        : [];
    const taskById = new Map(tasks.map((task) => [task.id.toString(), task]));

    return {
      items: rows.map((work) =>
        toWorkItem(work, taskById.get(work.taskId.toString()) ?? null),
      ),
      total,
    };
  }

  async getById(user: UserPrincipal, workPublicId: string) {
    const workId = parseWorkPublicId(workPublicId);
    if (!workId) {
      throw new BusinessException('VALIDATION_ERROR', '作品不存在', 404);
    }

    const work = await this.prisma.work.findFirst({
      where: { id: workId, userId: user.id, deletedAt: null },
    });
    if (!work) {
      throw new BusinessException('VALIDATION_ERROR', '作品不存在', 404);
    }

    const task = await this.prisma.generationTask.findFirst({
      where: { id: work.taskId, userId: user.id },
    });

    return toWorkItem(work, task);
  }
}
