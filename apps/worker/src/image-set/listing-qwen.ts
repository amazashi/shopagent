/**
 * Qwen text: 商品套图 附录 A → grouped drawing prompts
 */

import { getListingPromptA } from './prompts';
import {
  dashScopeChatText,
  isDashScopeConfigured,
  loadQwenTextModel,
} from '../viral-copy/providers/dashscope-chat';
import type { ImageSetGroup } from './types';

const FALLBACK_A = `你是电商图片提示词生成助手。按图片类型分组输出绘图提示词。格式：
### 图片N：<图片类型>
- 图片目标：
- 绘图提示词：
只输出结果。`;

export function parseListingPromptGroups(text: string): ImageSetGroup[] {
  const normalized = text.replace(/\r\n/g, '\n');
  const re =
    /###\s*图片\s*(\d+)\s*[：:]\s*([^\n]+)\s*([\s\S]*?)(?=###\s*图片\s*\d+\s*[：:]|$)/g;
  const groups: ImageSetGroup[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(normalized)) !== null) {
    const index = Math.max(0, Number(m[1]) - 1);
    const imageType = m[2].trim();
    const body = m[3];
    const goal = body.match(/图片目标\s*[：:]\s*([^\n]+)/)?.[1]?.trim();
    const prompt =
      body.match(/绘图提示词\s*[：:]\s*([\s\S]+)/)?.[1]?.trim() || body.trim();
    if (prompt.length > 5) {
      groups.push({ index, imageType, goal, prompt: prompt.slice(0, 2500) });
    }
  }
  return groups;
}

export async function planListingPromptGroups(input: {
  userPrompt: string;
  imageTypes: string[];
  imageTypeInstructions: Record<string, string>;
  region: string;
  language: string;
  platform: string;
  visualStyle: string;
  hasCharacterRef?: boolean;
}): Promise<{ groups: ImageSetGroup[]; rawText: string; model: string; mock?: boolean }> {
  if (!isDashScopeConfigured() || process.env.IMAGE_SET_QWEN_MOCK === 'true') {
    const groups = input.imageTypes.map((imageType, index) => ({
      index,
      imageType,
      goal: `Generate ${imageType} for listing`,
      prompt: [
        `Category requirement: ${input.imageTypeInstructions[imageType] ?? imageType}`,
        `Ecommerce ${imageType} for product: ${input.userPrompt.slice(0, 200)}`,
        `Platform: ${input.platform}; Market: ${input.region}; Language: ${input.language}`,
        `Style: ${input.visualStyle}`,
        'Keep product identity consistent with reference photos. Clean commercial composition.',
      ].join('. '),
    }));
    return { groups, rawText: '', model: 'mock', mock: true };
  }

  const system = getListingPromptA(FALLBACK_A);
  const user = [
    `产品信息：${input.userPrompt}`,
    `发布平台：${input.platform}`,
    `国家/地区：${input.region}`,
    `语言：${input.language}`,
    `视觉风格：${input.visualStyle}`,
    '图片类型与对应要求（必须全部覆盖，每种严格输出一组）：',
    ...input.imageTypes.map(
      (imageType, index) =>
        `${index + 1}. ${imageType}：${input.imageTypeInstructions[imageType] ?? imageType}`,
    ),
    `是否提供角色参考图：${input.hasCharacterRef ? '是' : '否'}`,
    '产品图与角色图将作为参考图直接提供给绘图模型，无需在提示词中复述细节。',
  ].join('\n');

  const { content, model } = await dashScopeChatText({
    system,
    user,
    model: loadQwenTextModel(),
    temperature: 0.4,
  });

  const parsedGroups = parseListingPromptGroups(content);
  const parsedByType = new Map(
    parsedGroups.map((group) => [group.imageType.toLowerCase(), group]),
  );
  // Normalize to exactly one group per selected category and preserve UI order.
  const groups = input.imageTypes.map((imageType, index) => {
    const parsed = parsedByType.get(imageType.toLowerCase());
    const instruction = input.imageTypeInstructions[imageType] ?? imageType;
    return {
      index,
      imageType,
      goal: parsed?.goal || instruction,
      prompt: [
        `Category requirement: ${instruction}`,
        parsed?.prompt ||
          `${imageType}: ${input.userPrompt.slice(0, 300)}. Platform ${input.platform}, ${input.language}, style ${input.visualStyle}.`,
      ].join('\n'),
    };
  });

  return { groups, rawText: content, model, mock: false };
}
