// Resources during a run (local stack only): API / worker processes from the probe lines (lib/probe.mjs), PostgreSQL
// connections from pg_stat_activity every 2 s, PostgreSQL CPU from its processes (postmaster + backends), machine CPU.
import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { mb, stackDir } from './common.mjs';
import { connectionCounts, pg } from './pg-roles.mjs';

const run = promisify(execFile);

function machineCpu() {
  return cpus().reduce((acc, c) => {
    const total = Object.values(c.times).reduce((s, v) => s + v, 0);
    return { busy: acc.busy + total - c.times.idle, total: acc.total + total };
  }, { busy: 0, total: 0 });
}

/** CPU seconds of this stack's PostgreSQL processes (the postmaster and its children), Windows only; null elsewhere. */
async function postgresCpuSeconds(stack) {
  const pidFile = resolve(stackDir(stack.name), 'pg', 'postmaster.pid');
  if (process.platform !== 'win32' || !existsSync(pidFile)) return null;
  const postmaster = Number(readFileSync(pidFile, 'utf8').split(/\r?\n/)[0]);
  const script = `Get-CimInstance Win32_Process -Filter "Name='postgres.exe'" | ForEach-Object { "$($_.ProcessId),$($_.ParentProcessId),$($_.UserModeTime),$($_.KernelModeTime)" }`;
  try {
    const { stdout } = await run('powershell', ['-NoProfile', '-Command', script], { timeout: 20_000 });
    let ticks = 0;
    for (const line of stdout.split(/\r?\n/)) {
      const [pid, parent, user, kernel] = line.split(',').map(Number);
      if (pid === postmaster || parent === postmaster) ticks += user + kernel;
    }
    return ticks / 1e7;
  } catch {
    return null;
  }
}

function probeSummary(file, from, to) {
  if (!existsSync(file)) return {};
  const byLabel = {};
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (line === '') continue;
    const s = JSON.parse(line);
    if (s.t < from || s.t > to) continue;
    (byLabel[s.label] ??= []).push(s);
  }
  const out = {};
  for (const [label, samples] of Object.entries(byLabel)) {
    const handles = samples.map((s) => Object.values(s.handles).reduce((a, b) => a + b, 0));
    const avg = (f) => samples.reduce((a, s) => a + f(s), 0) / samples.length;
    out[label] = {
      samples: samples.length,
      cpuPctAvg: Math.round(avg((s) => s.cpuPct)),
      cpuPctMax: Math.round(Math.max(...samples.map((s) => s.cpuPct))),
      rssMbStart: mb(samples[0].rss),
      rssMbEnd: mb(samples[samples.length - 1].rss),
      rssMbMax: mb(Math.max(...samples.map((s) => s.rss))),
      heapMbMax: mb(Math.max(...samples.map((s) => s.heapUsed))),
      eluAvg: Math.round(avg((s) => s.elu) * 100) / 100,
      loopDelayP99MaxMs: Math.round(Math.max(...samples.map((s) => s.delayP99Ms))),
      handlesStart: handles[0],
      handlesEnd: handles[handles.length - 1],
      handlesMax: Math.max(...handles),
    };
  }
  return out;
}

/** Starts sampling; `stop()` returns the summary of the window. No-op summary for remote targets. */
export async function startMonitor(stack) {
  if (stack === null) return { stop: async () => ({ remote: true }) };
  const from = Date.now();
  const cpu0 = machineCpu();
  const pg0 = await postgresCpuSeconds(stack);
  const client = new pg.Client({ connectionString: stack.superUrl });
  await client.connect();
  const peak = { total: 0, active: 0, byRole: {} };
  const timer = setInterval(() => {
    connectionCounts(client, stack.database).then((rows) => {
      let total = 0;
      let active = 0;
      const byRole = {};
      for (const r of rows) {
        total += r.n;
        if (r.state === 'active') active += r.n;
        byRole[r.role] = (byRole[r.role] ?? 0) + r.n;
      }
      peak.total = Math.max(peak.total, total);
      peak.active = Math.max(peak.active, active);
      for (const [role, n] of Object.entries(byRole)) peak.byRole[role] = Math.max(peak.byRole[role] ?? 0, n);
    }, () => undefined);
  }, 2000);
  return {
    stop: async () => {
      clearInterval(timer);
      await client.end().catch(() => undefined);
      const to = Date.now();
      const cpu1 = machineCpu();
      const pg1 = await postgresCpuSeconds(stack);
      const seconds = (to - from) / 1000;
      return {
        machineCpuPct: Math.round(((cpu1.busy - cpu0.busy) / (cpu1.total - cpu0.total)) * 100),
        // Sum over the postgres processes alive at each end: a backend that exited in between takes its CPU with it,
        // so a negative difference means "not measurable for this window" (n/a), not a negative load.
        postgresCores: pg0 === null || pg1 === null || pg1 < pg0 ? null : Math.round(((pg1 - pg0) / seconds) * 100) / 100,
        pgConnectionsPeak: peak,
        processes: probeSummary(stack.probeFile, from, to),
      };
    },
  };
}
