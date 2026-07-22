export type HttpLocale = 'zh-CN' | 'en-US';

let currentLocale: HttpLocale = 'zh-CN';

export function setHttpLocale(locale: 'zh' | 'en') {
  currentLocale = locale === 'zh' ? 'zh-CN' : 'en-US';
}

export function getHttpLocale(): HttpLocale {
  return currentLocale;
}
