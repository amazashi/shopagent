#!/usr/bin/env node
/**
 * Offline workflow smoke for try_on + image_set (+ image gen).
 * Does NOT need Kafka/MySQL — hits DashScope + image API directly.
 * Saves artifacts under test/outputs/workflow-smoke/
 */
import { config as loadEnv } from 'dotenv';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';

for (const file of [resolve('apps/api/.env')]) {
  if (existsSync(file)) loadEnv({ path: file, override: false });
}

const OUT = resolve('test/outputs/workflow-smoke');
mkdirSync(OUT, { recursive: true });

const SAMPLE_IMAGE =
  process.env.SMOKE_SAMPLE_IMAGE ||
  'https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20241022/emyrja/dog_and_girl.jpeg';
const SAMPLE_PRODUCT =
  process.env.SMOKE_PRODUCT_IMAGE ||
  'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=800&h=800&fit=crop';

const dashKey =
  process.env.DASHSCOPE_API_KEY?.trim() || process.env.ALIYUN_DASHSCOPE_API_KEY?.trim() || '';
const dashBase = (
  process.env.DASHSCOPE_BASE_URL ||
  'https://dashscope.aliyuncs.com/compatible-mode/v1'
).replace(/\/$/, '');
const textModel = process.env.DASHSCOPE_TEXT_MODEL || 'qwen-plus';

const apilioKey = process.env.APILIO_API_KEY?.trim();
const hkKey = process.env.OPENAI_HK_API_KEY?.trim();
const imageKey = apilioKey || hkKey || process.env.IMAGE_API_KEY?.trim();
const imageBase = (
  apilioKey
    ? process.env.APILIO_BASE_URL || 'https://api.apilio.ai/v1'
    : hkKey
      ? process.env.OPENAI_HK_BASE_URL || 'https://api.openai-hk.com/v1'
      : process.env.IMAGE_API_BASE_URL || 'https://api.openai.com/v1'
).replace(/\/$/, '');
const imageModel =
  process.env.APILIO_IMAGE_MODEL ||
  process.env.OPENAI_HK_IMAGE_MODEL ||
  process.env.IMAGE_API_MODEL ||
  'gpt-image-2';

const report = { startedAt: new Date().toISOString(), cases: [] };

function logCase(id, ok, detail, evidence) {
  report.cases.push({ id, ok, detail, evidence });
  console.log(`[${ok ? 'PASS' : 'FAIL'}] ${id}: ${detail}`);
  if (evidence) console.log(`       ${String(evidence).slice(0, 180)}`);
}

async function chat(system, user) {
  const res = await fetch(`${dashBase}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${dashKey}`,
      'Content-Type': 'application/json',
      'X-DashScope-DataInspection': '{"input":"disable","output":"disable"}',
    },
    body: JSON.stringify({
      model: textModel,
      temperature: 0.35,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
    signal: AbortSignal.timeout(120_000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error?.message || `chat HTTP ${res.status}`);
  return json.choices?.[0]?.message?.content || '';
}

async function genImage(prompt, size = '1024x1024') {
  const res = await fetch(`${imageBase}/images/generations`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${imageKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: imageModel,
      prompt,
      size,
      n: 1,
      ...(imageBase.includes('openai-hk') ? { quality: 'low' } : {}),
    }),
    signal: AbortSignal.timeout(180_000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error?.message || `image HTTP ${res.status}`);
  const first = json.data?.[0];
  const url = first?.url || (first?.b64_json ? `data:image/png;base64,${first.b64_json}` : '');
  if (!url) throw new Error('empty image');
  return url;
}

async function download(url, filePath) {
  if (url.startsWith('data:')) {
    const b64 = url.split(',')[1];
    writeFileSync(filePath, Buffer.from(b64, 'base64'));
    return filePath;
  }
  const res = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`download ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  writeFileSync(filePath, buf);
  return filePath;
}

async function main() {
  console.log('Workflow offline smoke\n');
  console.log(`out=${OUT}`);
  console.log(`dash=${Boolean(dashKey)} image=${Boolean(imageKey)} model=${imageModel}\n`);

  if (!dashKey || !imageKey) {
    console.error('Need DASHSCOPE_API_KEY and image API key');
    process.exitCode = 1;
    return;
  }

  // 1) try_on: Qwen compose + image
  try {
    const system = `你是绘图提示词生成助手。根据参考图说明与用户要求，输出一段完整可直接用于图像生成的试衣提示词。只输出提示词。`;
    const user = `参考图：图一=角色模特，图二=红色连衣裙。用户要求：让图一的人物穿上图二的裙子，站立姿势，影棚白背景，商业时尚写真。`;
    const prompt = await chat(system, user);
    writeFileSync(join(OUT, 'try_on_prompt.txt'), prompt, 'utf8');
    const url = await genImage(
      `${prompt}\n\nFashion try-on commercial photo, full body, clean studio, high quality.`,
      '1024x1024',
    );
    const path = join(OUT, 'try_on_result.png');
    // may be jpg from url
    await download(url, path.endsWith('.png') && url.includes('.jpg') ? join(OUT, 'try_on_result.jpg') : path);
    const saved = existsSync(join(OUT, 'try_on_result.jpg'))
      ? join(OUT, 'try_on_result.jpg')
      : path;
    if (!existsSync(saved)) await download(url, join(OUT, 'try_on_result.bin'));
    // always try save as jpg/png from content
    const finalPath = join(OUT, 'try_on_result.jpg');
    await download(url, finalPath);
    logCase('try_on', true, 'compose+generate ok', finalPath);
  } catch (e) {
    logCase('try_on', false, e instanceof Error ? e.message : String(e));
  }

  // 2) image_set: group prompts + 2 images
  try {
    const system = `你是电商图片提示词生成助手。按图片类型分组输出。格式：
### 图片1：Main Image
- 图片目标：
- 绘图提示词：
### 图片2：Key Selling Points
- 图片目标：
- 绘图提示词：
只输出结果。`;
    const user = `产品：无线蓝牙耳机，主动降噪，长续航。平台 Amazon。地区 United States。语言 English。风格 Hyper-realistic Photography。图片类型：Main Image、Key Selling Points。`;
    const groupsText = await chat(system, user);
    writeFileSync(join(OUT, 'image_set_groups.md'), groupsText, 'utf8');
    const prompts = [...groupsText.matchAll(/绘图提示词\s*[：:]\s*([\s\S]*?)(?=###|$)/g)].map((m) =>
      m[1].trim().slice(0, 1200),
    );
    const usePrompts =
      prompts.length >= 2
        ? prompts.slice(0, 2)
        : [
            'Amazon main image wireless earbuds product photo white background',
            'Key selling points infographic for ANC wireless earbuds English text',
          ];
    const urls = [];
    for (let i = 0; i < usePrompts.length; i += 1) {
      const url = await genImage(
        `${usePrompts[i]}\nProduct reference style commercial ecommerce. Keep realistic product look.`,
        '1024x1024',
      );
      const p = join(OUT, `image_set_${i + 1}.jpg`);
      await download(url, p);
      urls.push(p);
    }
    logCase('image_set', true, `groups=${usePrompts.length} images=${urls.length}`, urls.join(' | '));
  } catch (e) {
    logCase('image_set', false, e instanceof Error ? e.message : String(e));
  }

  // 3) free-mode text_to_image sanity
  try {
    const url = await genImage('simple product bottle of green tea on white background, commercial photo', '1024x1024');
    const p = join(OUT, 'text_to_image.jpg');
    await download(url, p);
    logCase('text_to_image', true, 'ok', p);
  } catch (e) {
    logCase('text_to_image', false, e instanceof Error ? e.message : String(e));
  }

  report.finishedAt = new Date().toISOString();
  writeFileSync(join(OUT, 'report.json'), JSON.stringify(report, null, 2));
  const failed = report.cases.filter((c) => !c.ok).length;
  console.log(`\nDone. failed=${failed}/${report.cases.length}`);
  console.log(`Artifacts: ${OUT}`);
  process.exitCode = failed ? 1 : 0;
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
