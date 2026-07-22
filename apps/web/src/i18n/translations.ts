export type Locale = 'zh' | 'en';

export const translations = {
  zh: {
    brand: 'ShopAgent',
    nav: {
      home: '首页',
      explore: '展示',
      gallery: '图库',
      history: '历史',
      my: '我的',
      ecommerceVideo: '电商视频',
      ecommerceImage: '电商图片',
      digitalHuman: '数字人',
      freeMode: '自由模式',
      login: '登录',
      register: '注册',
    },
    common: {
      generate: '开始生成',
      estimatedPoints: '预估积分',
      upload: '点击或拖拽上传',
      model: '选择模型',
      prompt: '提示词',
      points: '积分',
      topUp: '充值积分',
      language: '语言',
    },
  },
  en: {
    brand: 'ShopAgent',
    nav: {
      home: 'Home',
      explore: 'Explore',
      gallery: 'Gallery',
      history: 'History',
      my: 'My',
      ecommerceVideo: 'E-Commerce Video',
      ecommerceImage: 'E-Commerce Image',
      digitalHuman: 'Digital Human',
      freeMode: 'Free Mode',
      login: 'Login',
      register: 'Register',
    },
    common: {
      generate: 'Generate',
      estimatedPoints: 'Est. Points',
      upload: 'Click or drag to upload',
      model: 'Model',
      prompt: 'Prompt',
      points: 'Points',
      topUp: 'Top-up',
      language: 'Language',
    },
  },
} as const;

export type TranslationKey = typeof translations.zh;
