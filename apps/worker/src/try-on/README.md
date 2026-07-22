# Virtual Try-On (`try_on`)

## Flow

```
角色图 + 服装/饰品(+可选背景) + 用户要求
  → Qwen 附录A 合成绘图提示词
  → 参考图生图 (gpt-image, model as primary ref)
  → 输出试衣图
```

## Input

- `modelAssetIds[]` required (character)
- `clothingAssetIds[]` required
- `backgroundAssetIds[]` optional
- `requirements`, `pose`, `backgroundEnv`, `aspectRatio`, `nsfw`

## Env

```env
DASHSCOPE_API_KEY=...
APILIO_API_KEY=...
# TRY_ON_QWEN_MOCK=true
```
