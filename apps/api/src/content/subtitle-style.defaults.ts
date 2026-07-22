export type SubtitleStyleConfig = {
  previewUrl: string;
  sampleText: string;
  fonts: string[];
  sizes: string[];
  defaultFont: string;
  defaultSize: string;
  defaultFontColor: string;
  defaultStrokeColor: string;
};

export const DEFAULT_SUBTITLE_STYLE: SubtitleStyleConfig = {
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
