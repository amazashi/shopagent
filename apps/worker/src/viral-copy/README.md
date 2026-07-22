# Viral Copy

## Scope

| Step | Status |
|------|--------|
| validate_input | real (upload video + product images + prompt) |
| **omni_analyze** | **real Qwen3.5-Omni-Plus** if `DASHSCOPE_API_KEY` set |
| **character_branch** | Qwen-C prompts + **image F** |
| **product_ref_image** | **image E** |
| **script_rewrite** | **real Qwen-B** |
| **storyboard_loop** | **image G** + **DashScope video** per group; **last-frame → next group i2v** |
| **concat_publish** | **local FFmpeg** concat → OSS (or first-clip fallback) |

Source video: **user upload only** (web scrape deferred).

### Group continuity (i2v bridge)

After each real clip (except the last), FFmpeg extracts the last frame → OSS jpeg → next group uses it as DashScope `first_frame` (`preferMode=i2v`, remaps catalog t2v/happyhorse → `VIRAL_COPY_I2V_MODEL`).

- Soft-fail: if frame extract/upload fails, the next group falls back to storyboard/product refs.
- Disable with `VIRAL_COPY_BRIDGE_I2V=false`.

## Env

```env
DASHSCOPE_API_KEY=...
DASHSCOPE_API_BASE=https://dashscope.aliyuncs.com
DASHSCOPE_OMNI_MODEL=qwen3.5-omni-plus
DASHSCOPE_TEXT_MODEL=qwen-plus

APILIO_API_KEY=...   # or OPENAI_HK_API_KEY for sheets

# FFmpeg (concat + last-frame bridge)
# FFMPEG_PATH=D:/software/ffmpeg/bin/ffmpeg.exe
# VIRAL_COPY_FFMPEG_MOCK=true
# VIRAL_COPY_KEEP_FFMPEG_WORKDIR=true
# VIRAL_COPY_MAX_VIDEO_GROUPS=3
# VIRAL_COPY_BRIDGE_I2V=true
# VIRAL_COPY_R2V_MODEL=wan2.7-r2v
# VIRAL_COPY_I2V_MODEL=wan2.7-i2v-2026-04-25

# VIRAL_COPY_OMNI_MOCK=true
# VIRAL_COPY_IMAGE_MOCK=true
# VIRAL_COPY_VIDEO_MOCK=true
```

Worker auto-detects `D:/software/ffmpeg/bin/ffmpeg.exe` on this machine if `FFMPEG_PATH` unset.

## Offline smokes

```bash
node scripts/provider-image-smoke.mjs
node scripts/provider-video-smoke.mjs
```
