export type GenerationTaskStatus =
  | 'created'
  | 'queued'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'cancelled';

export type GenerationTaskType =
  | 'viral_copy'
  | 'viral_create'
  | 'translate'
  | 'image_set'
  | 'try_on'
  | 'text_to_image'
  | 'image_edit'
  | 'reference_image'
  | 'text_to_video'
  | 'image_to_video'
  | 'reference_video'
  | 'video_edit'
  | 'digital_human'
  | 'avatar_create'
  | 'voice_clone';

export interface GenerationTask {
  id: string;
  type: GenerationTaskType;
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
}

export interface QuoteBreakdown {
  model: string;
  duration?: number;
  resolution?: string;
  featureMultiplier: number;
  outputCount?: number;
  unitPoints?: number;
}

export interface Quote {
  quoteId: string;
  credits: number;
  breakdown: QuoteBreakdown;
  expiresAt: string;
}

export interface ModelCapability {
  modelId: string;
  displayName: string;
  provider: string;
  enabled: boolean;
  allowedModes: string[];
  resolutions: string[];
  aspectRatios: string[];
  durationRange?: [number, number];
  maxReferenceImages?: number;
  maxReferenceVideos?: number;
  maxReferenceAudios?: number;
  maxReferenceMediaTotal?: number;
  supportsFirstLastFrame: boolean;
  nsfwAllowed: boolean;
  estimatedCredits: number;
}

export interface TaskStepItem {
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
}
