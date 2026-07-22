/**
 * Load 商品套图 system prompt A from docs/附录一.txt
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

export function getListingPromptA(fallback: string): string {
  if (cacheA !== undefined) {
    return cacheA && cacheA.length > 40 ? cacheA : fallback;
  }
  const path = findAppendixPath();
  if (!path) {
    cacheA = null;
    return fallback;
  }
  const text = readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
  const section = text.match(/商品套图\s*\n([\s\S]*?)(?:试衣更衣|$)/)?.[1] ?? '';
  const m = section.match(
    /系统提示词A[：:]?\s*([\s\S]*?)(?=\n系统提示词|\n试衣更衣|$)/i,
  );
  cacheA = m?.[1]?.trim() ?? null;
  console.log(
    `[image_set] loaded listing prompt A from ${path}: len=${cacheA?.length ?? 0}`,
  );
  return cacheA && cacheA.length > 40 ? cacheA : fallback;
}

export function clearListingPromptCache() {
  cacheA = undefined;
}
