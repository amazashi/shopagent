import { apiDelete, apiGet, apiPost } from '@/shared/http';

export interface ExploreItem {
  id: string;
  previewUrl: string;
  coverUrl?: string;
  mediaType: 'image' | 'video';
  title?: string;
}

export interface GalleryItem {
  id: string;
  previewUrl: string;
  category: 'role' | 'other';
  assetId?: string;
}

export interface HubFeature {
  id: string;
  path: string;
  title: string;
  description: string;
  image: string;
  category: 'video' | 'image';
}

export interface VoicePreset {
  id: string;
  name: string;
}

export interface SubtitleStyleConfig {
  previewUrl: string;
  sampleText: string;
  fonts: string[];
  sizes: string[];
  defaultFont: string;
  defaultSize: string;
  defaultFontColor: string;
  defaultStrokeColor: string;
}

export interface AnnouncementConfig {
  version: number;
  titleZh: string;
  titleEn: string;
  bodyZh: string;
  bodyEn: string;
  enabled: boolean;
}

export const contentApi = {
  listExplore() {
    return apiGet<{ items: ExploreItem[] }>('/content/explore');
  },

  listGallery(params?: { category?: 'role' | 'other' | 'all' }) {
    return apiGet<{ items: GalleryItem[] }>('/content/gallery', { params });
  },

  addGalleryItem(payload: { assetId: string; category: 'role' | 'other' }) {
    return apiPost<GalleryItem>('/content/gallery', payload);
  },

  deleteGalleryItem(id: string) {
    return apiDelete<void>(`/content/gallery/${id}`);
  },

  listHubFeatures(category: 'video' | 'image') {
    return apiGet<{ items: HubFeature[] }>('/content/hub', { params: { category } });
  },

  listVoicePresets() {
    return apiGet<{ items: VoicePreset[] }>('/content/voice-presets');
  },

  getSubtitleStyle() {
    return apiGet<SubtitleStyleConfig>('/content/subtitle-style');
  },

  getAnnouncement() {
    return apiGet<AnnouncementConfig>('/content/announcement', { skipAuth: true });
  },
};
