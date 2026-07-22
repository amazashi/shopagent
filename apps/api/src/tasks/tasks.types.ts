export type GenerationTaskStatus =
  | 'created'
  | 'queued'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'cancelled';

export type GenerationTask = {
  id: string;
  type: string;
  status: GenerationTaskStatus;
  progress: number;
  queuePosition?: number;
  estimatedWaitSeconds?: number;
  stage?: string;
  stageLabel?: string;
  stepsTotal?: number;
  stepsDone?: number;
  resumedFromTaskId?: string;
  reusedStepCodes?: string[];
  creditReserved: number;
  creditConsumed?: number;
  output?: {
    assetIds: string[];
    previewUrl?: string;
    imageUrls?: string[];
  };
  error?: {
    code: string;
    message: string;
  };
};

export type QuoteResponse = {
  quoteId: string;
  credits: number;
  breakdown: {
    model: string;
    duration?: number;
    resolution?: string;
    featureMultiplier: number;
    outputCount?: number;
    unitPoints?: number;
  };
  expiresAt: string;
};

export type TaskStepItem = {
  id: string;
  stepNo: number;
  stepCode: string;
  status: string;
  reused: boolean;
  retryCount: number;
  maxRetries: number;
  summary?: string;
  errorCode?: string;
  errorMessage?: string;
  startedAt?: string;
  finishedAt?: string;
};
