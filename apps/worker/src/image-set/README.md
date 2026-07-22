# Listing Images / 商品套图 (`image_set`)

## Flow

```
validate → Qwen 附录A 分组提示词 → loop 参考生图 (gpt-image) → publish multi assets
```

## Input (task.inputData)

- `prompt` product selling points
- `productAssetIds[]` required
- `characterAssetIds[]` / `modelAssetIds[]` optional
- `imageTypes[]` e.g. Main Image, Key Selling Points
- `region`, `language`, `platform`, `visualStyle`, `aspectRatio`, `nsfw`

## Env

```env
DASHSCOPE_API_KEY=...
APILIO_API_KEY=...   # or OPENAI_HK
# IMAGE_SET_QWEN_MOCK=true
# Listing supports all 14 selectable image categories; each selected category produces one image.
```
