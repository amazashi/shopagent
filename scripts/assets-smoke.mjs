#!/usr/bin/env node
/**
 * Assets smoke test (TASK-005) — local storage, no OSS required
 */
const port = process.env.PORT ?? '5321';
const base = `http://127.0.0.1:${port}/v1`;

async function request(method, path, { body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, body: json };
}

async function main() {
  const provider = process.env.STORAGE_PROVIDER ?? 'local';
  console.log(`TASK-005 assets smoke test (STORAGE_PROVIDER=${provider})\n`);

  const login = await request('POST', '/auth/login', {
    body: { email: 'demo@shopagent.test', password: '123456' },
  });
  if (login.status !== 200 || !login.body.data?.tokens?.accessToken) {
    console.error('login failed', login.body);
    process.exitCode = 1;
    return;
  }
  const token = login.body.data.tokens.accessToken;
  console.log('login -> ok');

  const badMime = await request('POST', '/assets/upload-url', {
    token,
    body: {
      fileName: 'test.gif',
      mimeType: 'image/gif',
      size: 1024,
      purpose: 'product',
    },
  });
  console.log(`upload-url bad mime -> ${badMime.status}`, badMime.body.code);
  if (badMime.status !== 400 || badMime.body.code !== 'VALIDATION_ERROR') process.exitCode = 1;

  const badSize = await request('POST', '/assets/upload-url', {
    token,
    body: {
      fileName: 'big.png',
      mimeType: 'image/png',
      size: 11 * 1024 * 1024,
      purpose: 'product',
    },
  });
  console.log(`upload-url oversize -> ${badSize.status}`, badSize.body.code);
  if (badSize.status !== 413 && badSize.status !== 400) process.exitCode = 1;

  const intent = await request('POST', '/assets/upload-url', {
    token,
    body: {
      fileName: 'sample.png',
      mimeType: 'image/png',
      size: 2048,
      purpose: 'reference',
    },
  });
  console.log(`upload-url -> ${intent.status}`, intent.body.data?.uploadUrl);
  const isLocal = provider === 'local';
  if (
    intent.status !== 200 ||
    !intent.body.data?.assetId ||
    (isLocal && !intent.body.data?.uploadUrl?.startsWith('mock://')) ||
    (!isLocal && !intent.body.data?.uploadUrl?.startsWith('https://'))
  ) {
    process.exitCode = 1;
    return;
  }

  const assetId = intent.body.data.assetId;

  if (!isLocal) {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    );
    const putRes = await fetch(intent.body.data.uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': 'image/png',
        ...(intent.body.data.headers ?? {}),
      },
      body: png,
    });
    console.log(`oss PUT -> ${putRes.status}`);
    if (!putRes.ok) {
      process.exitCode = 1;
      return;
    }
  }

  const complete = await request('POST', '/assets/complete', {
    token,
    body: { assetId },
  });
  console.log(`complete -> ${complete.status}`, complete.body.data?.status, complete.body.data?.previewUrl?.slice(0, 40));
  if (
    complete.status !== 200 ||
    complete.body.data?.status !== 'ready' ||
    !complete.body.data?.previewUrl?.startsWith('http')
  ) {
    process.exitCode = 1;
    return;
  }

  const list = await request('GET', '/assets?kind=image', { token });
  console.log(`list -> ${list.status}`, `items=${list.body.data?.items?.length}`);
  if (list.status !== 200 || !list.body.data?.items?.some((i) => i.id === assetId)) {
    process.exitCode = 1;
  }

  const getOne = await request('GET', `/assets/${assetId}`, { token });
  console.log(`get -> ${getOne.status}`, getOne.body.data?.id);
  if (getOne.status !== 200 || getOne.body.data?.id !== assetId) process.exitCode = 1;

  const removed = await request('DELETE', `/assets/${assetId}`, { token });
  console.log(`delete -> ${removed.status}`, removed.body.code);
  if (removed.status !== 200 || removed.body.code !== 'OK') process.exitCode = 1;

  const gone = await request('GET', `/assets/${assetId}`, { token });
  console.log(`get after delete -> ${gone.status}`, gone.body.code);
  if (gone.status !== 400 && gone.status !== 404) process.exitCode = 1;

  const videoPayload = {
    fileName: 'upload-slot-test.mp4',
    mimeType: 'video/mp4',
    size: 1024,
    purpose: 'video',
  };
  const firstVideo = await request('POST', '/assets/upload-url', {
    token,
    body: videoPayload,
  });
  console.log(`video upload slot -> ${firstVideo.status}`, firstVideo.body.code);
  if (firstVideo.status !== 200 || !firstVideo.body.data?.assetId) {
    process.exitCode = 1;
    return;
  }

  const concurrentVideo = await request('POST', '/assets/upload-url', {
    token,
    body: videoPayload,
  });
  console.log(
    `concurrent video slot -> ${concurrentVideo.status}`,
    concurrentVideo.body.code,
  );
  if (concurrentVideo.status !== 400 || concurrentVideo.body.code !== 'VALIDATION_ERROR') {
    process.exitCode = 1;
  }

  await request('DELETE', `/assets/${firstVideo.body.data.assetId}`, { token });
  const retriedVideo = await request('POST', '/assets/upload-url', {
    token,
    body: videoPayload,
  });
  console.log(`video retry after cleanup -> ${retriedVideo.status}`, retriedVideo.body.code);
  if (retriedVideo.status !== 200 || !retriedVideo.body.data?.assetId) {
    process.exitCode = 1;
    return;
  }
  await request('DELETE', `/assets/${retriedVideo.body.data.assetId}`, { token });

  if (!process.exitCode) console.log('\nAll assets checks passed.');
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
