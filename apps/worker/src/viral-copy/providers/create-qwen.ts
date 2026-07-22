/**
 * Qwen text steps for viral_create using 附录「视频爆款生成」A & B.
 */

import { getViralCreatePrompt } from '../prompts/create-appendix';
import {
  dashScopeChatText,
  isDashScopeConfigured,
  loadQwenTextModel,
} from './dashscope-chat';
import { parseScriptRewriteMarkdown, type ScriptGroup } from './qwen-text';

export type CreateScriptResult = {
  globalIntro: string;
  groups: ScriptGroup[];
  rawText: string;
  model: string;
  mock?: boolean;
};

export type CreateCharacterPromptResult = {
  prompt: string;
  rawText: string;
  model: string;
  mock?: boolean;
};

const FALLBACK_A = `你是专业的TVC广告分镜策划师。输出全局统一说明与分组分镜（#### 第N组）。只输出结果。`;
const FALLBACK_B = `你是TVC短视频角色设定提示词生成器。只输出一段可用于角色设定图的完整提示词。`;

function durationLimitForModel(modelCode: string): number {
  const code = modelCode.toLowerCase();
  if (code.includes('veo')) return 8;
  if (code.includes('happyhorse')) return 12;
  if (code.includes('seedance')) return 12;
  if (code.includes('wan')) return 15;
  return 12;
}

/** Parse create script: ### 全局统一说明 + #### 第N组 (also accepts ### 第N组) */
export function parseCreateScriptMarkdown(text: string): {
  globalIntro: string;
  groups: ScriptGroup[];
} {
  const normalized = text.replace(/\r\n/g, '\n');
  // Prefer create format; fall back to copy rewrite parser
  const introMatch = normalized.match(
    /###\s*全局统一说明\s*([\s\S]*?)(?=####?\s*第\s*\d+\s*组|###\s*第\s*\d+\s*组|$)/,
  );
  if (introMatch) {
    const globalIntro = introMatch[1].trim();
    const groupRe =
      /####?\s*第\s*(\d+)\s*组\s*([\s\S]*?)(?=####?\s*第\s*\d+\s*组|###\s*第\s*\d+\s*组|$)/g;
    const groups: ScriptGroup[] = [];
    let m: RegExpExecArray | null;
    while ((m = groupRe.exec(normalized)) !== null) {
      const index = Math.max(0, Number(m[1]) - 1);
      const body = m[2].trim();
      const durationMatch = body.match(/分组总时长\s*[：:]\s*([^\n]+)/);
      let durationSec = 5;
      if (durationMatch) {
        const nums = durationMatch[1].match(/\d+(\.\d+)?/g);
        if (nums?.length) durationSec = Math.max(1, Math.round(Number(nums[nums.length - 1])));
      }
      const rowDurSum = [...body.matchAll(/^\|\s*\d+\s*\|\s*(\d+)\s*\|/gm)].reduce(
        (s, x) => s + Number(x[1]),
        0,
      );
      if (rowDurSum > 0 && !durationMatch) durationSec = rowDurSum;
      // sum 时长 column values if present
      const cellDurs = [...body.matchAll(/\|\s*(\d+(?:\.\d+)?)\s*s?\s*\|/gi)].map((x) =>
        Number(x[1]),
      );
      if (!durationMatch && rowDurSum === 0 && cellDurs.length) {
        durationSec = Math.round(cellDurs.reduce((a, b) => a + b, 0));
      }
      groups.push({
        index,
        script: body.slice(0, 2000),
        durationSec: Math.min(20, durationSec || 5),
        isBridge: index > 0,
        tableMarkdown: body,
      });
    }
    if (groups.length === 0) {
      groups.push({
        index: 0,
        script: normalized.slice(0, 1500),
        durationSec: 5,
        isBridge: false,
        tableMarkdown: normalized,
      });
    }
    return { globalIntro, groups };
  }
  return parseScriptRewriteMarkdown(text);
}

export async function planCreateScriptWithQwenA(input: {
  userPrompt: string;
  region: string;
  language: string;
  videoModelCode: string;
  targetDurationSec: number;
  videoType?: string;
  visualStyle?: string;
  hasBgm?: boolean;
  disableCharacters?: boolean;
  productSheetNote?: string;
  characterSheetNote?: string;
}): Promise<CreateScriptResult> {
  if (!isDashScopeConfigured() || process.env.VIRAL_CREATE_QWEN_MOCK === 'true') {
    const limit = durationLimitForModel(input.videoModelCode);
    const n = Math.max(1, Math.ceil(input.targetDurationSec / limit));
    return {
      mock: true,
      model: 'mock',
      rawText: '',
      globalIntro: `（模拟）${input.visualStyle ?? ''} ${input.videoType ?? ''} · ${input.region}/${input.language}`,
      groups: Array.from({ length: n }, (_, i) => ({
        index: i,
        script: `第${i + 1}组：产品展示镜头（模拟）`,
        durationSec: Math.min(limit, Math.ceil(input.targetDurationSec / n)),
        isBridge: i > 0,
      })),
    };
  }

  const limit = durationLimitForModel(input.videoModelCode);
  const system = getViralCreatePrompt('A', FALLBACK_A);
  const user = [
    `产品信息/卖点：${input.userPrompt}`,
    `投放地区：${input.region}`,
    `投放语言：${input.language}`,
    `视频类型：${input.videoType ?? '商业TVC'}`,
    `视觉风格/目标画风：${input.visualStyle ?? '写实商业广告'}`,
    `是否有BGM：${input.hasBgm === false ? '否' : '是'}`,
    `是否需要角色：${input.disableCharacters ? '不需要角色' : '需要角色'}`,
    `目标总时长：约 ${input.targetDurationSec} 秒`,
    `模型限制：单段视频最长约 ${limit} 秒（模型 ${input.videoModelCode}）`,
    `产品设定图：${input.productSheetNote ?? '已提供产品参考图'}`,
    `角色设定图：${input.characterSheetNote ?? (input.disableCharacters ? '无角色' : '如有则保持一致')}`,
  ].join('\n\n');

  const { content, model } = await dashScopeChatText({
    system,
    user,
    model: loadQwenTextModel(),
    temperature: 0.45,
  });

  const parsed = parseCreateScriptMarkdown(content);
  if (parsed.groups.length < 1) {
    throw new Error('Qwen A viral_create script produced no groups');
  }
  return {
    globalIntro: parsed.globalIntro,
    groups: parsed.groups,
    rawText: content,
    model,
    mock: false,
  };
}

export async function planCreateCharacterPromptWithQwenB(input: {
  userPrompt: string;
  region: string;
  language: string;
  videoType?: string;
  productSheetNote?: string;
}): Promise<CreateCharacterPromptResult> {
  if (!isDashScopeConfigured() || process.env.VIRAL_CREATE_QWEN_MOCK === 'true') {
    return {
      mock: true,
      model: 'mock',
      rawText: '',
      prompt: `Commercial presenter character sheet, clean background, region ${input.region}, suitable for ${input.videoType ?? 'ad'}`,
    };
  }

  const system = getViralCreatePrompt('B', FALLBACK_B);
  const user = [
    `产品信息：${input.userPrompt}`,
    `投放地区：${input.region}`,
    `投放语言：${input.language}`,
    `视频类型：${input.videoType ?? '好物分享/口播推荐'}`,
    `产品照片说明：${input.productSheetNote ?? '已上传产品图'}`,
  ].join('\n\n');

  const { content, model } = await dashScopeChatText({
    system,
    user,
    model: loadQwenTextModel(),
    temperature: 0.5,
  });

  const prompt = content.trim();
  if (prompt.length < 20) {
    throw new Error('Qwen B character prompt too short');
  }
  return { prompt, rawText: content, model, mock: false };
}
