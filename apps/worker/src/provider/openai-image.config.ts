export type ImageApiConfig = {
  apiKey: string;
  baseUrl: string;
  model: string;
  channel: 'apilio' | 'openai_hk' | 'openai_compatible';
};

export function loadImageApiChannels(): ImageApiConfig[] {
  const channels: ImageApiConfig[] = [];

  const apilioKey = process.env.APILIO_API_KEY?.trim();
  if (apilioKey) {
    channels.push({
      apiKey: apilioKey,
      baseUrl: (process.env.APILIO_BASE_URL ?? 'https://api.apilio.ai/v1').replace(/\/$/, ''),
      model: process.env.APILIO_IMAGE_MODEL ?? 'gpt-image-2',
      channel: 'apilio',
    });
  }

  const hkKey = process.env.OPENAI_HK_API_KEY?.trim();
  if (hkKey) {
    channels.push({
      apiKey: hkKey,
      baseUrl: (process.env.OPENAI_HK_BASE_URL ?? 'https://api.openai-hk.com/v1').replace(/\/$/, ''),
      model: process.env.OPENAI_HK_IMAGE_MODEL ?? 'gpt-image-2',
      channel: 'openai_hk',
    });
  }

  const genericKey =
    process.env.IMAGE_API_KEY?.trim() ??
    process.env.OPENAI_API_KEY?.trim();
  if (genericKey) {
    channels.push({
      apiKey: genericKey,
      baseUrl: (process.env.IMAGE_API_BASE_URL ?? process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1').replace(
        /\/$/,
        '',
      ),
      model: process.env.IMAGE_API_MODEL ?? process.env.OPENAI_IMAGE_MODEL ?? 'gpt-image-2',
      channel: 'openai_compatible',
    });
  }

  return channels;
}

export function loadImageApiConfig(): ImageApiConfig | null {
  return loadImageApiChannels()[0] ?? null;
}

export function resolveImageSize(input: Record<string, unknown>): string {
  const resolution = String(input.resolution ?? 'Standard');
  const aspectRatio = String(input.aspectRatio ?? '1:1');

  if (resolution === 'Ultra' || resolution === 'HD') {
    return '2048x2048';
  }

  switch (aspectRatio) {
    case '16:9':
      return '1792x1024';
    case '4:3':
      return '1024x768';
    case '9:16':
      return '1024x1792';
    default:
      return '1024x1024';
  }
}

export function extractPrompt(input: Record<string, unknown>): string {
  const prompt = input.prompt;
  if (typeof prompt === 'string' && prompt.trim()) {
    return prompt.trim();
  }
  throw new Error('prompt is required for text_to_image');
}
