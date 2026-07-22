export type MockScenario =
  | 'normal'
  | 'token_expired'
  | 'forbidden'
  | 'rate_limited'
  | 'insufficient_credits'
  | 'task_failure'
  | 'task_timeout'
  | 'payment_pending'
  | 'payment_failed'
  | 'model_unavailable'
  | 'server_error';

const STORAGE_KEY = 'shopagent_mock_scenario';

export function getMockScenario(): MockScenario {
  try {
    const value = localStorage.getItem(STORAGE_KEY) as MockScenario | null;
    return value ?? 'normal';
  } catch {
    return 'normal';
  }
}

export function setMockScenario(scenario: MockScenario) {
  localStorage.setItem(STORAGE_KEY, scenario);
}
