import { useState } from 'react';
import { env } from '@/config/env';
import { getMockScenario, setMockScenario, type MockScenario } from '@/mocks/scenarios';
import { apiPost } from '@/shared/http';

const SCENARIOS: { id: MockScenario; label: string }[] = [
  { id: 'normal', label: 'Normal' },
  { id: 'token_expired', label: 'Token expired' },
  { id: 'forbidden', label: 'Forbidden' },
  { id: 'insufficient_credits', label: 'Insufficient credits' },
  { id: 'task_failure', label: 'Task failure' },
  { id: 'task_timeout', label: 'Task timeout' },
  { id: 'payment_pending', label: 'Payment pending' },
  { id: 'payment_failed', label: 'Payment failed' },
  { id: 'model_unavailable', label: 'Model unavailable' },
  { id: 'server_error', label: 'Server error' },
];

export function MockDevConsole() {
  const [open, setOpen] = useState(false);
  const [scenario, setScenario] = useState<MockScenario>(getMockScenario());
  const [resetting, setResetting] = useState(false);

  if (!env.enableMock || !env.isDev) return null;

  const handleScenarioChange = (next: MockScenario) => {
    setMockScenario(next);
    setScenario(next);
  };

  const handleReset = async () => {
    setResetting(true);
    try {
      await apiPost('/dev/reset');
      setMockScenario('normal');
      setScenario('normal');
      window.dispatchEvent(new CustomEvent('shopagent:tasks-changed'));
      window.location.reload();
    } catch {
      setResetting(false);
    }
  };

  return (
    <div className={`mock-dev-console${open ? ' mock-dev-console--open' : ''}`}>
      <button
        type="button"
        className="mock-dev-console-toggle"
        onClick={() => setOpen((value) => !value)}
      >
        Mock
      </button>

      {open && (
        <div className="mock-dev-console-panel">
          <div className="mock-dev-console-header">
            <strong>Mock Dev Console</strong>
            <span className="mock-dev-console-badge">MSW</span>
          </div>

          <label className="mock-dev-console-field">
            <span>Scenario</span>
            <select
              value={scenario}
              onChange={(event) => handleScenarioChange(event.target.value as MockScenario)}
            >
              {SCENARIOS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            className="mock-dev-console-reset"
            onClick={() => void handleReset()}
            disabled={resetting}
          >
            {resetting ? 'Resetting...' : 'Reset mock data'}
          </button>
        </div>
      )}
    </div>
  );
}
