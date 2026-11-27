// Side loops that run next to a measured step: sign-ins at a steady rate (people arriving at work) and a readiness poller
// (does /api/ready keep answering while the API is saturated, so an orchestrator would not restart it needlessly?).
import { Histogram } from './histogram.mjs';

/** POST /auth/login every 1000 / perSecond ms with the accounts in turn; summary of latency and statuses. */
export function startSignins(baseUrl, accounts, perSecond) {
  const hist = new Histogram();
  const statuses = {};
  let i = 0;
  let inFlight = 0;
  const timer = perSecond > 0 && accounts.length > 0
    ? setInterval(async () => {
      if (inFlight > 50) return;
      const account = accounts[i++ % accounts.length];
      const t = performance.now();
      inFlight += 1;
      try {
        const response = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ email: account.email, password: account.password }),
          signal: AbortSignal.timeout(10_000),
        });
        await response.arrayBuffer();
        statuses[response.status] = (statuses[response.status] ?? 0) + 1;
      } catch {
        statuses.error = (statuses.error ?? 0) + 1;
      } finally {
        inFlight -= 1;
        hist.record(performance.now() - t);
      }
    }, 1000 / perSecond)
    : null;
  return {
    stop: () => {
      if (timer !== null) clearInterval(timer);
      return { perSecond, ...hist.summary(), statuses };
    },
  };
}

/** GET /api/ready every 2 s with a 3 s limit: how often the probe would fail during the step. */
export function startReadyPoller(baseUrl) {
  const statuses = {};
  const hist = new Histogram();
  const timer = setInterval(async () => {
    const t = performance.now();
    try {
      const response = await fetch(`${baseUrl}/api/ready`, { signal: AbortSignal.timeout(3000) });
      await response.arrayBuffer();
      statuses[response.status] = (statuses[response.status] ?? 0) + 1;
    } catch {
      statuses.timeout = (statuses.timeout ?? 0) + 1;
    }
    hist.record(performance.now() - t);
  }, 2000);
  return {
    stop: () => {
      clearInterval(timer);
      return { ...hist.summary(), statuses };
    },
  };
}
