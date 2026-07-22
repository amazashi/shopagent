/**
 * Local FFmpeg helpers for viral_copy concat_publish.
 * Prefers FFMPEG_PATH, then common Windows install, then PATH `ffmpeg`.
 */

import { spawn } from 'node:child_process';
import { createWriteStream, existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';

export function resolveFfmpegPath(): string {
  const fromEnv = process.env.FFMPEG_PATH?.trim();
  if (fromEnv && existsSync(fromEnv)) return fromEnv;

  const candidates = [
    'D:/software/ffmpeg/bin/ffmpeg.exe',
    'D:\\software\\ffmpeg\\bin\\ffmpeg.exe',
    '/d/software/ffmpeg/bin/ffmpeg.exe',
    'C:/ffmpeg/bin/ffmpeg.exe',
    '/usr/bin/ffmpeg',
    '/usr/local/bin/ffmpeg',
  ];
  for (const p of candidates) {
    if (existsSync(p)) return p;
  }
  return process.env.FFMPEG_BIN?.trim() || 'ffmpeg';
}

export function isFfmpegAvailable(): boolean {
  if (process.env.VIRAL_COPY_FFMPEG_MOCK === 'true') return false;
  const path = resolveFfmpegPath();
  if (path !== 'ffmpeg' && existsSync(path)) return true;
  // PATH binary — assume available; spawn will fail if not
  return path === 'ffmpeg' || existsSync(path);
}

function runProcess(
  bin: string,
  args: string[],
  opts?: { cwd?: string; timeoutMs?: number },
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(bin, args, {
      cwd: opts?.cwd,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    const timer =
      opts?.timeoutMs && opts.timeoutMs > 0
        ? setTimeout(() => {
            child.kill('SIGKILL');
            reject(new Error(`ffmpeg timeout after ${opts.timeoutMs}ms`));
          }, opts.timeoutMs)
        : null;

    child.stdout.on('data', (d) => {
      stdout += String(d);
    });
    child.stderr.on('data', (d) => {
      stderr += String(d);
    });
    child.on('error', (err) => {
      if (timer) clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code) => {
      if (timer) clearTimeout(timer);
      resolvePromise({ code: code ?? 1, stdout, stderr });
    });
  });
}

export async function downloadToFile(url: string, destPath: string): Promise<void> {
  if (url.startsWith('data:')) {
    const match = url.match(/^data:([^;]+);base64,(.+)$/);
    if (!match) throw new Error('Invalid data URL');
    await writeFile(destPath, Buffer.from(match[2], 'base64'));
    return;
  }
  if (url.startsWith('file://')) {
    const fs = await import('node:fs/promises');
    const src = url.replace(/^file:\/\//, '');
    await fs.copyFile(src, destPath);
    return;
  }

  const response = await fetch(url, {
    signal: AbortSignal.timeout(Number(process.env.FFMPEG_DOWNLOAD_TIMEOUT_MS ?? 180_000)),
  });
  if (!response.ok) {
    throw new Error(`download failed HTTP ${response.status} for ${url.slice(0, 120)}`);
  }
  if (!response.body) {
    const buf = Buffer.from(await response.arrayBuffer());
    await writeFile(destPath, buf);
    return;
  }
  // Node 18+ Readable.fromWeb
  const nodeStream = Readable.fromWeb(response.body as import('node:stream/web').ReadableStream);
  await pipeline(nodeStream, createWriteStream(destPath));
}

/**
 * Re-encode a clip to a common H.264/AAC baseline for reliable concat.
 */
async function normalizeClip(
  ffmpeg: string,
  inputPath: string,
  outputPath: string,
): Promise<void> {
  const args = [
    '-y',
    '-i',
    inputPath,
    '-vf',
    'scale=720:1280:force_original_aspect_ratio=decrease,pad=720:1280:(ow-iw)/2:(oh-ih)/2,setsar=1',
    '-r',
    '24',
    '-c:v',
    'libx264',
    '-preset',
    process.env.FFMPEG_PRESET?.trim() || 'veryfast',
    '-crf',
    process.env.FFMPEG_CRF?.trim() || '23',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-b:a',
    '128k',
    '-ar',
    '44100',
    '-ac',
    '2',
    '-movflags',
    '+faststart',
    outputPath,
  ];
  // If no audio stream, still ok — ffmpeg will error; retry without audio map
  let result = await runProcess(ffmpeg, args, {
    timeoutMs: Number(process.env.FFMPEG_NORMALIZE_TIMEOUT_MS ?? 300_000),
  });
  if (result.code !== 0) {
    const noAudioArgs = [
      '-y',
      '-i',
      inputPath,
      '-vf',
      'scale=720:1280:force_original_aspect_ratio=decrease,pad=720:1280:(ow-iw)/2:(oh-ih)/2,setsar=1',
      '-r',
      '24',
      '-c:v',
      'libx264',
      '-preset',
      process.env.FFMPEG_PRESET?.trim() || 'veryfast',
      '-crf',
      process.env.FFMPEG_CRF?.trim() || '23',
      '-pix_fmt',
      'yuv420p',
      '-an',
      '-movflags',
      '+faststart',
      outputPath,
    ];
    result = await runProcess(ffmpeg, noAudioArgs, {
      timeoutMs: Number(process.env.FFMPEG_NORMALIZE_TIMEOUT_MS ?? 300_000),
    });
    if (result.code !== 0) {
      throw new Error(
        `ffmpeg normalize failed: ${result.stderr.slice(-800) || result.stdout.slice(-400)}`,
      );
    }
  }
}

export type ConcatVideosResult = {
  outputPath: string;
  workDir: string;
  ffmpeg: string;
  clipCount: number;
};

/**
 * Download clip URLs, normalize, concat demuxer → single mp4.
 * Caller should delete workDir when done (or we auto-clean on success if requested).
 */
export async function concatVideoUrls(
  clipUrls: string[],
  opts?: { workDir?: string; keepWorkDir?: boolean },
): Promise<ConcatVideosResult> {
  const urls = clipUrls.filter((u) => typeof u === 'string' && u.trim().length > 0);
  if (urls.length === 0) {
    throw new Error('concatVideoUrls: no clip urls');
  }

  const ffmpeg = resolveFfmpegPath();
  const workDir =
    opts?.workDir ||
    (await mkdtemp(join(tmpdir(), 'shopagent-viral-concat-')));

  await mkdir(workDir, { recursive: true });

  try {
    if (urls.length === 1) {
      // Still normalize single clip for consistent output
      const raw = join(workDir, 'raw_0.mp4');
      const out = join(workDir, 'final.mp4');
      await downloadToFile(urls[0], raw);
      await normalizeClip(ffmpeg, raw, out);
      return { outputPath: out, workDir, ffmpeg, clipCount: 1 };
    }

    const listLines: string[] = [];
    for (let i = 0; i < urls.length; i += 1) {
      const raw = join(workDir, `raw_${i}.mp4`);
      const norm = join(workDir, `norm_${i}.mp4`);
      await downloadToFile(urls[i], raw);
      await normalizeClip(ffmpeg, raw, norm);
      // concat demuxer wants forward slashes / escaped path
      const safe = norm.replace(/\\/g, '/').replace(/'/g, "'\\''");
      listLines.push(`file '${safe}'`);
    }

    const listPath = join(workDir, 'list.txt');
    await writeFile(listPath, `${listLines.join('\n')}\n`, 'utf8');
    const out = join(workDir, 'final.mp4');

    const concatArgs = [
      '-y',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      listPath,
      '-c',
      'copy',
      '-movflags',
      '+faststart',
      out,
    ];
    const result = await runProcess(ffmpeg, concatArgs, {
      timeoutMs: Number(process.env.FFMPEG_CONCAT_TIMEOUT_MS ?? 300_000),
    });
    if (result.code !== 0) {
      // re-encode concat fallback
      const reArgs = [
        '-y',
        '-f',
        'concat',
        '-safe',
        '0',
        '-i',
        listPath,
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '23',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-movflags',
        '+faststart',
        out,
      ];
      const re = await runProcess(ffmpeg, reArgs, {
        timeoutMs: Number(process.env.FFMPEG_CONCAT_TIMEOUT_MS ?? 300_000),
      });
      if (re.code !== 0) {
        throw new Error(`ffmpeg concat failed: ${re.stderr.slice(-800)}`);
      }
    }

    return { outputPath: out, workDir, ffmpeg, clipCount: urls.length };
  } catch (error) {
    if (!opts?.keepWorkDir) {
      await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
    }
    throw error;
  }
}

export async function cleanupWorkDir(workDir: string | undefined) {
  if (!workDir) return;
  await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
}

/** Extract last frame of a local video as jpeg (for i2v group continuity). */
export async function extractLastFrame(
  videoPath: string,
  outputJpeg: string,
): Promise<string> {
  const ffmpeg = resolveFfmpegPath();
  const attempts = [
    // Prefer near-end seek
    ['-y', '-sseof', '-0.15', '-i', videoPath, '-frames:v', '1', '-q:v', '2', outputJpeg],
    // Broader near-end window for short clips
    ['-y', '-sseof', '-1', '-i', videoPath, '-frames:v', '1', '-q:v', '2', outputJpeg],
  ];
  let lastErr = '';
  for (const args of attempts) {
    const result = await runProcess(ffmpeg, args, {
      timeoutMs: Number(process.env.FFMPEG_FRAME_TIMEOUT_MS ?? 60_000),
    });
    if (result.code === 0 && existsSync(outputJpeg)) {
      return outputJpeg;
    }
    lastErr = result.stderr.slice(-400);
  }
  throw new Error(`extractLastFrame failed: ${lastErr}`);
}

/**
 * Download a clip URL and extract its last frame to a jpeg on disk.
 * Caller should cleanup `workDir` when done.
 */
export async function extractLastFrameFromVideoUrl(
  videoUrl: string,
  opts?: { workDir?: string },
): Promise<{ jpegPath: string; workDir: string }> {
  if (!videoUrl?.trim()) {
    throw new Error('extractLastFrameFromVideoUrl: empty video url');
  }
  if (process.env.VIRAL_COPY_FFMPEG_MOCK === 'true') {
    throw new Error('extractLastFrameFromVideoUrl: ffmpeg mock enabled');
  }
  if (!isFfmpegAvailable()) {
    throw new Error('extractLastFrameFromVideoUrl: ffmpeg not available');
  }

  const workDir =
    opts?.workDir ||
    (await mkdtemp(join(tmpdir(), 'shopagent-viral-frame-')));
  await mkdir(workDir, { recursive: true });

  const raw = join(workDir, 'clip_for_frame.mp4');
  const jpeg = join(workDir, 'last_frame.jpg');
  try {
    await downloadToFile(videoUrl, raw);
    await extractLastFrame(raw, jpeg);
    return { jpegPath: jpeg, workDir };
  } catch (error) {
    if (!opts?.workDir) {
      await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
    }
    throw error;
  }
}

export function resolveLocalWorkRoot(): string {
  const root = process.env.VIRAL_COPY_WORK_DIR?.trim();
  if (root) return resolve(root);
  return join(tmpdir(), 'shopagent-viral-copy');
}

export async function ensureEmptySubdir(parent: string, name: string): Promise<string> {
  const dir = join(parent, name);
  await mkdir(dir, { recursive: true });
  // clear old files if any
  const files = await readdir(dir).catch(() => [] as string[]);
  for (const f of files) {
    await rm(join(dir, f), { recursive: true, force: true }).catch(() => undefined);
  }
  return dir;
}
