/**
 * Load viral_copy system prompts from docs/附录一.txt
 * Falls back to embedded short prompts if file missing.
 */

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export type ViralCopyPromptKey = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';

const SEEDANCE_ANNEX =
  '（轻二次元半写实厚涂，手绘肌理，胶片柔光，弱化实拍质感。）';

function findAppendixPath(): string | null {
  const candidates = [
    resolve(process.cwd(), 'docs/附录一.txt'),
    resolve(process.cwd(), '../../docs/附录一.txt'),
    resolve(process.cwd(), '../docs/附录一.txt'),
    resolve(__dirname, '../../../../../docs/附录一.txt'),
  ];
  for (const p of candidates) {
    if (existsSync(p)) return p;
  }
  return null;
}

/** Extract block between `系统提示词X` and next prompt / section. */
function extractPromptBlocks(text: string): Partial<Record<ViralCopyPromptKey, string>> {
  const copySectionMatch = text.match(/视频爆款复制：([\s\S]*?)(?:视频爆款生成：|商品套图|$)/);
  const section = (copySectionMatch?.[1] ?? text).replace(/\r\n/g, '\n');

  const keys: ViralCopyPromptKey[] = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
  const result: Partial<Record<ViralCopyPromptKey, string>> = {};

  for (const key of keys) {
    // Split on next 系统提示词X at line start
    const re = new RegExp(
      `系统提示词${key}(?:[：:]|\\s)\\s*([\\s\\S]*?)(?=\\n系统提示词[A-G](?:[：:]|\\s)|\\n视频爆款生成：|\\n商品套图|$)`,
      'i',
    );
    const m = section.match(re);
    if (m?.[1]) {
      let body = m[1].trim();
      if (key === 'G') {
        // File has "系统提示词G\n系统提示词F：" then real G body
        body = body.replace(/^系统提示词F[：:]\s*/i, '').trim();
      }
      if (key === 'D') {
        // Annex-only line for seedance character txt2img
        const annex = body.match(/（轻二次元[\s\S]*?）/)?.[0];
        body = annex || body.split('会输出')[0].trim();
      }
      result[key] = body;
    }
  }

  // G may be empty if labeled oddly — try explicit G block after "系统提示词G"
  if (!result.G || result.G.length < 80) {
    const g = section.match(
      /系统提示词G\s*\n(?:系统提示词F[：:]\s*)?([\s\S]*?)(?=\n系统提示词[A-G]|\n视频爆款生成：|\n商品套图|$)/i,
    );
    if (g?.[1]) result.G = g[1].trim();
  }

  return result;
}

let cache: Partial<Record<ViralCopyPromptKey, string>> | null = null;

export function loadViralCopyPrompts(): Partial<Record<ViralCopyPromptKey, string>> {
  if (cache) return cache;
  const path = findAppendixPath();
  if (!path) {
    console.warn('[viral_copy] docs/附录一.txt not found, using fallback prompts');
    cache = {};
    return cache;
  }
  const text = readFileSync(path, 'utf8');
  cache = extractPromptBlocks(text);
  console.log(
    `[viral_copy] loaded appendix prompts from ${path}: ${Object.entries(cache)
      .map(([k, v]) => `${k}:${(v || '').length}`)
      .join(',')}`,
  );
  return cache;
}

export function getViralCopyPrompt(key: ViralCopyPromptKey, fallback: string): string {
  const prompts = loadViralCopyPrompts();
  const p = prompts[key]?.trim();
  // D is intentionally short (seedance annex only)
  if (key === 'D') return p && p.length > 5 ? p : fallback;
  return p && p.length > 40 ? p : fallback;
}

export function withSeedanceAnnex(prompt: string, videoModelCode: string): string {
  const code = videoModelCode.toLowerCase();
  if (code.includes('seedance')) {
    if (prompt.includes('轻二次元半写实')) return prompt;
    const annex = getViralCopyPrompt('D', SEEDANCE_ANNEX);
    return `${prompt.trim()}\n\n${annex}`;
  }
  return prompt;
}

export function isSeedanceModel(videoModelCode: string): boolean {
  return videoModelCode.toLowerCase().includes('seedance');
}

/** Clear cache (tests). */
export function clearViralCopyPromptCache() {
  cache = null;
}
