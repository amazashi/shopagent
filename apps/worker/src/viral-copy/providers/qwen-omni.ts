/**
 * Qwen3.5-Omni-Plus for viral_copy original-video analysis.
 * System prompt: 附录一 · 系统提示词A
 */

import { getViralCopyPrompt } from '../prompts/appendix';

export type OmniAnalysis = {
  overallIntro: string;
  hasCharacters: boolean;
  charactersDescription: string;
  productDescription: string;
  storyboardScript: string;
  rawText: string;
  model: string;
  usage?: {
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
  };
  sourceKind: 'url' | 'data';
};

const FALLBACK_A = `你是专业的TVC广告视频解析师。输出结构化分析：原短视频整体介绍、原角色详细描写、原产品详细描写、原详细分镜脚本。只输出分析结果。`;

function loadDashScopeKey(): string {
  const key =
    process.env.DASHSCOPE_API_KEY?.trim() ||
    process.env.ALIYUN_DASHSCOPE_API_KEY?.trim() ||
    '';
  if (!key) {
    throw new Error('DASHSCOPE_API_KEY is required for omni_analyze');
  }
  return key;
}

function loadBaseUrl(): string {
  return (
    process.env.DASHSCOPE_BASE_URL?.trim() ||
    process.env.DASHSCOPE_COMPAT_BASE_URL?.trim() ||
    'https://dashscope.aliyuncs.com/compatible-mode/v1'
  ).replace(/\/$/, '');
}

function loadModel(): string {
  return (
    process.env.DASHSCOPE_OMNI_MODEL?.trim() ||
    process.env.DASHSCOPE_MODEL?.trim() ||
    'qwen3.5-omni-plus'
  );
}

function section(text: string, title: string, nextTitles: string[]): string {
  const startRe = new RegExp(
    `(?:###\\s*)?${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*`,
  );
  const start = text.search(startRe);
  if (start < 0) return '';
  let end = text.length;
  for (const n of nextTitles) {
    const re = new RegExp(`(?:###\\s*)?${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
    const idx = text.search(re);
    if (idx > start) end = Math.min(end, idx);
  }
  return text.slice(start).replace(startRe, '').slice(0, end - start).trim();
}

function parseSections(raw: string): Omit<
  OmniAnalysis,
  'rawText' | 'model' | 'usage' | 'sourceKind'
> {
  const text = raw.replace(/\r\n/g, '\n').trim();
  const overallIntro =
    section(text, '原短视频整体介绍', ['原角色详细描写', '原产品详细描写', '原详细分镜脚本']) ||
    text.slice(0, 800);
  const charactersDescription =
    section(text, '原角色详细描写', ['原产品详细描写', '原详细分镜脚本']) || '无角色';
  const productDescription =
    section(text, '原产品详细描写', ['原详细分镜脚本']) || '';
  const storyboardScript = section(text, '原详细分镜脚本', []) || '';

  const noChar =
    /是否有主要角色\s*[：:]\s*无角色/.test(charactersDescription) ||
    /^(无|无角色|没有)$/i.test(charactersDescription.replace(/\s/g, '').slice(0, 20));

  return {
    overallIntro,
    hasCharacters: !noChar && charactersDescription.length > 8,
    charactersDescription,
    productDescription,
    storyboardScript,
  };
}

export async function analyzeVideoWithQwenOmni(input: {
  videoUrl: string;
  sourceKind: 'url' | 'data';
  userHint?: string;
  systemPrompt?: string;
}): Promise<OmniAnalysis> {
  const apiKey = loadDashScopeKey();
  const baseUrl = loadBaseUrl();
  const model = loadModel();
  const systemPrompt =
    input.systemPrompt?.trim() || getViralCopyPrompt('A', FALLBACK_A);

  const userText = [
    '请严格按系统提示词的输出格式分析这段短视频。',
    input.userHint ? `用户补充的产品信息（仅供参考，不得编造画面中不存在的内容）：${input.userHint}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
  };
  if ((process.env.DASHSCOPE_DISABLE_INSPECTION ?? 'true').toLowerCase() === 'true') {
    headers['X-DashScope-DataInspection'] = '{"input":"disable","output":"disable"}';
  }

  const body = {
    model,
    modalities: ['text'],
    messages: [
      { role: 'system', content: systemPrompt },
      {
        role: 'user',
        content: [
          { type: 'video_url', video_url: { url: input.videoUrl } },
          { type: 'text', text: userText },
        ],
      },
    ],
  };

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(Number(process.env.OMNI_TIMEOUT_MS ?? 300_000)),
  });

  const rawJson = (await res.json().catch(() => ({}))) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: {
      prompt_tokens?: number;
      completion_tokens?: number;
      total_tokens?: number;
    };
    error?: { message?: string };
  };

  if (!res.ok) {
    throw new Error(
      `Qwen Omni HTTP ${res.status}: ${rawJson.error?.message ?? JSON.stringify(rawJson).slice(0, 400)}`,
    );
  }

  const content = rawJson.choices?.[0]?.message?.content?.trim() ?? '';
  if (!content) {
    throw new Error('Qwen Omni returned empty content');
  }

  const sections = parseSections(content);
  return {
    ...sections,
    rawText: content,
    model,
    usage: {
      promptTokens: rawJson.usage?.prompt_tokens,
      completionTokens: rawJson.usage?.completion_tokens,
      totalTokens: rawJson.usage?.total_tokens,
    },
    sourceKind: input.sourceKind,
  };
}

export function isOmniConfigured(): boolean {
  return Boolean(
    process.env.DASHSCOPE_API_KEY?.trim() || process.env.ALIYUN_DASHSCOPE_API_KEY?.trim(),
  );
}
