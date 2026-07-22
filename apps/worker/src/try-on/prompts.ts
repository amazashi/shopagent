/**
 * 试衣更衣 system prompt A from docs/附录一.txt
 */

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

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

let cacheA: string | null | undefined;

export function getTryOnPromptA(fallback: string): string {
  if (cacheA !== undefined) {
    return cacheA && cacheA.length > 40 ? cacheA : fallback;
  }
  const path = findAppendixPath();
  if (!path) {
    cacheA = null;
    return fallback;
  }
  const text = readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
  const section = text.match(/试衣更衣\s*\n([\s\S]*?)$/)?.[1] ?? '';
  const m = section.match(/系统提示词A\s*\n?([\s\S]*)/i);
  cacheA = m?.[1]?.trim() ?? null;
  console.log(`[try_on] loaded prompt A from ${path}: len=${cacheA?.length ?? 0}`);
  return cacheA && cacheA.length > 40 ? cacheA : fallback;
}

export function clearTryOnPromptCache() {
  cacheA = undefined;
}
