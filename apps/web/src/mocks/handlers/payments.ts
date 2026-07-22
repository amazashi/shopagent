import { http } from 'msw';
import type { PaymentOrder, PaymentStatus } from '@/api/payment';
import { mockStore, type PaymentOrderRecord } from '../data/store';
import { getMockScenario } from '../scenarios';
import { addTransaction } from './credits';
import { API_PREFIX, mockFail, mockOk } from '../utils/response';

function advanceOrder(order: PaymentOrderRecord): PaymentOrder {
  const scenario = getMockScenario();

  if (order.status === 'paid' || order.status === 'failed' || order.status === 'cancelled') {
    return order;
  }

  if (scenario === 'payment_failed' && order.status === 'processing') {
    order.status = 'failed';
    mockStore.paymentOrders.set(order.id, order);
    return order;
  }

  if (scenario === 'payment_pending') {
    return order;
  }

  const elapsed = Date.now() - new Date(order.createdAt).getTime();
  if (order.status === 'processing' && elapsed >= 1500) {
    order.status = 'paid';
    if (!order.credited) {
      mockStore.points.available += order.credits;
      addTransaction('topup', order.credits, order.id);
      order.credited = true;
    }
    mockStore.paymentOrders.set(order.id, order);
  }

  return order;
}

export const paymentHandlers = [
  http.post(`${API_PREFIX}/payments/orders`, async ({ request }) => {
    const auth = request.headers.get('Authorization');
    if (!auth) return mockFail('AUTH_EXPIRED', '未登录', 401);

    const idempotencyKey = request.headers.get('X-Idempotency-Key');
    if (idempotencyKey && mockStore.paymentIdempotencyKeys.has(idempotencyKey)) {
      const existingId = mockStore.paymentIdempotencyKeys.get(idempotencyKey)!;
      const existing = mockStore.paymentOrders.get(existingId);
      if (existing) return mockOk(existing);
    }

    const body = (await request.json()) as { packageId: string; amount: number; credits: number };
    const order: PaymentOrderRecord = {
      id: `pay_${Date.now()}`,
      status: 'created',
      amount: body.amount,
      credits: body.credits,
      currency: 'USD',
      createdAt: new Date().toISOString(),
    };
    mockStore.paymentOrders.set(order.id, order);
    if (idempotencyKey) mockStore.paymentIdempotencyKeys.set(idempotencyKey, order.id);
    return mockOk(order, { status: 201 });
  }),

  http.get(`${API_PREFIX}/payments/orders/:orderId`, ({ params }) => {
    const order = mockStore.paymentOrders.get(String(params.orderId));
    if (!order) return mockFail('VALIDATION_ERROR', '订单不存在', 404);
    const updated = advanceOrder({ ...order });
    return mockOk(updated);
  }),

  http.post(`${API_PREFIX}/payments/orders/:orderId/mock-pay`, ({ params }) => {
    const scenario = getMockScenario();
    const order = mockStore.paymentOrders.get(String(params.orderId));
    if (!order) return mockFail('VALIDATION_ERROR', '订单不存在', 404);

    if (scenario === 'payment_failed') {
      return mockFail('PAYMENT_FAILED', '支付失败（Mock 场景）', 402);
    }

    order.status = scenario === 'payment_pending' ? ('pending' as PaymentStatus) : 'processing';
    mockStore.paymentOrders.set(order.id, order);
    return mockOk(order);
  }),

  http.post(`${API_PREFIX}/payments/orders/:orderId/cancel`, ({ params }) => {
    const order = mockStore.paymentOrders.get(String(params.orderId));
    if (!order) return mockFail('VALIDATION_ERROR', '订单不存在', 404);
    if (order.status === 'paid') return mockOk(order);
    order.status = 'cancelled';
    mockStore.paymentOrders.set(order.id, order);
    return mockOk(order);
  }),
];
