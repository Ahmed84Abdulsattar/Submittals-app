// N API processes on one port behind node:cluster with round-robin scheduling: the local stand-in for N API replicas
// behind the Azure Container Apps ingress (scalability test). Each worker loads the probe through its execArgv.
// Environment: PERF_API_ENTRY (dist/main.js), PERF_API_PROCESSES (N), PERF_WORKER_EXEC_ARGV (JSON array).
// Difference to Azure: the primary accepts the connections and hands them over; the ingress balances per request.
import cluster from 'node:cluster';

cluster.schedulingPolicy = cluster.SCHED_RR;

const entry = process.env.PERF_API_ENTRY;
const count = Number(process.env.PERF_API_PROCESSES ?? '2');
const execArgv = JSON.parse(process.env.PERF_WORKER_EXEC_ARGV ?? '[]');
if (entry === undefined) throw new Error('PERF_API_ENTRY is not set');

cluster.setupPrimary({ exec: entry, execArgv });
for (let i = 1; i <= count; i += 1) cluster.fork({ PERF_PROBE_LABEL: `api-${i}` });

cluster.on('exit', (worker, code, signal) => {
  console.error(`[perf:cluster] api process ${worker.process.pid} exited (code ${code}, signal ${signal})`);
});

const stop = () => {
  for (const worker of Object.values(cluster.workers ?? {})) worker?.process.kill();
  setTimeout(() => process.exit(0), 3000).unref();
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
