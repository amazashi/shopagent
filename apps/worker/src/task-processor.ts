import { PrismaClient } from '@shopagent/database';
import { nextSnowflakeId } from './id.util';
import type { TaskCreatedEnvelope } from './kafka.constants';
import { WORKER_CONSUMER_NAME } from './kafka.constants';
import { ProviderRunner } from './provider/runner';
import { releaseFrozenPoints } from './credits/ledger';
import { ViralCopyOrchestrator } from './viral-copy/orchestrator';
import { ViralCreateOrchestrator } from './viral-copy/create-orchestrator';
import { ImageSetOrchestrator } from './image-set/orchestrator';
import { TryOnOrchestrator } from './try-on/orchestrator';

export class TaskProcessor {
  private readonly runner: ProviderRunner;
  private readonly viralCopy: ViralCopyOrchestrator;
  private readonly viralCreate: ViralCreateOrchestrator;
  private readonly imageSet: ImageSetOrchestrator;
  private readonly tryOn: TryOnOrchestrator;

  constructor(private readonly prisma: PrismaClient) {
    this.runner = new ProviderRunner(prisma);
    this.viralCopy = new ViralCopyOrchestrator(prisma);
    this.viralCreate = new ViralCreateOrchestrator(prisma);
    this.imageSet = new ImageSetOrchestrator(prisma);
    this.tryOn = new TryOnOrchestrator(prisma);
  }

  async handleCreated(envelope: TaskCreatedEnvelope, topic: string) {
    const claimed = await this.claimEvent(envelope.eventId, topic);
    if (!claimed) return;

    const taskId = BigInt(envelope.data.taskId);
    const task = await this.prisma.generationTask.findUnique({ where: { id: taskId } });
    if (!task) return;

    if (['succeeded', 'failed', 'cancelled'].includes(task.status)) {
      return;
    }

    const featureCode =
      (task.featureSnapshot as { featureCode?: string } | null)?.featureCode ??
      envelope.data.featureCode ??
      'text_to_image';

    const resolveModelCode = async (fallback: string) => {
      const model = task.selectedModelId
        ? await this.prisma.aiModel.findUnique({ where: { id: task.selectedModelId } })
        : null;
      return (
        (task.featureSnapshot as { modelCode?: string } | null)?.modelCode ??
        model?.modelCode ??
        fallback
      );
    };

    if (featureCode === 'viral_copy') {
      const modelCode = await resolveModelCode('wan2.7-t2v');
      console.log(`[worker] viral_copy orchestrator task=${taskId} model=${modelCode}`);
      await this.viralCopy.execute(task, modelCode);
      return;
    }

    if (featureCode === 'viral_create') {
      const modelCode = await resolveModelCode('wan2.7-t2v');
      console.log(`[worker] viral_create orchestrator task=${taskId} model=${modelCode}`);
      await this.viralCreate.execute(task, modelCode);
      return;
    }

    if (featureCode === 'image_set' || featureCode === 'product_image_set') {
      const modelCode = await resolveModelCode('gpt-image-2');
      console.log(`[worker] image_set orchestrator task=${taskId} model=${modelCode}`);
      await this.imageSet.execute(task, modelCode);
      return;
    }

    if (featureCode === 'try_on') {
      const modelCode = await resolveModelCode('gpt-image-2');
      console.log(`[worker] try_on orchestrator task=${taskId} model=${modelCode}`);
      await this.tryOn.execute(task, modelCode);
      return;
    }

    const model = task.selectedModelId
      ? await this.prisma.aiModel.findUnique({ where: { id: task.selectedModelId } })
      : null;
    if (!model) {
      await this.prisma.generationTask.update({
        where: { id: taskId },
        data: {
          status: 'failed',
          errorCode: 'MODEL_NOT_FOUND',
          errorMessage: 'Model not found for task',
          finishedAt: new Date(),
          updatedAt: new Date(),
        },
      });
      await releaseFrozenPoints(this.prisma, taskId);
      return;
    }

    await this.runner.execute(task, model);
  }

  private async claimEvent(eventId: string, topic: string): Promise<boolean> {
    try {
      await this.prisma.consumedEvent.create({
        data: {
          id: nextSnowflakeId(),
          consumerName: WORKER_CONSUMER_NAME,
          eventId,
          topic,
          processedAt: new Date(),
        },
      });
      return true;
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === 'P2002') return false;
      throw error;
    }
  }
}
