import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { env } from '@/config/env';
import { validateEnv } from '@/config/validate-env';
import App from './App';
import './styles/global.css';
import './styles/navbar.css';
import './styles/home.css';
import './styles/workspace.css';
import './styles/auth.css';
import './styles/billing.css';
import './styles/dev.css';

async function bootstrap() {
  validateEnv();

  if (env.enableMock) {
    const { enableMocking } = await import('./mocks/enable');
    await enableMocking();
  }

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void bootstrap();
