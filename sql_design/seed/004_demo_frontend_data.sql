-- ShopAgent demo pseudo data for frontend display
-- User demo@shopagent.test (id=1002): tasks, works, assets, point ledger
-- Safe to re-run: deletes previous demo_seed_* rows for user 1002 then re-inserts

SET NAMES utf8mb4;

-- ---------------------------------------------------------------------------
-- Clean previous demo seed for demo user
-- ---------------------------------------------------------------------------
DELETE FROM work_assets WHERE work_id BETWEEN 920000000000010001 AND 920000000000019999;
DELETE FROM works WHERE id BETWEEN 920000000000010001 AND 920000000000019999 AND user_id = 1002;
DELETE FROM generation_tasks WHERE id BETWEEN 920000000000010001 AND 920000000000019999 AND user_id = 1002;
DELETE FROM media_assets WHERE id BETWEEN 920000000000010001 AND 920000000000019999 AND user_id = 1002;
DELETE FROM point_transactions WHERE id BETWEEN 920000000000010001 AND 920000000000019999 AND user_id = 1002;

-- Ensure demo balance looks healthy for testing
UPDATE point_accounts
SET available_points = 48680,
    frozen_points = 40,
    total_recharge_points = 55000,
    total_consumed_points = 6280,
    version = version + 1,
    updated_at = NOW()
WHERE user_id = 1002;

-- ---------------------------------------------------------------------------
-- Media assets (public unsplash URLs for preview — not real OSS objects)
-- ---------------------------------------------------------------------------
INSERT INTO media_assets (
  id, user_id, storage_provider, bucket, object_key, url, media_type, mime_type,
  file_size, width, height, duration_seconds, source_type, is_temporary, status, created_at
) VALUES
  (920000000000010001, 1002, 'cdn', 'demo', 'demo/img/product-1.jpg',
   'https://images.unsplash.com/photo-1509440159596-0249088772ff?w=800&h=1000&fit=crop',
   'image', 'image/jpeg', 240000, 800, 1000, NULL, 'ai_output', 0, 'active', DATE_SUB(NOW(), INTERVAL 5 DAY)),
  (920000000000010002, 1002, 'cdn', 'demo', 'demo/img/product-2.jpg',
   'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=800&h=1000&fit=crop',
   'image', 'image/jpeg', 220000, 800, 1000, NULL, 'ai_output', 0, 'active', DATE_SUB(NOW(), INTERVAL 4 DAY)),
  (920000000000010003, 1002, 'cdn', 'demo', 'demo/img/model-1.jpg',
   'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=800&h=1000&fit=crop',
   'image', 'image/jpeg', 260000, 800, 1000, NULL, 'ai_output', 0, 'active', DATE_SUB(NOW(), INTERVAL 3 DAY)),
  (920000000000010004, 1002, 'cdn', 'demo', 'demo/img/portrait-1.jpg',
   'https://images.unsplash.com/photo-1612872087720-bb876e2e67d1?w=800&h=1000&fit=crop',
   'image', 'image/jpeg', 210000, 800, 1000, NULL, 'ai_output', 0, 'active', DATE_SUB(NOW(), INTERVAL 2 DAY)),
  (920000000000010005, 1002, 'cdn', 'demo', 'demo/img/scene-1.jpg',
   'https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=800&h=1000&fit=crop',
   'image', 'image/jpeg', 230000, 800, 1000, NULL, 'ai_output', 0, 'active', DATE_SUB(NOW(), INTERVAL 1 DAY)),
  (920000000000010006, 1002, 'cdn', 'demo', 'demo/video/thumb-1.jpg',
   'https://images.unsplash.com/photo-1492144534655-ae79c964c9d7?w=800&h=1000&fit=crop',
   'image', 'image/jpeg', 180000, 800, 1000, NULL, 'ai_output', 0, 'active', DATE_SUB(NOW(), INTERVAL 12 HOUR)),
  (920000000000010007, 1002, 'cdn', 'demo', 'demo/video/thumb-2.jpg',
   'https://images.unsplash.com/photo-1593508519258-8baa2147e455?w=800&h=1000&fit=crop',
   'image', 'image/jpeg', 190000, 800, 1000, NULL, 'ai_output', 0, 'active', DATE_SUB(NOW(), INTERVAL 6 HOUR)),
  (920000000000010008, 1002, 'cdn', 'demo', 'demo/img/fusion-1.jpg',
   'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?w=800&h=1000&fit=crop',
   'image', 'image/jpeg', 200000, 800, 1000, NULL, 'ai_output', 0, 'active', DATE_SUB(NOW(), INTERVAL 3 HOUR)),
  (920000000000010009, 1002, 'cdn', 'demo', 'demo/img/ref-upload-1.jpg',
   'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=600&h=600&fit=crop',
   'image', 'image/jpeg', 150000, 600, 600, NULL, 'user_upload', 0, 'active', DATE_SUB(NOW(), INTERVAL 2 DAY)),
  (920000000000010010, 1002, 'cdn', 'demo', 'demo/img/ref-upload-2.jpg',
   'https://images.unsplash.com/photo-1572635196237-14b3f281503f?w=600&h=600&fit=crop',
   'image', 'image/jpeg', 140000, 600, 600, NULL, 'user_upload', 0, 'active', DATE_SUB(NOW(), INTERVAL 1 DAY));

-- ---------------------------------------------------------------------------
-- Generation tasks (history queue)
-- feature_id / model_id from seed: 3001 text_to_image, 3004 text_to_video, ...
-- model 4001 gpt-image-2, 4104 wan2.7-t2v
-- ---------------------------------------------------------------------------
INSERT INTO generation_tasks (
  id, task_no, user_id, feature_id, selected_model_id, title, status, settlement_status,
  priority, input_data, output_data, pricing_snapshot, feature_snapshot,
  estimated_points, frozen_points, consumed_points, progress, nsfw_mode,
  error_code, error_message, started_at, finished_at, created_at, updated_at
) VALUES
-- 1 succeeded text_to_image
(920000000000010101, 'task_demo_t2i_001', 1002, 3001, 4001, 'Demo red sneakers hero',
 'succeeded', 'settled', 100,
 '{"prompt":"premium red sneakers product photo, white background","aspectRatio":"1:1"}',
 '{"assetIds":["asset_920000000000010001"],"previewUrl":"https://images.unsplash.com/photo-1509440159596-0249088772ff?w=800&h=1000&fit=crop"}',
 '{"basePoints":20,"quantity":1,"estimatedPoints":20}',
 '{"featureCode":"text_to_image","modelCode":"gpt-image-2"}',
 20, 0, 20, 100, 0, NULL, NULL,
 DATE_SUB(NOW(), INTERVAL 5 DAY), DATE_SUB(NOW(), INTERVAL 5 DAY), DATE_SUB(NOW(), INTERVAL 5 DAY), DATE_SUB(NOW(), INTERVAL 5 DAY)),

-- 2 succeeded image_set (listing)
(920000000000010102, 'task_demo_listing_001', 1002, 3011, 4001, 'Listing set: wireless earbuds',
 'succeeded', 'settled', 100,
 '{"prompt":"wireless earbuds listing set","imageTypes":["main-image","usage-scenarios","key-selling-points","multi-angle"],"quantity":4}',
 '{"assetIds":["asset_920000000000010002","asset_920000000000010005"],"previewUrl":"https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=800&h=1000&fit=crop"}',
 '{"basePoints":20,"quantity":4,"estimatedPoints":80}',
 '{"featureCode":"image_set","modelCode":"gpt-image-2"}',
 80, 0, 80, 100, 0, NULL, NULL,
 DATE_SUB(NOW(), INTERVAL 4 DAY), DATE_SUB(NOW(), INTERVAL 4 DAY), DATE_SUB(NOW(), INTERVAL 4 DAY), DATE_SUB(NOW(), INTERVAL 4 DAY)),

-- 3 succeeded try_on
(920000000000010103, 'task_demo_tryon_001', 1002, 3012, 4001, 'Virtual try-on summer dress',
 'succeeded', 'settled', 100,
 '{"requirements":"model wearing summer dress","productAssetIds":["asset_920000000000010009"]}',
 '{"assetIds":["asset_920000000000010003"],"previewUrl":"https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=800&h=1000&fit=crop"}',
 '{"basePoints":25,"quantity":1,"estimatedPoints":25}',
 '{"featureCode":"try_on","modelCode":"gpt-image-2"}',
 25, 0, 25, 100, 0, NULL, NULL,
 DATE_SUB(NOW(), INTERVAL 3 DAY), DATE_SUB(NOW(), INTERVAL 3 DAY), DATE_SUB(NOW(), INTERVAL 3 DAY), DATE_SUB(NOW(), INTERVAL 3 DAY)),

-- 4 succeeded text_to_video (preview thumb only)
(920000000000010104, 'task_demo_t2v_001', 1002, 3004, 4104, 'Cat walking on grass (demo video)',
 'succeeded', 'settled', 100,
 '{"prompt":"a cat walking slowly on green grass","duration":5,"resolution":"720P"}',
 '{"assetIds":["asset_920000000000010006"],"previewUrl":"https://images.unsplash.com/photo-1492144534655-ae79c964c9d7?w=800&h=1000&fit=crop"}',
 '{"basePoints":68,"duration":5,"estimatedPoints":68}',
 '{"featureCode":"text_to_video","modelCode":"wan2.7-t2v"}',
 68, 0, 68, 100, 0, NULL, NULL,
 DATE_SUB(NOW(), INTERVAL 2 DAY), DATE_SUB(NOW(), INTERVAL 2 DAY), DATE_SUB(NOW(), INTERVAL 2 DAY), DATE_SUB(NOW(), INTERVAL 2 DAY)),

-- 5 succeeded viral_create (demo)
(920000000000010105, 'task_demo_viral_001', 1002, 3014, 4104, 'Viral create: kitchen gadget',
 'succeeded', 'settled', 100,
 '{"prompt":"viral kitchen gadget showcase 15s"}',
 '{"assetIds":["asset_920000000000010007"],"previewUrl":"https://images.unsplash.com/photo-1593508519258-8baa2147e455?w=800&h=1000&fit=crop"}',
 '{"basePoints":120,"featureMultiplier":1.5,"estimatedPoints":180}',
 '{"featureCode":"viral_create","modelCode":"wan2.7-t2v"}',
 180, 0, 180, 100, 0, NULL, NULL,
 DATE_SUB(NOW(), INTERVAL 36 HOUR), DATE_SUB(NOW(), INTERVAL 36 HOUR), DATE_SUB(NOW(), INTERVAL 36 HOUR), DATE_SUB(NOW(), INTERVAL 36 HOUR)),

-- 6 succeeded image fusion / reference
(920000000000010106, 'task_demo_fusion_001', 1002, 3003, 4001, 'Reference fusion fashion look',
 'succeeded', 'settled', 100,
 '{"prompt":"fashion lookbook fusion","referenceAssetIds":["asset_920000000000010009","asset_920000000000010010"]}',
 '{"assetIds":["asset_920000000000010008"],"previewUrl":"https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?w=800&h=1000&fit=crop"}',
 '{"basePoints":22,"estimatedPoints":22}',
 '{"featureCode":"reference_image","modelCode":"gpt-image-2"}',
 22, 0, 22, 100, 0, NULL, NULL,
 DATE_SUB(NOW(), INTERVAL 20 HOUR), DATE_SUB(NOW(), INTERVAL 20 HOUR), DATE_SUB(NOW(), INTERVAL 20 HOUR), DATE_SUB(NOW(), INTERVAL 20 HOUR)),

-- 7 succeeded portrait
(920000000000010107, 'task_demo_t2i_002', 1002, 3001, 4001, 'Studio portrait soft light',
 'succeeded', 'settled', 100,
 '{"prompt":"studio portrait soft light, commercial"}',
 '{"assetIds":["asset_920000000000010004"],"previewUrl":"https://images.unsplash.com/photo-1612872087720-bb876e2e67d1?w=800&h=1000&fit=crop"}',
 '{"basePoints":20,"estimatedPoints":20}',
 '{"featureCode":"text_to_image","modelCode":"gpt-image-2"}',
 20, 0, 20, 100, 0, NULL, NULL,
 DATE_SUB(NOW(), INTERVAL 10 HOUR), DATE_SUB(NOW(), INTERVAL 10 HOUR), DATE_SUB(NOW(), INTERVAL 10 HOUR), DATE_SUB(NOW(), INTERVAL 10 HOUR)),

-- 8 running (show generating in queue)
(920000000000010108, 'task_demo_running_001', 1002, 3001, 4001, 'Generating: ceramic mug set',
 'running', 'frozen', 100,
 '{"prompt":"ceramic mug product set on marble"}',
 NULL,
 '{"basePoints":20,"estimatedPoints":20}',
 '{"featureCode":"text_to_image","modelCode":"gpt-image-2"}',
 20, 20, 0, 42, 0, NULL, NULL,
 DATE_SUB(NOW(), INTERVAL 8 MINUTE), NULL, DATE_SUB(NOW(), INTERVAL 10 MINUTE), NOW()),

-- 9 queued
(920000000000010109, 'task_demo_queued_001', 1002, 3004, 4104, 'Queued: beach product video',
 'queued', 'frozen', 100,
 '{"prompt":"beach product lifestyle video 5s","duration":5}',
 NULL,
 '{"basePoints":68,"estimatedPoints":68}',
 '{"featureCode":"text_to_video","modelCode":"wan2.7-t2v"}',
 68, 20, 0, 0, 0, NULL, NULL,
 NULL, NULL, DATE_SUB(NOW(), INTERVAL 3 MINUTE), NOW()),

-- 10 failed
(920000000000010110, 'task_demo_failed_001', 1002, 3001, 4001, 'Failed: NSFW blocked demo',
 'failed', 'released', 100,
 '{"prompt":"blocked content demo"}',
 NULL,
 '{"basePoints":20,"estimatedPoints":20}',
 '{"featureCode":"text_to_image","modelCode":"gpt-image-2"}',
 20, 0, 0, 15, 0, 'CONTENT_POLICY', 'Demo failure: content policy simulation',
 DATE_SUB(NOW(), INTERVAL 2 DAY), DATE_SUB(NOW(), INTERVAL 2 DAY), DATE_SUB(NOW(), INTERVAL 2 DAY), DATE_SUB(NOW(), INTERVAL 2 DAY)),

-- 11 cancelled
(920000000000010111, 'task_demo_cancel_001', 1002, 3013, 4104, 'Cancelled: viral copy draft',
 'cancelled', 'released', 100,
 '{"prompt":"viral copy cancelled by user"}',
 NULL,
 '{"basePoints":100,"estimatedPoints":100}',
 '{"featureCode":"viral_copy","modelCode":"wan2.7-t2v"}',
 100, 0, 0, 0, 0, NULL, NULL,
 DATE_SUB(NOW(), INTERVAL 1 DAY), DATE_SUB(NOW(), INTERVAL 1 DAY), DATE_SUB(NOW(), INTERVAL 1 DAY), DATE_SUB(NOW(), INTERVAL 1 DAY)),

-- 12 succeeded translate placeholder
(920000000000010112, 'task_demo_translate_001', 1002, 3015, 4104, 'Translate demo cn→en',
 'succeeded', 'settled', 100,
 '{"sourceLang":"zh","targetLang":"en"}',
 '{"assetIds":["asset_920000000000010007"],"previewUrl":"https://images.unsplash.com/photo-1593508519258-8baa2147e455?w=800&h=1000&fit=crop"}',
 '{"basePoints":50,"estimatedPoints":50}',
 '{"featureCode":"translate","modelCode":"wan2.7-t2v"}',
 50, 0, 50, 100, 0, NULL, NULL,
 DATE_SUB(NOW(), INTERVAL 8 HOUR), DATE_SUB(NOW(), INTERVAL 8 HOUR), DATE_SUB(NOW(), INTERVAL 8 HOUR), DATE_SUB(NOW(), INTERVAL 8 HOUR));

-- ---------------------------------------------------------------------------
-- Works (My / works list)
-- ---------------------------------------------------------------------------
INSERT INTO works (
  id, user_id, task_id, work_type, title, cover_asset_id, final_asset_id,
  visibility, status, created_at, updated_at
) VALUES
  (920000000000010201, 1002, 920000000000010101, 'image', 'Red sneakers hero', 920000000000010001, 920000000000010001, 'private', 'ready', DATE_SUB(NOW(), INTERVAL 5 DAY), DATE_SUB(NOW(), INTERVAL 5 DAY)),
  (920000000000010202, 1002, 920000000000010102, 'image_set', 'Earbuds listing set', 920000000000010002, 920000000000010002, 'private', 'ready', DATE_SUB(NOW(), INTERVAL 4 DAY), DATE_SUB(NOW(), INTERVAL 4 DAY)),
  (920000000000010203, 1002, 920000000000010103, 'image', 'Try-on summer dress', 920000000000010003, 920000000000010003, 'private', 'ready', DATE_SUB(NOW(), INTERVAL 3 DAY), DATE_SUB(NOW(), INTERVAL 3 DAY)),
  (920000000000010204, 1002, 920000000000010104, 'video', 'Cat grass video', 920000000000010006, 920000000000010006, 'private', 'ready', DATE_SUB(NOW(), INTERVAL 2 DAY), DATE_SUB(NOW(), INTERVAL 2 DAY)),
  (920000000000010205, 1002, 920000000000010105, 'video', 'Kitchen gadget viral', 920000000000010007, 920000000000010007, 'private', 'ready', DATE_SUB(NOW(), INTERVAL 36 HOUR), DATE_SUB(NOW(), INTERVAL 36 HOUR)),
  (920000000000010206, 1002, 920000000000010106, 'image', 'Fashion fusion', 920000000000010008, 920000000000010008, 'private', 'ready', DATE_SUB(NOW(), INTERVAL 20 HOUR), DATE_SUB(NOW(), INTERVAL 20 HOUR)),
  (920000000000010207, 1002, 920000000000010107, 'image', 'Studio portrait', 920000000000010004, 920000000000010004, 'private', 'ready', DATE_SUB(NOW(), INTERVAL 10 HOUR), DATE_SUB(NOW(), INTERVAL 10 HOUR)),
  (920000000000010208, 1002, 920000000000010112, 'video', 'Translated clip', 920000000000010007, 920000000000010007, 'private', 'ready', DATE_SUB(NOW(), INTERVAL 8 HOUR), DATE_SUB(NOW(), INTERVAL 8 HOUR));

INSERT INTO work_assets (id, work_id, asset_id, asset_role, sort_order, created_at) VALUES
  (920000000000010301, 920000000000010201, 920000000000010001, 'final', 0, DATE_SUB(NOW(), INTERVAL 5 DAY)),
  (920000000000010302, 920000000000010202, 920000000000010002, 'cover', 0, DATE_SUB(NOW(), INTERVAL 4 DAY)),
  (920000000000010303, 920000000000010202, 920000000000010005, 'gallery', 1, DATE_SUB(NOW(), INTERVAL 4 DAY)),
  (920000000000010304, 920000000000010203, 920000000000010003, 'final', 0, DATE_SUB(NOW(), INTERVAL 3 DAY)),
  (920000000000010305, 920000000000010204, 920000000000010006, 'cover', 0, DATE_SUB(NOW(), INTERVAL 2 DAY)),
  (920000000000010306, 920000000000010205, 920000000000010007, 'cover', 0, DATE_SUB(NOW(), INTERVAL 36 HOUR)),
  (920000000000010307, 920000000000010206, 920000000000010008, 'final', 0, DATE_SUB(NOW(), INTERVAL 20 HOUR)),
  (920000000000010308, 920000000000010207, 920000000000010004, 'final', 0, DATE_SUB(NOW(), INTERVAL 10 HOUR)),
  (920000000000010309, 920000000000010208, 920000000000010007, 'cover', 0, DATE_SUB(NOW(), INTERVAL 8 HOUR));

-- ---------------------------------------------------------------------------
-- Point transactions (My page ledger)
-- ---------------------------------------------------------------------------
INSERT INTO point_transactions (
  id, user_id, transaction_no, idempotency_key, type,
  change_available, change_frozen, balance_available, balance_frozen,
  related_type, related_id, remark, created_at
) VALUES
  (920000000000010401, 1002, 'ptx_demo_topup_1', 'demo:topup:1', 'admin_adjust',
   50000, 0, 50000, 0, 'admin', 9001, 'Initial demo grant', DATE_SUB(NOW(), INTERVAL 10 DAY)),
  (920000000000010402, 1002, 'ptx_demo_topup_2', 'demo:topup:2', 'admin_adjust',
   5000, 0, 55000, 0, 'admin', 9001, 'QA bonus pack', DATE_SUB(NOW(), INTERVAL 7 DAY)),
  (920000000000010403, 1002, 'ptx_demo_c1', 'demo:consume:101', 'consume',
   -20, 0, 54980, 0, 'task', 920000000000010101, 'text_to_image · sneakers', DATE_SUB(NOW(), INTERVAL 5 DAY)),
  (920000000000010404, 1002, 'ptx_demo_c2', 'demo:consume:102', 'consume',
   -80, 0, 54900, 0, 'task', 920000000000010102, 'image_set · listing x4', DATE_SUB(NOW(), INTERVAL 4 DAY)),
  (920000000000010405, 1002, 'ptx_demo_c3', 'demo:consume:103', 'consume',
   -25, 0, 54875, 0, 'task', 920000000000010103, 'try_on', DATE_SUB(NOW(), INTERVAL 3 DAY)),
  (920000000000010406, 1002, 'ptx_demo_c4', 'demo:consume:104', 'consume',
   -68, 0, 54807, 0, 'task', 920000000000010104, 'text_to_video', DATE_SUB(NOW(), INTERVAL 2 DAY)),
  (920000000000010407, 1002, 'ptx_demo_c5', 'demo:consume:105', 'consume',
   -180, 0, 54627, 0, 'task', 920000000000010105, 'viral_create', DATE_SUB(NOW(), INTERVAL 36 HOUR)),
  (920000000000010408, 1002, 'ptx_demo_c6', 'demo:consume:106', 'consume',
   -22, 0, 54605, 0, 'task', 920000000000010106, 'reference_image', DATE_SUB(NOW(), INTERVAL 20 HOUR)),
  (920000000000010409, 1002, 'ptx_demo_c7', 'demo:consume:107', 'consume',
   -20, 0, 54585, 0, 'task', 920000000000010107, 'text_to_image · portrait', DATE_SUB(NOW(), INTERVAL 10 HOUR)),
  (920000000000010410, 1002, 'ptx_demo_c8', 'demo:consume:112', 'consume',
   -50, 0, 54535, 0, 'task', 920000000000010112, 'translate', DATE_SUB(NOW(), INTERVAL 8 HOUR)),
  (920000000000010411, 1002, 'ptx_demo_freeze_run', 'demo:freeze:108', 'freeze',
   -20, 20, 54515, 20, 'task', 920000000000010108, 'running task freeze', DATE_SUB(NOW(), INTERVAL 10 MINUTE)),
  (920000000000010412, 1002, 'ptx_demo_freeze_q', 'demo:freeze:109', 'freeze',
   -20, 20, 54495, 40, 'task', 920000000000010109, 'queued task freeze (partial demo)', DATE_SUB(NOW(), INTERVAL 3 MINUTE)),
  (920000000000010413, 1002, 'ptx_demo_adjust_down', 'demo:adjust:balance', 'admin_adjust',
   -5815, 0, 48680, 40, 'admin', 9001, 'Normalize demo balance for UI', DATE_SUB(NOW(), INTERVAL 1 MINUTE));

-- Align frozen with running/queued demo freezes
UPDATE point_accounts
SET available_points = 48680,
    frozen_points = 40,
    updated_at = NOW()
WHERE user_id = 1002;
