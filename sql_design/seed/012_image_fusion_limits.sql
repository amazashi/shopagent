-- Image Fusion reference-image limits from the product requirements.
-- Safe to re-run.

SET NAMES utf8mb4;

UPDATE model_capabilities AS capability
JOIN ai_models AS model ON model.id = capability.model_id
SET capability.max_reference_images = CASE
  WHEN model.model_code = 'gpt-image-2' THEN 15
  WHEN model.model_code = 'wan2.7-image-pro' THEN 9
  WHEN model.model_code = 'doubao-seedream-4.5' THEN 14
  ELSE capability.max_reference_images
END
WHERE capability.capability = 'reference_image'
  AND model.model_code IN (
    'gpt-image-2',
    'wan2.7-image-pro',
    'doubao-seedream-4.5'
  );
