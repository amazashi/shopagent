#!/usr/bin/env node

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const outputDir = resolve('test/outputs/core-e2e');
const cases = [
  'viral_copy',
  'translate',
  'viral_create',
  'image_set',
  'try_on',
  'digital_human_text',
  'digital_human_audio',
  'text_to_video',
  'image_to_video',
  'reference_video',
  'video_edit',
  'text_to_image',
  'image_edit',
  'reference_image',
];

const results = cases.map((caseName) => {
  const file = `latest-executed-${caseName}.json`;
  try {
    const report = JSON.parse(readFileSync(join(outputDir, file), 'utf8'));
    const succeeded = report.status === 'passed' && report.task?.task?.status === 'succeeded';
    return {
      case: caseName,
      status: succeeded ? 'passed' : 'blocked',
      taskId: report.task?.id || null,
      workId: report.work?.id || null,
      startedAt: report.startedAt || null,
      error: succeeded ? null : report.error || 'E2E did not reach a succeeded platform task',
      report: `test/outputs/core-e2e/${file}`,
    };
  } catch (error) {
    return {
      case: caseName,
      status: 'missing',
      taskId: null,
      workId: null,
      startedAt: null,
      error: error instanceof Error ? error.message : String(error),
      report: `test/outputs/core-e2e/${file}`,
    };
  }
});

const summary = {
  generatedAt: new Date().toISOString(),
  total: cases.length,
  passed: results.filter((item) => item.status === 'passed').length,
  blocked: results.filter((item) => item.status === 'blocked').length,
  missing: results.filter((item) => item.status === 'missing').length,
  results,
};

mkdirSync(outputDir, { recursive: true });
writeFileSync(join(outputDir, 'latest-14-workflows.json'), JSON.stringify(summary, null, 2));

console.table(
  results.map(({ case: caseName, status, taskId, error }) => ({
    case: caseName,
    status,
    taskId: taskId || '-',
    detail: error || 'platform E2E passed',
  })),
);
console.log(
  `14-workflow audit: passed=${summary.passed} blocked=${summary.blocked} missing=${summary.missing}`,
);
console.log(`Report: ${join(outputDir, 'latest-14-workflows.json')}`);

if (summary.missing > 0) process.exitCode = 1;
