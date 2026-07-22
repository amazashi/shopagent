# Viral Create (Create Video)

Product-driven multi-step workflow (no original video). Matches 附录一「视频爆款生成」+ product diagram.

## Steps

| Step | Status |
|------|--------|
| validate_input | product images + prompt required |
| product_sheet | 附录 D + gpt-image (edits) |
| character_branch | disable → skip; upload → E; else Qwen B + txt2img (+ C seedance annex) |
| script_plan | 附录 A Qwen (global + groups) |
| storyboard_loop | 附录 F storyboard + DashScope video |
| concat_publish | FFmpeg (shared with viral_copy) |

## Env

Same keys as viral_copy (`DASHSCOPE_*`, image channels, `FFMPEG_PATH`).

```env
# VIRAL_CREATE_QWEN_MOCK=true
# VIRAL_CREATE_IMAGE_MOCK=true
# VIRAL_CREATE_MAX_VIDEO_GROUPS=3
```
