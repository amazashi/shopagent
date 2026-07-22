-- Image-to-video frame limits from the verified product capability matrix.
-- First image is always the first frame. Models marked true may also use a
-- second image as the last frame. Safe to re-run.

SET NAMES utf8mb4;

UPDATE model_capabilities AS capability
JOIN ai_models AS model ON model.id = capability.model_id
SET capability.supports_first_last_frame = CASE
  WHEN model.model_code LIKE 'happyhorse%' THEN 0
  ELSE 1
END
WHERE capability.capability IN ('text_to_video', 'image_to_video')
  AND (
    model.model_code LIKE 'wan%'
    OR model.model_code LIKE 'happyhorse%'
    OR model.model_code LIKE 'doubao-seedance%'
    OR model.model_code LIKE 'seedance%'
    OR model.model_code LIKE 'veo%'
  );
