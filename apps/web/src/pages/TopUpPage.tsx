import { useState } from 'react';
import { CreditCard, LoaderCircle } from 'lucide-react';
import { paymentApi } from '@/api/payment';
import { env } from '@/config/env';

const PACKAGES = [
  { id: 'starter', credits: 500, amount: 50 },
  { id: 'standard', credits: 1200, amount: 100 },
  { id: 'pro', credits: 2600, amount: 200 },
];

export function TopUpPage() {
  const [selected, setSelected] = useState(PACKAGES[1]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const submit = async () => {
    setBusy(true);
    setMessage('');
    try {
      const order = await paymentApi.createOrder({
        packageId: selected.id,
        amount: selected.amount,
        credits: selected.credits,
      });
      if (env.enableMock) {
        await paymentApi.mockPay(order.id);
        setMessage(`Payment submitted. ${selected.credits} points will be credited shortly.`);
      } else {
        setMessage(`Order ${order.id} created. Continue payment through the configured payment channel.`);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Payment service is unavailable.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ws-topup-page">
      <h1>Top up points</h1>
      <div className="ws-topup-options">
        {PACKAGES.map((item) => (
          <button key={item.id} type="button" className={`ws-topup-option${selected.id === item.id ? ' selected' : ''}`} onClick={() => setSelected(item)}>
            <strong>{item.credits.toLocaleString()} points</strong>
            <span>HKD {item.amount}</span>
          </button>
        ))}
      </div>
      <button type="button" className="ws-topup-submit" onClick={() => void submit()} disabled={busy}>
        {busy ? <LoaderCircle size={18} className="ws-queue-spinner" /> : <CreditCard size={18} />}
        Pay HKD {selected.amount}
      </button>
      {message && <p className="ws-topup-message" role="status">{message}</p>}
    </div>
  );
}
