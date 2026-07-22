import { mockStore, type MockTaskRecord } from './store';
import type { ExploreItem, GalleryItem, HubFeature, SubtitleStyleConfig, VoicePreset } from '@/api/content';
import type { ModelCapability } from '@/types/domain';
import type { PointTransaction } from '@/api/credits';

const DEFAULT_INVITATION = 'SHOP-2026';

const MODEL_SEED: ModelCapability[] = [
  {
    modelId: 'gpt-image-2',
    displayName: 'GPT Image 2',
    provider: 'openai',
    enabled: true,
    allowedModes: ['text_to_image', 'image_edit', 'reference_image'],
    resolutions: ['1024x1024', '2048x2048'],
    aspectRatios: ['1:1', '4:3', '16:9'],
    maxReferenceImages: 10,
    supportsFirstLastFrame: false,
    nsfwAllowed: false,
    estimatedCredits: 20,
  },
  {
    modelId: 'wan2.7',
    displayName: 'Wan 2.7',
    provider: 'dashscope',
    enabled: true,
    allowedModes: ['text_to_video', 'image_to_video', 'reference_video'],
    resolutions: ['720p', '1080p'],
    aspectRatios: ['16:9', '9:16', '1:1'],
    durationRange: [4, 15],
    maxReferenceImages: 3,
    maxReferenceVideos: 1,
    supportsFirstLastFrame: true,
    nsfwAllowed: false,
    estimatedCredits: 68,
  },
  {
    modelId: 'seedance-2-pro',
    displayName: 'Seedance 2.0 Pro',
    provider: 'volc',
    enabled: false,
    allowedModes: ['text_to_video'],
    resolutions: ['720p'],
    aspectRatios: ['16:9'],
    durationRange: [4, 12],
    supportsFirstLastFrame: true,
    nsfwAllowed: false,
    estimatedCredits: 120,
  },
];

const AVATAR_SEED = [
  {
    id: 'avatar_1',
    name: 'Generating',
    status: 'generating' as const,
    gradient: 'linear-gradient(135deg, #f97316 0%, #ec4899 45%, #8b5cf6 100%)',
    previewUrl: undefined,
    scope: 'mine' as const,
  },
  {
    id: 'avatar_2',
    name: 'lily',
    status: 'ready' as const,
    previewUrl: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=300&h=400&fit=crop',
    scope: 'public' as const,
  },
  {
    id: 'avatar_3',
    name: 'room',
    status: 'ready' as const,
    previewUrl: 'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=300&h=400&fit=crop',
    scope: 'public' as const,
  },
  {
    id: 'avatar_4',
    name: 'name',
    status: 'ready' as const,
    previewUrl: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=300&h=400&fit=crop',
    scope: 'mine' as const,
  },
];

const VOICE_SEED = [
  {
    id: 'voice_1',
    name: 'Generating',
    status: 'generating' as const,
    gradient: 'linear-gradient(135deg, #f97316 0%, #ec4899 45%, #8b5cf6 100%)',
    previewUrl: 'https://images.unsplash.com/photo-1478737270239-2f02ca77fc88?w=300&h=300&fit=crop',
    scope: 'mine' as const,
  },
  {
    id: 'voice_2',
    name: 'Sarah',
    status: 'ready' as const,
    previewUrl: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=300&h=300&fit=crop',
    scope: 'public' as const,
  },
  {
    id: 'voice_3',
    name: 'James',
    status: 'ready' as const,
    previewUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=300&h=300&fit=crop',
    scope: 'public' as const,
  },
];

function seedLibraryAssets() {
  mockStore.assets.clear();

  for (const item of AVATAR_SEED) {
    mockStore.assets.set(item.id, {
      id: item.id,
      fileName: `${item.name}.png`,
      purpose: 'avatar',
      mimeType: 'image/png',
      size: 1024,
      status: item.status === 'ready' ? 'ready' : 'uploading',
      previewUrl: item.previewUrl,
      createdAt: new Date().toISOString(),
      name: item.name,
      kind: 'avatar',
      scope: item.scope,
      gradient: item.gradient,
      libraryStatus: item.status,
    });
  }

  for (const item of VOICE_SEED) {
    mockStore.assets.set(item.id, {
      id: item.id,
      fileName: `${item.name}.mp3`,
      purpose: 'audio',
      mimeType: 'audio/mpeg',
      size: 2048,
      status: item.status === 'ready' ? 'ready' : 'uploading',
      previewUrl: item.previewUrl,
      createdAt: new Date().toISOString(),
      name: item.name,
      kind: 'voice',
      scope: item.scope,
      gradient: item.gradient,
      libraryStatus: item.status,
    });
  }
}

function seedContent() {
  mockStore.exploreItems = [
    { id: 'exp_1', previewUrl: 'https://images.unsplash.com/photo-1555992336-03a23c259638?w=600&h=380&fit=crop', mediaType: 'video' },
    { id: 'exp_2', previewUrl: 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=500&h=720&fit=crop', mediaType: 'image' },
    { id: 'exp_3', previewUrl: 'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=420&h=760&fit=crop', mediaType: 'video' },
    { id: 'exp_4', previewUrl: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=500&h=680&fit=crop', mediaType: 'image' },
    { id: 'exp_5', previewUrl: 'https://images.unsplash.com/photo-1449824913935-59a10b8d2000?w=600&h=360&fit=crop', mediaType: 'video' },
    { id: 'exp_6', previewUrl: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=600&h=400&fit=crop', mediaType: 'image' },
    { id: 'exp_7', previewUrl: 'https://images.unsplash.com/photo-1511739001481-6baf10ad3b90?w=600&h=420&fit=crop', mediaType: 'video' },
    { id: 'exp_8', previewUrl: 'https://images.unsplash.com/photo-1583339794123-05721de6a120?w=500&h=700&fit=crop', mediaType: 'image' },
    { id: 'exp_9', previewUrl: 'https://images.unsplash.com/photo-1522071820081-009f0129c71c?w=600&h=380&fit=crop', mediaType: 'video' },
    { id: 'exp_10', previewUrl: 'https://images.unsplash.com/photo-1469474968028-56623f02e42e?w=600&h=450&fit=crop', mediaType: 'image' },
    { id: 'exp_11', previewUrl: 'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=500&h=650&fit=crop', mediaType: 'video' },
    { id: 'exp_12', previewUrl: 'https://images.unsplash.com/photo-1492144534655-ae79c964c9d7?w=600&h=360&fit=crop', mediaType: 'image' },
    { id: 'exp_13', previewUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=500&h=720&fit=crop', mediaType: 'image' },
    { id: 'exp_14', previewUrl: 'https://images.unsplash.com/photo-1552053831-71594a27632d?w=600&h=400&fit=crop', mediaType: 'video' },
  ] satisfies ExploreItem[];

  mockStore.galleryItems = [
    { id: 'gal_1', category: 'other', previewUrl: 'https://images.unsplash.com/photo-1452579629754-3b83bfbd4d2a?w=300&h=300&fit=crop' },
    { id: 'gal_2', category: 'role', previewUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=300&h=300&fit=crop' },
    { id: 'gal_3', category: 'other', previewUrl: 'https://images.unsplash.com/photo-1586023492125-27b2c045efd7?w=300&h=300&fit=crop' },
    { id: 'gal_4', category: 'other', previewUrl: 'https://images.unsplash.com/photo-1459262838948-d17423ef1fc9?w=300&h=300&fit=crop' },
    { id: 'gal_5', category: 'other', previewUrl: 'https://images.unsplash.com/photo-1508610048655-a06b669e3321?w=300&h=300&fit=crop' },
    { id: 'gal_6', category: 'role', previewUrl: 'https://images.unsplash.com/photo-1503454537195-1dcabb73ffb9?w=300&h=300&fit=crop' },
    { id: 'gal_7', category: 'other', previewUrl: 'https://images.unsplash.com/photo-1502086223501-7ea6ecd79368?w=300&h=300&fit=crop' },
    { id: 'gal_8', category: 'role', previewUrl: 'https://images.unsplash.com/photo-1544367567-0f2fcb009e0b?w=300&h=300&fit=crop' },
    { id: 'gal_9', category: 'other', previewUrl: 'https://images.unsplash.com/photo-1530026405186-ed1f139313f8?w=300&h=300&fit=crop' },
    { id: 'gal_10', category: 'other', previewUrl: 'https://images.unsplash.com/photo-1483347756197-71ef80e95f73?w=300&h=300&fit=crop' },
  ] satisfies GalleryItem[];
}

function seedHubAndPresets() {
  // Keep in sync with apps/web/src/data/ecommerceHub.ts
  mockStore.hubFeatures = [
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
  ] satisfies HubFeature[];

  mockStore.voicePresets = [
    { id: 'preset-default', name: 'Default Style' },
    { id: 'preset-warm', name: 'Warm Female' },
    { id: 'preset-calm', name: 'Calm Male' },
  ] satisfies VoicePreset[];

  mockStore.subtitleStyle = {
    previewUrl:
      'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=500&h=800&fit=crop',
    sampleText: 'Subtitle Style Preview',
    fonts: ['详见API列表', 'Inter', 'Noto Sans SC', 'Roboto'],
    sizes: ['14', '16', '18', '20', '24'],
    defaultFont: '详见API列表',
    defaultSize: '18',
    defaultFontColor: '#ffffff',
    defaultStrokeColor: '#000000',
  } satisfies SubtitleStyleConfig;
}

function seedLedger() {
  const txs: PointTransaction[] = [
    {
      id: 'ptx_7',
      type: 'consume',
      amount: -68,
      balanceAfter: 432,
      createdAt: '2025-03-22T11:42:00.000Z',
      category: 'Free mode',
      function: 'Image-video',
      status: 'success',
    },
    {
      id: 'ptx_6',
      type: 'topup',
      amount: 5000,
      balanceAfter: 500,
      createdAt: '2025-03-21T18:00:00.000Z',
      category: 'top-up',
      function: '',
      status: 'success',
    },
    {
      id: 'ptx_5',
      type: 'consume',
      amount: -68,
      balanceAfter: 500,
      createdAt: '2025-03-21T17:39:00.000Z',
      category: 'Digital human',
      function: 'Clone',
      status: 'success',
    },
    {
      id: 'ptx_4',
      type: 'consume',
      amount: 0,
      balanceAfter: 568,
      createdAt: '2025-03-21T17:22:00.000Z',
      category: 'Digital human',
      function: 'Clone',
      status: 'fail',
    },
    {
      id: 'ptx_3',
      type: 'consume',
      amount: -545,
      balanceAfter: 568,
      createdAt: '2025-03-21T14:09:00.000Z',
      category: 'E-commerce',
      function: 'Translate',
      status: 'success',
    },
    {
      id: 'ptx_2',
      type: 'consume',
      amount: -254,
      balanceAfter: 1113,
      createdAt: '2025-03-21T13:29:00.000Z',
      category: 'E-commerce',
      function: 'Video',
      status: 'success',
    },
    {
      id: 'ptx_1',
      type: 'consume',
      amount: -58,
      balanceAfter: 1367,
      createdAt: '2025-03-21T13:22:00.000Z',
      category: 'E-commerce',
      function: 'Clone',
      status: 'success',
    },
    {
      id: 'ptx_welcome',
      type: 'grant',
      amount: 300,
      balanceAfter: 300,
      createdAt: new Date(Date.now() - 86_400_000).toISOString(),
      referenceId: 'welcome_bonus',
      category: 'top-up',
      function: '',
      status: 'success',
    },
  ];
  mockStore.transactions = txs;
  mockStore.points = { available: 432, frozen: 0 };
}

function seedDemoTasks() {
  const demoTask: MockTaskRecord = {
    id: 'task_demo_1',
    type: 'text_to_image',
    status: 'succeeded',
    progress: 100,
    creditReserved: 20,
    creditConsumed: 20,
    pollCount: 99,
    featureCode: 'text_to_image',
    modelCode: 'gpt-image-2',
    output: { assetIds: ['asset_result_demo'] },
  };
  mockStore.tasks.set(demoTask.id, demoTask);

  mockStore.works = [
    {
      id: 'work_demo_1',
      taskId: demoTask.id,
      type: 'text_to_image',
      previewUrl:
        'https://images.unsplash.com/photo-1612872087720-bb876e2e67d1?w=500&h=800&fit=crop',
      createdAt: new Date(Date.now() - 3_600_000).toISOString(),
    },
  ];
}

function seedAffiliate() {
  mockStore.affiliateByUserId.clear();
  // 管理员已开通分享计划
  mockStore.affiliateByUserId.set('u_demo', {
    commissionHkd: 6850,
    shareCode: 'SHOP-287645173',
  });
}

export function seedMockStore() {
  mockStore.users = [
    {
      id: 'u_demo',
      email: 'demo@shopagent.test',
      password: '123456',
      roles: ['user'],
      invitationCode: DEFAULT_INVITATION,
      displayName: 'molili',
      avatarUrl:
        'https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=160&h=160&fit=crop&crop=face',
      publicId: '287645173',
      shareProgramEnabled: true,
    },
    {
      id: 'u_basic',
      email: 'basic@shopagent.test',
      password: '123456',
      roles: ['user'],
      invitationCode: DEFAULT_INVITATION,
      displayName: 'basic_user',
      avatarUrl:
        'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=160&h=160&fit=crop&crop=face',
      publicId: '384921056',
      shareProgramEnabled: false,
    },
  ];
  mockStore.currentUserId = 'u_demo';
  seedAffiliate();
  mockStore.models = MODEL_SEED;
  seedLedger();
  seedLibraryAssets();
  seedContent();
  seedHubAndPresets();
  seedDemoTasks();
}

export const mockDefaults = {
  invitationCode: DEFAULT_INVITATION,
  testPassword: '123456',
  /** 管理员已开通分享 — My 页显示 Get Share Code / Commission / Withdraw */
  shareUser: {
    email: 'demo@shopagent.test',
    password: '123456',
  },
  /** 未开通分享 — My 页不显示分销区域 */
  basicUser: {
    email: 'basic@shopagent.test',
    password: '123456',
  },
};
