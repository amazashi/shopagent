import type { BusinessErrorCode } from '@/types/api';

const MESSAGE_ZH: Partial<Record<BusinessErrorCode, string>> = {
  AUTH_EXPIRED: '登录已过期，请重新登录',
  AUTH_FORBIDDEN: '没有权限执行此操作',
  INVITATION_REQUIRED: '需要邀请码才能注册',
  RATE_LIMITED: '操作过于频繁，请稍后再试',
  INSUFFICIENT_CREDITS: '积分不足，请先充值',
  MODEL_UNAVAILABLE: '当前模型不可用，请更换模型',
  TASK_QUEUED: '任务已排队，请耐心等待',
  TASK_FAILED: '任务执行失败',
  PAYMENT_PENDING: '支付处理中，请稍后查询订单状态',
  PAYMENT_FAILED: '支付失败，请重试或联系客服',
  VALIDATION_ERROR: '提交参数有误，请检查后重试',
  TASK_NOT_FOUND: '任务不存在',
  SERVER_ERROR: '服务暂时不可用，请稍后重试',
};

const MESSAGE_EN: Partial<Record<BusinessErrorCode, string>> = {
  AUTH_EXPIRED: 'Session expired. Please sign in again.',
  AUTH_FORBIDDEN: 'You do not have permission to perform this action.',
  INVITATION_REQUIRED: 'An invitation code is required to register.',
  RATE_LIMITED: 'Too many requests. Please try again later.',
  INSUFFICIENT_CREDITS: 'Insufficient credits. Please top up first.',
  MODEL_UNAVAILABLE: 'The selected model is unavailable.',
  TASK_QUEUED: 'Your task is queued. Please wait.',
  TASK_FAILED: 'Task execution failed.',
  PAYMENT_PENDING: 'Payment is processing. Please check again shortly.',
  PAYMENT_FAILED: 'Payment failed. Please retry or contact support.',
  VALIDATION_ERROR: 'Invalid input. Please review and try again.',
  TASK_NOT_FOUND: 'Task not found.',
  SERVER_ERROR: 'Service temporarily unavailable. Please try again later.',
};

export function getBusinessErrorMessage(
  code: string,
  fallback: string,
  locale: 'zh' | 'en',
): string {
  const table = locale === 'zh' ? MESSAGE_ZH : MESSAGE_EN;
  return table[code as BusinessErrorCode] ?? fallback;
}
