import { resetMockStore } from './data/store';
import { seedMockStore } from './data/seed';

export async function enableMocking() {
  resetMockStore();
  seedMockStore();

  const { worker } = await import('./browser');
  await worker.start({
    onUnhandledRequest(request, print) {
      const url = new URL(request.url);
      if (url.pathname.startsWith('/v1/')) {
        print.warning();
      }
    },
    quiet: false,
  });

  if (import.meta.env.DEV) {
    console.info('[MSW] Mock API enabled at /v1/*');
  }
}
