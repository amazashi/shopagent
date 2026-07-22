#!/usr/bin/env node
/**
 * Models smoke test (TASK-006)
 */
const port = process.env.PORT ?? '5321';
const base = `http://127.0.0.1:${port}`;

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
  console.log('TASK-006 models smoke test\n');

  const imageModels = await request('GET', '/v1/models?featureCode=text_to_image');
  console.log(`GET /models text_to_image -> ${imageModels.status}`, `count=${imageModels.body.data?.length}`);
  if (imageModels.status !== 200 || imageModels.body.code !== 'OK') {
    process.exitCode = 1;
    return;
  }
  const gptImage = imageModels.body.data?.find((item) => item.modelId === 'gpt-image-2');
  const wanOnImage = imageModels.body.data?.find((item) => item.modelId === 'wan2.7');
  console.log('  gpt-image-2 present:', !!gptImage, 'wan2.7 absent:', !wanOnImage);
  if (!gptImage || wanOnImage) process.exitCode = 1;

  const videoModels = await request('GET', '/v1/models?featureCode=text_to_video');
  console.log(`GET /models text_to_video -> ${videoModels.status}`, `count=${videoModels.body.data?.length}`);
  const wanVideo = videoModels.body.data?.find((item) => item.modelId === 'wan2.7');
  const seedance = videoModels.body.data?.find((item) => item.modelId === 'seedance-2-pro');
  console.log('  wan2.7 present:', !!wanVideo, 'seedance enabled:', seedance?.enabled);
  if (!wanVideo || !seedance || seedance.enabled !== false) process.exitCode = 1;

  const capability = await request('GET', '/v1/models/gpt-image-2/capability');
  console.log(`GET capability gpt-image-2 -> ${capability.status}`, capability.body.data?.displayName);
  if (capability.status !== 200 || capability.body.data?.modelId !== 'gpt-image-2') process.exitCode = 1;

  const disabledCap = await request('GET', '/v1/models/seedance-2-pro/capability');
  console.log(`GET capability seedance-2-pro -> ${disabledCap.status}`, disabledCap.body.code);
  if (disabledCap.status !== 403 || disabledCap.body.code !== 'MODEL_UNAVAILABLE') process.exitCode = 1;

  const login = await request('POST', '/admin/auth/login', {
    body: { email: 'admin@shopagent.local', password: '123456' },
  });
  if (!login.body?.accessToken) {
    console.error('admin login failed', login.body);
    process.exitCode = 1;
    return;
  }
  const token = login.body.accessToken;

  const adminList = await request('GET', '/admin/models', { token });
  console.log(`GET /admin/models -> ${adminList.status}`, `items=${adminList.body?.items?.length}`);
  if (adminList.status !== 200 || !adminList.body?.items?.length) process.exitCode = 1;

  const enable = await request('PATCH', '/admin/models/seedance-2-pro', {
    token,
    body: { status: 'active' },
  });
  console.log(`PATCH enable seedance -> ${enable.status}`, enable.body?.status);
  if (enable.status !== 200 || enable.body?.status !== 'active') process.exitCode = 1;

  const enabledCap = await request('GET', '/v1/models/seedance-2-pro/capability');
  console.log(`GET capability after enable -> ${enabledCap.status}`, enabledCap.body.data?.enabled);
  if (enabledCap.status !== 200) process.exitCode = 1;

  const disable = await request('PATCH', '/admin/models/seedance-2-pro', {
    token,
    body: { status: 'inactive' },
  });
  console.log(`PATCH disable seedance -> ${disable.status}`, disable.body?.status);
  if (disable.status !== 200 || disable.body?.status !== 'inactive') process.exitCode = 1;

  if (!process.exitCode) console.log('\nAll models checks passed.');
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
