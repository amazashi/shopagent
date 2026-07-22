import { apiGet, apiPost } from '@/shared/http';

export type PaymentStatus =
  | 'created'
  | 'pending'
  | 'processing'
  | 'paid'
  | 'failed'
  | 'cancelled';

export interface PaymentOrder {
  id: string;
  status: PaymentStatus;
  amount: number;
  credits: number;
  currency: string;
  createdAt: string;
}

export interface CreatePaymentOrderRequest {
  packageId: string;
  amount: number;
  credits: number;
}

export const paymentApi = {
  createOrder(payload: CreatePaymentOrderRequest) {
    return apiPost<PaymentOrder>('/payments/orders', payload);
  },

  getOrder(orderId: string) {
    return apiGet<PaymentOrder>(`/payments/orders/${orderId}`);
  },

  mockPay(orderId: string) {
    return apiPost<PaymentOrder>(`/payments/orders/${orderId}/mock-pay`);
  },
};
