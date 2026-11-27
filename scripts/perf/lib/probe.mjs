// Resource probe preloaded into each API / worker process of the local performance stack (`node --import <this> dist/main.js`).
// It does not touch the application: every PERF_PROBE_MS it appends one JSON line to PERF_PROBE_FILE with the process's
// memory, CPU, event-loop utilisation and delay, and its open handles (sockets, timers, files) for leak checks in the soak.
// PERF_PROBE_GC_MS (needs --expose-gc): forces a full GC at that interval and records the heap after it (soak only).
import { appendFileSync } from 'node:fs';
import { monitorEventLoopDelay, performance } from 'node:perf_hooks';

const file = process.env.PERF_PROBE_FILE;
const every = Number(process.env.PERF_PROBE_MS ?? '2000');
const gcEvery = Number(process.env.PERF_PROBE_GC_MS ?? '0');
const label = process.env.PERF_PROBE_LABEL ?? 'api';

if (file !== undefined && file !== '') {
  const delay = monitorEventLoopDelay({ resolution: 10 });
  delay.enable();
  let lastCpu = process.cpuUsage();
  let lastTime = performance.now();
  let lastElu = performance.eventLoopUtilization();
  let heapAfterGc = null;
  let lastGc = Date.now();

  const handles = () => {
    const counts = {};
    for (const type of process.getActiveResourcesInfo()) counts[type] = (counts[type] ?? 0) + 1;
    return counts;
  };

  const sample = () => {
    const gc = globalThis.gc;
    if (gcEvery > 0 && typeof gc === 'function' && Date.now() - lastGc >= gcEvery) {
      gc();
      heapAfterGc = process.memoryUsage().heapUsed;
      lastGc = Date.now();
    }
    const now = performance.now();
    const cpu = process.cpuUsage(lastCpu);
    const elu = performance.eventLoopUtilization(lastElu);
    const mem = process.memoryUsage();
    const line = {
      t: Date.now(),
      pid: process.pid,
      label,
      rss: mem.rss,
      heapUsed: mem.heapUsed,
      heapTotal: mem.heapTotal,
      external: mem.external,
      arrayBuffers: mem.arrayBuffers,
      heapAfterGc,
      // CPU of this process as % of ONE core over the interval (user + system).
      cpuPct: ((cpu.user + cpu.system) / 1000 / (now - lastTime)) * 100,
      elu: elu.utilization,
      delayP99Ms: delay.percentile(99) / 1e6,
      delayMaxMs: delay.max / 1e6,
      handles: handles(),
    };
    delay.reset();
    lastCpu = process.cpuUsage();
    lastTime = now;
    lastElu = performance.eventLoopUtilization();
    heapAfterGc = null;
    try {
      appendFileSync(file, `${JSON.stringify(line)}\n`);
    } catch {
      // the harness may have removed its folder; never disturb the process under test
    }
  };
  setInterval(sample, every).unref();
}
