/**
 * Qwen text for try_on 附录 A → single drawing prompt
 */

import { getTryOnPromptA } from './prompts';
import {
  dashScopeChatText,
  isDashScopeConfigured,
  loadQwenTextModel,
} from '../viral-copy/providers/dashscope-chat';

const FALLBACK_A = `你是绘图提示词生成助手。根据用户上传的参考图顺序与补充要求，输出一段完整、可直接用于图像生成的绘图提示词。只输出提示词，不要解释。`;

export async function composeTryOnPrompt(input: {
  refDescription: string;
  requirements: string;
  backgroundEnv?: string;
  pose?: string;
}): Promise<{ prompt: string; rawText: string; model: string; mock?: boolean }> {
  if (!isDashScopeConfigured() || process.env.TRY_ON_QWEN_MOCK === 'true') {
    const prompt = [
      `Let the person in the character reference wear the clothing from the clothing references and the accessories from the accessory references.`,
      input.requirements,
      input.pose ? `Pose: ${input.pose}.` : '',
      input.backgroundEnv ? `Background: ${input.backgroundEnv}.` : '',
      'Natural full-body commercial fashion photo, consistent identity and garment details.',
      `(Refs: ${input.refDescription})`,
    ]
      .filter(Boolean)
      .join(' ');
    return { prompt, rawText: '', model: 'mock', mock: true };
  }

  const system = getTryOnPromptA(FALLBACK_A);
  const user = [
    `参考图说明（按上传顺序命名）：${input.refDescription}`,
    `用户补充要求：${input.requirements || '无额外说明，请按参考图合理搭配'}`,
    input.pose ? `角色姿势偏好：${input.pose}` : '',
    input.backgroundEnv ? `背景环境偏好：${input.backgroundEnv}` : '',
    '请只输出一段完整绘图提示词。',
  ]
    .filter(Boolean)
    .join('\n');

  const { content, model } = await dashScopeChatText({
    system,
    user,
    model: loadQwenTextModel(),
    temperature: 0.35,
  });

  const prompt = content.trim().replace(/^["「]|["」]$/g, '');
  if (prompt.length < 15) {
    throw new Error('try_on Qwen A produced empty prompt');
  }
  return { prompt, rawText: content, model, mock: false };
}
