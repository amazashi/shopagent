import type { HubFeature } from '@/api/content';

/** Static ecommerce hub catalog (navigation only; not task APIs). */
export const ECOMMERCE_HUB_FEATURES: HubFeature[] = [
  {
    id: 'hub_v1',
    category: 'video',
    path: '/ecommerce/video/viral-copy',
    title: 'Viral Fission',
    description: 'One-click video cloning for multi-platform distribution.',
    image: '/hero/v2_tf6b76.png',
  },
  {
    id: 'hub_v2',
    category: 'video',
    path: '/ecommerce/video/translate',
    title: 'Viral Translator',
    description: 'Instantly translate your viral videos into any target language.',
    image: '/hero/v2_tf6b6c.png',
  },
  {
    id: 'hub_v3',
    category: 'video',
    path: '/ecommerce/video/create',
    title: 'Viral Generator',
    description: 'AI-powered tool to create high-converting, trending videos.',
    image: '/hero/v2_tf6b5m.png',
  },
  {
    id: 'hub_i1',
    category: 'image',
    path: '/ecommerce/image/listing-images',
    title: 'Listing Images',
    description: 'One-click generation of high-converting hero images and feature sets.',
    image: '/hero/v2_tf6b6t.png',
  },
  {
    id: 'hub_i2',
    category: 'image',
    path: '/ecommerce/image/try-on',
    title: 'Virtual Try-On',
    description: 'Smartly generate realistic model try-ons to perfectly showcase apparel details.',
    image: '/hero/v2_tf6b6c.png',
  },
];

export function getEcommerceHubFeatures(category: 'video' | 'image'): HubFeature[] {
  return ECOMMERCE_HUB_FEATURES.filter((item) => item.category === category);
}
