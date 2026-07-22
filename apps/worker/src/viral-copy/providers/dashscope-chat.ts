/**
 * Shared DashScope OpenAI-compatible chat helper (text models).
 */

export function loadDashScopeKey(): string {
  const key =
    process.env.DASHSCOPE_API_KEY?.trim() ||
    process.env.ALIYUN_DASHSCOPE_API_KEY?.trim() ||
    '';
  if (!key) {
    throw new Error('DASHSCOPE_API_KEY is required');
  }
  return key;
}

export function loadDashScopeBaseUrl(): string {
  return (
    process.env.DASHSCOPE_BASE_URL?.trim() ||
    process.env.DASHSCOPE_COMPAT_BASE_URL?.trim() ||
    'https://dashscope.aliyuncs.com/compatible-mode/v1'
  ).replace(/\/$/, '');
}

export function loadQwenTextModel(): string {
  return (
    process.env.DASHSCOPE_TEXT_MODEL?.trim() ||
    process.env.QWEN_TEXT_MODEL?.trim() ||
    'qwen-plus'
  );
}

export function isDashScopeConfigured(): boolean {
  return Boolean(
    process.env.DASHSCOPE_API_KEY?.trim() || process.env.ALIYUN_DASHSCOPE_API_KEY?.trim(),
  );
}

export async function dashScopeChatText(input: {
  system: string;
  user: string;
  model?: string;
  temperature?: number;
}): Promise<{ content: string; model: string; usage?: Record<string, number | undefined> }> {
  const apiKey = loadDashScopeKey();
  const baseUrl = loadDashScopeBaseUrl();
  const model = input.model || loadQwenTextModel();

  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
  };
  if ((process.env.DASHSCOPE_DISABLE_INSPECTION ?? 'true').toLowerCase() === 'true') {
    headers['X-DashScope-DataInspection'] = '{"input":"disable","output":"disable"}';
  }

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      temperature: input.temperature ?? 0.4,
      messages: [
        { role: 'system', content: input.system },
        { role: 'user', content: input.user },
      ],
    }),
    signal: AbortSignal.timeout(Number(process.env.QWEN_TEXT_TIMEOUT_MS ?? 120_000)),
  });

  const raw = (await res.json().catch(() => ({}))) as {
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
      `Qwen text HTTP ${res.status}: ${raw.error?.message ?? JSON.stringify(raw).slice(0, 400)}`,
    );
  }

  const content = raw.choices?.[0]?.message?.content?.trim() ?? '';
  if (!content) {
    throw new Error('Qwen text returned empty content');
  }

  return {
    content,
    model,
    usage: {
      promptTokens: raw.usage?.prompt_tokens,
      completionTokens: raw.usage?.completion_tokens,
      totalTokens: raw.usage?.total_tokens,
    },
  };
}

/** Extract first JSON object/array from model text (allows ```json fences). */
export function extractJsonBlock(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced?.[1] ?? text).trim();
  try {
    return JSON.parse(candidate);
  } catch {
    const startObj = candidate.indexOf('{');
    const startArr = candidate.indexOf('[');
    let start = -1;
    if (startObj >= 0 && (startArr < 0 || startObj < startArr)) start = startObj;
    else start = startArr;
    if (start < 0) throw new Error('No JSON found in model response');
    const slice = candidate.slice(start);
    // try object then array by balancing
    for (const open of ['{', '['] as const) {
      if (slice[0] !== open) continue;
      const close = open === '{' ? '}' : ']';
      let depth = 0;
      for (let i = 0; i < slice.length; i += 1) {
        if (slice[i] === open) depth += 1;
        if (slice[i] === close) depth -= 1;
        if (depth === 0) {
          return JSON.parse(slice.slice(0, i + 1));
        }
      }
    }
    throw new Error('Failed to parse JSON from model response');
  }
}
