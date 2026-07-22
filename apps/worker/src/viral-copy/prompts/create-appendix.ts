/**
 * Load viral_create (视频爆款生成) prompts A–F from docs/附录一.txt
 */

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export type ViralCreatePromptKey = 'A' | 'B' | 'C' | 'D' | 'E' | 'F';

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

function extractCreateBlocks(text: string): Partial<Record<ViralCreatePromptKey, string>> {
  const sectionMatch = text.match(/视频爆款生成：([\s\S]*?)(?:商品套图|$)/);
  const section = (sectionMatch?.[1] ?? '').replace(/\r\n/g, '\n');
  const keys: ViralCreatePromptKey[] = ['A', 'B', 'C', 'D', 'E', 'F'];
  const result: Partial<Record<ViralCreatePromptKey, string>> = {};

  for (const key of keys) {
    const re = new RegExp(
      `系统提示词${key}(?:[：:]|\\s)\\s*([\\s\\S]*?)(?=\\n系统提示词[A-F](?:[：:]|\\s)|\\n商品套图|$)`,
      'i',
    );
    const m = section.match(re);
    if (m?.[1]) {
      let body = m[1].trim();
      if (key === 'C') {
        const annex = body.match(/（轻二次元[\s\S]*?）/)?.[0];
        body = annex || body.split('\n')[0]?.trim() || SEEDANCE_ANNEX;
      }
      result[key] = body;
    }
  }
  return result;
}

let cache: Partial<Record<ViralCreatePromptKey, string>> | null = null;

export function loadViralCreatePrompts(): Partial<Record<ViralCreatePromptKey, string>> {
  if (cache) return cache;
  const path = findAppendixPath();
  if (!path) {
    console.warn('[viral_create] docs/附录一.txt not found');
    cache = {};
    return cache;
  }
  const text = readFileSync(path, 'utf8');
  cache = extractCreateBlocks(text);
  console.log(
    `[viral_create] loaded appendix prompts from ${path}: ${Object.entries(cache)
      .map(([k, v]) => `${k}:${(v || '').length}`)
      .join(',')}`,
  );
  return cache;
}

export function getViralCreatePrompt(key: ViralCreatePromptKey, fallback: string): string {
  const prompts = loadViralCreatePrompts();
  const p = prompts[key]?.trim();
  if (key === 'C') return p && p.length > 5 ? p : fallback;
  return p && p.length > 40 ? p : fallback;
}

export function withCreateSeedanceAnnex(prompt: string, videoModelCode: string): string {
  if (!videoModelCode.toLowerCase().includes('seedance')) return prompt;
  if (prompt.includes('轻二次元半写实')) return prompt;
  const annex = getViralCreatePrompt('C', SEEDANCE_ANNEX);
  return `${prompt.trim()}\n\n${annex}`;
}

export function clearViralCreatePromptCache() {
  cache = null;
}
