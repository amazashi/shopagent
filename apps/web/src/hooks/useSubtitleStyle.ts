import { useCallback, useEffect, useState } from 'react';
import { contentApi, type SubtitleStyleConfig } from '@/api/content';

const FALLBACK_SUBTITLE_STYLE: SubtitleStyleConfig = {
  previewUrl:
    'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=500&h=800&fit=crop',
  sampleText: 'Subtitle Style Preview',
  fonts: [
    '抖音美好体',
    '荆南波波黑',
    'Alimama FangYuanTi VF',
    '云峰飞云体',
    '三极泼墨体',
    '快看世界体',
  ],
  sizes: ['14', '16', '18', '20', '24'],
  defaultFont: '抖音美好体',
  defaultSize: '18',
  defaultFontColor: '#ffffff',
  defaultStrokeColor: '#000000',
};

export function useSubtitleStyle() {
  const [config, setConfig] = useState<SubtitleStyleConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const next = await contentApi.getSubtitleStyle();
      setConfig(next);
    } catch (err) {
      setConfig(FALLBACK_SUBTITLE_STYLE);
      setError(err instanceof Error ? err.message : 'Failed to load subtitle style options');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { config, loading, error, refresh };
}
