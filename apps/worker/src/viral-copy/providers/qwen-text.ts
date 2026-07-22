/**
 * Qwen text steps for viral_copy using 附录一 prompts B & C.
 */

import { getViralCopyPrompt } from '../prompts/appendix';
import {
  dashScopeChatText,
  isDashScopeConfigured,
  loadQwenTextModel,
} from './dashscope-chat';

export type ScriptGroup = {
  index: number;
  script: string;
  durationSec: number;
  isBridge: boolean;
  /** Full markdown table rows for this group (optional detail) */
  tableMarkdown?: string;
};

export type ScriptRewriteResult = {
  globalIntro: string;
  groups: ScriptGroup[];
  rawText: string;
  model: string;
  mock?: boolean;
};

export type CharacterPromptPlan = {
  count: number;
  prompts: string[];
  names?: string[];
  rawText: string;
  model: string;
  mock?: boolean;
};

const FALLBACK_B = `你是专业的TVC广告分镜改编师。输出新版视频整体介绍与分组分镜（含分组总时长、长片段衔接）。只输出结果。`;
const FALLBACK_C = `你是专业的角色设定图提示词生成师。输出角色数量与每个角色的设定图提示词。只输出结果。`;

function durationLimitForModel(modelCode: string): number {
  const code = modelCode.toLowerCase();
  if (code.includes('veo')) return 8;
  if (code.includes('happyhorse')) return 12;
  if (code.includes('seedance')) return 12;
  if (code.includes('wan')) return 15;
  return 12;
}

/** Parse 附录一 B markdown: ### 视频整体介绍 + ### 第N组 */
export function parseScriptRewriteMarkdown(text: string): {
  globalIntro: string;
  groups: ScriptGroup[];
} {
  const normalized = text.replace(/\r\n/g, '\n');
  const introMatch = normalized.match(
    /###\s*视频整体介绍\s*([\s\S]*?)(?=###\s*第\s*\d+\s*组|$)/,
  );
  const globalIntro = (introMatch?.[1] ?? normalized.slice(0, 500)).trim();

  const groupRe = /###\s*第\s*(\d+)\s*组\s*([\s\S]*?)(?=###\s*第\s*\d+\s*组|$)/g;
  const groups: ScriptGroup[] = [];
  let m: RegExpExecArray | null;
  while ((m = groupRe.exec(normalized)) !== null) {
    const index = Math.max(0, Number(m[1]) - 1);
    const body = m[2].trim();
    const durationMatch = body.match(/分组总时长\s*[：:]\s*([^\n]+)/);
    const bridgeMatch = body.match(/长片段衔接\s*[：:]\s*(是|否)/);
    let durationSec = 5;
    if (durationMatch) {
      const nums = durationMatch[1].match(/\d+(\.\d+)?/g);
      if (nums?.length) {
        durationSec = Math.max(1, Math.round(Number(nums[nums.length - 1])));
      }
    }
    // Sum table duration column if present
    const tableDurations = [...body.matchAll(/\|\s*(\d+)\s*\|/g)].map((x) => Number(x[1]));
    // Prefer explicit 分组总时长; else sum first column-ish durations from rows
    const rowDurSum = [...body.matchAll(/^\|\s*\d+\s*\|\s*(\d+)\s*\|/gm)].reduce(
      (s, x) => s + Number(x[1]),
      0,
    );
    if (rowDurSum > 0 && !durationMatch) durationSec = rowDurSum;

    const isBridge = bridgeMatch?.[1] === '是' ? true : index > 0 && bridgeMatch?.[1] !== '否';

    groups.push({
      index,
      script: body.slice(0, 2000),
      durationSec: Math.min(20, durationSec || 5),
      isBridge: index === 0 ? false : Boolean(isBridge || index > 0),
      tableMarkdown: body,
    });
  }

  if (groups.length === 0) {
    // Fallback: treat whole as one group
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

/** Parse 附录一 C markdown character sheet prompts */
export function parseCharacterPromptMarkdown(text: string): {
  count: number;
  prompts: string[];
  names: string[];
} {
  const normalized = text.replace(/\r\n/g, '\n');
  const countMatch = normalized.match(/角色数量\s*[：:]\s*(\d+)/);
  const prompts: string[] = [];
  const names: string[] = [];

  const blockRe =
    /###\s*角色\s*(\d+)\s*设定图提示词\s*([\s\S]*?)(?=###\s*角色\s*\d+\s*设定图提示词|$)/g;
  let m: RegExpExecArray | null;
  while ((m = blockRe.exec(normalized)) !== null) {
    const body = m[2];
    const name = body.match(/角色名称\s*[：:]\s*([^\n]+)/)?.[1]?.trim() ?? `角色${m[1]}`;
    const prompt =
      body.match(/设定图提示词\s*[：:]\s*([\s\S]+)/)?.[1]?.trim() || body.trim();
    names.push(name);
    prompts.push(prompt);
  }

  // Sometimes single block without numbered headers
  if (prompts.length === 0) {
    const single = normalized.match(/设定图提示词\s*[：:]\s*([\s\S]+)/)?.[1]?.trim();
    if (single) {
      prompts.push(single);
      names.push('角色1');
    }
  }

  const count = countMatch ? Number(countMatch[1]) : prompts.length;
  return {
    count: Math.min(4, Math.max(prompts.length, count || 0)),
    prompts: prompts.slice(0, 4),
    names: names.slice(0, 4),
  };
}

export async function rewriteScriptWithQwenA(input: {
  userPrompt: string;
  region: string;
  language: string;
  videoModelCode: string;
  analysis?: {
    overallIntro?: string;
    productDescription?: string;
    storyboardScript?: string;
    charactersDescription?: string;
  };
  productSheetNote?: string;
  characterSheetNote?: string;
}): Promise<ScriptRewriteResult> {
  if (!isDashScopeConfigured() || process.env.VIRAL_COPY_QWEN_MOCK === 'true') {
    return {
      mock: true,
      model: 'mock',
      rawText: '',
      globalIntro: `（模拟）面向${input.region}/${input.language}：${input.userPrompt.slice(0, 80)}`,
      groups: [
        { index: 0, script: '开场钩子：产品亮相', durationSec: 3, isBridge: false },
        { index: 1, script: '卖点演示', durationSec: 4, isBridge: true },
        { index: 2, script: '行动号召结尾', durationSec: 3, isBridge: true },
      ],
    };
  }

  const limit = durationLimitForModel(input.videoModelCode);
  const system = getViralCopyPrompt('B', FALLBACK_B);
  const user = [
    `新产品信息：${input.userPrompt}`,
    `投放地区：${input.region}`,
    `投放语言：${input.language}`,
    `模型限制：单段视频最长约 ${limit} 秒（模型 ${input.videoModelCode}）`,
    `原短视频整体介绍：\n${input.analysis?.overallIntro ?? ''}`,
    `原产品详细描写：\n${input.analysis?.productDescription ?? ''}`,
    `原视频详细分镜脚本：\n${input.analysis?.storyboardScript ?? ''}`,
    `产品设定图：${input.productSheetNote ?? '已提供产品参考图，请按设定图约束产品外观'}`,
    `角色设定图：${input.characterSheetNote ?? input.analysis?.charactersDescription ?? '如无则保持与原片一致或无角色'}`,
  ].join('\n\n');

  const { content, model } = await dashScopeChatText({
    system,
    user,
    model: loadQwenTextModel(),
    temperature: 0.45,
  });

  const parsed = parseScriptRewriteMarkdown(content);
  if (parsed.groups.length < 1) {
    throw new Error('Qwen A script_rewrite produced no groups');
  }

  return {
    globalIntro: parsed.globalIntro,
    groups: parsed.groups,
    rawText: content,
    model,
    mock: false,
  };
}

export async function planCharacterPromptsWithQwenB(input: {
  region: string;
  charactersDescription?: string;
  userPrompt?: string;
}): Promise<CharacterPromptPlan> {
  if (!isDashScopeConfigured() || process.env.VIRAL_COPY_QWEN_MOCK === 'true') {
    return {
      mock: true,
      model: 'mock',
      rawText: '',
      count: 1,
      prompts: [
        `Professional commercial model character sheet, 1:1, clean background, region ${input.region}`,
      ],
      names: ['角色1'],
    };
  }

  const desc = (input.charactersDescription ?? '').trim();
  if (
    !desc ||
    /是否有主要角色\s*[：:]\s*无角色/.test(desc) ||
    /^(无|无角色|没有)$/i.test(desc.replace(/\s/g, '').slice(0, 20))
  ) {
    return { count: 0, prompts: [], names: [], rawText: '', model: loadQwenTextModel(), mock: false };
  }

  const system = getViralCopyPrompt('C', FALLBACK_C);
  const user = [
    `原视频角色描写：\n${desc}`,
    `投放地区：${input.region}`,
    `产品信息：${input.userPrompt ?? ''}`,
  ].join('\n\n');

  const { content, model } = await dashScopeChatText({
    system,
    user,
    model: loadQwenTextModel(),
    temperature: 0.45,
  });

  const parsed = parseCharacterPromptMarkdown(content);
  return {
    count: parsed.count,
    prompts: parsed.prompts,
    names: parsed.names,
    rawText: content,
    model,
    mock: false,
  };
}
