// One measured run with autocannon: each connection is one signed-in user (its own session cookie) cycling through its
// own request list. Latency is timed per request in setupRequest / onResponse, so the summary has p95 and a per-route
// breakdown (autocannon itself reports p90 / p97.5 and no routes). Error rate = (non-2xx + socket errors + timeouts) / sent.
import { performance } from 'node:perf_hooks';
import { Histogram } from './histogram.mjs';
import { startMonitor } from './monitor.mjs';

let autocannonModule = null;
async function loadAutocannon() {
  if (autocannonModule !== null) return autocannonModule;
  try {
    autocannonModule = (await import('autocannon')).default;
  } catch {
    throw new Error('autocannon is not installed: add it (pnpm add -Dw autocannon), then re-run');
  }
  return autocannonModule;
}

class Recorder {
  constructor() {
    this.all = new Histogram();
    this.routes = new Map();
  }

  record(route, status, ms) {
    let r = this.routes.get(route);
    if (r === undefined) {
      r = { hist: new Histogram(), statuses: {} };
      this.routes.set(route, r);
    }
    r.hist.record(ms);
    r.statuses[status] = (r.statuses[status] ?? 0) + 1;
    this.all.record(ms);
  }

  byRoute() {
    const out = {};
    for (const [route, r] of [...this.routes].sort((a, b) => b[1].hist.n - a[1].hist.n)) {
      const bad = Object.entries(r.statuses).filter(([s]) => Number.parseInt(s, 10) >= 400).reduce((a, [, n]) => a + n, 0);
      out[route] = { ...r.hist.summary(), errors: bad, statuses: r.statuses };
    }
    return out;
  }
}

/**
 * 429 with Retry-After = a limit (sign-in per address, or every workbook reader busy on upload); 429 without it = the
 * sign-in hashing queue is full (server busy, security review H1b); 503 with Retry-After = a D68 guard (portfolio cap or pool wait).
 * Recorded apart, so a stress report can say which one shed load.
 */
function statusKey(status, headers) {
  if (status !== 429 && status !== 503) return status;
  const retry = Object.keys(headers ?? {}).some((k) => k.toLowerCase() === 'retry-after');
  if (status === 503) return retry ? '503-retry-after' : 503; // D68 guards: 503 SERVICE_BUSY + Retry-After (shed, not crashed)
  return retry ? '429-retry-after' : '429-busy';
}

/** autocannon request objects of one connection, timed into `recorder`. */
function toRequests(list, session, recorder) {
  return list.map((item) => ({
    method: item.method,
    path: item.path,
    body: item.body,
    headers: {
      accept: 'application/json',
      ...(item.anonymous ? {} : { cookie: session.cookie }),
      ...(item.csrf ? { 'x-csrf-token': session.csrf } : {}),
      ...item.headers,
    },
    setupRequest: (req, context) => {
      context.t0 = performance.now();
      return req;
    },
    onResponse: (status, _body, context, headers) => {
      recorder.record(item.route, statusKey(status, headers), performance.now() - context.t0);
    },
  }));
}

/**
 * autocannon paces a rated connection with its own 1-second setInterval, and creates every connection in the same tick,
 * so at 1 req/s per connection all of them fire together at the top of each second (a synchronised burst, not a steady
 * arrival rate). This restarts each connection's pacing timer at a random phase within the second, so arrivals spread
 * evenly. Same logic as autocannon 9 lib/httpClient.js (reset the per-second budget, resume if paused).
 */
function dephase(client) {
  if (!client.rate) return;
  setTimeout(() => {
    if (client.destroyed || client.rateInterval === undefined) return;
    clearInterval(client.rateInterval);
    client.rateInterval = setInterval(() => {
      client.reqsMadeThisSecond = 0;
      if (client.paused) client._doRequest(client.cer);
      client.paused = false;
    }, 1000);
  }, Math.floor(Math.random() * 1000));
}

/** One autocannon run; each connection gets its own request list (round robin over `plans`). */
function runAutocannon(autocannon, { baseUrl, connections, durationS, timeoutS, overallRate, plans }) {
  let next = 0;
  return new Promise((resolvePromise, reject) => {
    autocannon(
      {
        url: baseUrl,
        connections,
        duration: durationS,
        timeout: timeoutS,
        ...(overallRate ? { overallRate } : {}),
        requests: plans[0],
        setupClient: (client) => {
          client.setRequests(plans[next++ % plans.length]);
          dephase(client);
        },
      },
      (error, value) => (error ? reject(error) : resolvePromise(value)),
    );
  });
}

/** The record of one load step, from the autocannon result, our own latency recorder and the resource monitor. */
function summarise({ title, started, elapsedAt, connections, overallRate, result, recorder, resources, cpu }) {
  const elapsedS = (elapsedAt - started) / 1000;
  const sent = result.requests.total + result.errors;
  const failed = result.non2xx + result.errors;
  return {
    title,
    at: new Date(started).toISOString(),
    connections,
    durationS: Math.round(elapsedS),
    targetRps: overallRate ?? null,
    requests: result.requests.total,
    rps: Math.round((result.requests.total / elapsedS) * 10) / 10,
    throughputKBps: Math.round(result.throughput.average / 1024),
    latency: recorder.all.summary(),
    autocannonLatency: { p50: result.latency.p50, p90: result.latency.p90, p97_5: result.latency.p97_5, p99: result.latency.p99, max: result.latency.max },
    errors: { rate: sent === 0 ? 0 : failed / sent, non2xx: result.non2xx, socketErrors: result.errors, timeouts: result.timeouts, statusCodes: result.statusCodeStats },
    routes: recorder.byRoute(),
    resources: { ...resources, loadGeneratorCpuPct: Math.round(((cpu.user + cpu.system) / 1000 / (elapsedS * 1000)) * 100) },
  };
}

/**
 * Runs one load step. `sessions`: [{ cookie, csrf, ... }]; `planFor(session, index)`: the request list of connection
 * `index`. `overallRate` (req/s over all connections) paces the run; without it every connection sends as fast as it can.
 */
export async function bench({ baseUrl, stack, title, sessions, planFor, connections, durationS, overallRate, timeoutS = 10 }) {
  const autocannon = await loadAutocannon();
  const recorder = new Recorder();
  const plans = Array.from({ length: connections }, (_, i) => toRequests(planFor(sessions[i % sessions.length], i), sessions[i % sessions.length], recorder));
  const monitor = await startMonitor(stack);
  const cpu0 = process.cpuUsage();
  const started = Date.now();
  const result = await runAutocannon(autocannon, { baseUrl, connections, durationS, timeoutS, overallRate, plans });
  // Measured before the monitor stops, as before: the elapsed time is the load run's own.
  const elapsedAt = Date.now();
  const resources = await monitor.stop();
  const cpu = process.cpuUsage(cpu0);
  return summarise({ title, started, elapsedAt, connections, overallRate, result, recorder, resources, cpu });
}
