// The measured runs of run.mjs: per-scenario benchmarks, the 3,000-employee load model, the stress ramp, the closed-loop
// capacity (for the scalability comparison) and the soak. Each returns { payload, markdown }.
import { fmtMs, prng, sleep } from './common.mjs';
import { startReadyPoller, startSignins } from './background.mjs';
import { bench } from './bench.mjs';
import { callsPerView, pageViews, SCENARIOS } from './mix.mjs';
import { errPct, routeTable, stepTable } from './report.mjs';

const ROLE_KIND = { any: 'mix', member: 'member', admin: 'admin', writer: 'writer' };

export async function scenarios(ctx) {
  const only = ctx.values.only?.split(',');
  const results = [];
  const skipped = [];
  for (const [name, sc] of Object.entries(SCENARIOS)) {
    if (only !== undefined && !only.includes(name)) continue;
    if (ctx.remote && sc.write) {
      skipped.push(name);
      continue;
    }
    const connections = sc.connections ?? Number(ctx.values.connections ?? 10);
    const sessions = await ctx.sessionsFor(ROLE_KIND[sc.role], Math.min(connections, 10));
    const rng = prng(ctx.seed);
    results.push(await bench({
      baseUrl: ctx.baseUrl, stack: ctx.stack, title: name, sessions, connections, durationS: ctx.durationS(20),
      planFor: (s) => sc.build(rng, ctx.targets, s, { sampleUpload: ctx.state?.sampleUpload }),
    }));
    console.log(`[perf] ${name}: ${results.at(-1).rps} req/s, p95 ${fmtMs(results.at(-1).latency.p95)} ms, errors ${errPct(results.at(-1).errors.rate)}`);
    await sleep(3000);
  }
  const markdown = [`### Scenarios (closed loop, no think time, ${ctx.label})`, '', stepTable(results),
    skipped.length > 0 ? `\nSkipped on a remote target (writes): ${skipped.join(', ')}` : ''].join('\n');
  return { payload: { results, skipped }, markdown };
}

/**
 * The load model (D66, 26 Nov 2026: at most 50 users use the app at the same time): `--concurrent` active users (default
 * 50) x (1 / think time) x API calls per page view = req/s; peak = x `--peak`. `--employees 3000 --active 0.1` instead
 * gives the older share-of-employees model (sensitivity). Sign-ins: every active user signs in within 5 minutes
 * (at least 0.2 per second), doubled at peak.
 */
export function loadModel(ctx) {
  const thinkS = Number(ctx.values.think ?? 7.5);
  const peakFactor = Number(ctx.values.peak ?? 2);
  const byShare = ctx.values.active !== undefined;
  const employees = byShare ? Number(ctx.values.employees ?? 3000) : null;
  const active = byShare ? Math.round(employees * Number(ctx.values.active)) : Number(ctx.values.concurrent ?? 50);
  const perView = Math.round(callsPerView(prng(1), ctx.targets) * 100) / 100;
  const nominal = Math.max(1, Math.round((active / thinkS) * perView));
  const signinsPerS = Math.max(0.2, Math.round((active / 300) * 10) / 10);
  return { basis: byShare ? `${employees} employees x ${ctx.values.active}` : 'D66: concurrent users', employees, active, thinkS, perView, nominal, peakFactor, peak: Math.round(nominal * peakFactor), signinsPerS };
}

/** A rate as a multiple of the model's nominal load ("x the 50-user load"). */
const times = (rps, model) => `${Math.round((rps / model.nominal) * 10) / 10} x the ${model.active}-user load`;

async function mixSessions(ctx, model) {
  const count = ctx.remote ? Number(ctx.values.sessions ?? 10) : model.active;
  return ctx.sessionsFor('mix', count);
}

const planner = (ctx) => (s, i) => pageViews(prng(ctx.seed + i), ctx.targets, s.projectIds);

export async function load(ctx) {
  const model = loadModel(ctx);
  const sessions = await mixSessions(ctx, model);
  const connections = ctx.remote ? Number(ctx.values.connections ?? model.active) : model.active;
  const accounts = ctx.remote || ctx.values['no-signin'] ? [] : ctx.signinAccounts();
  const steps = [];
  for (const [phase, rate] of [['nominal', model.nominal], ['peak', model.peak]]) {
    const signins = startSignins(ctx.baseUrl, accounts, phase === 'peak' ? model.signinsPerS * 2 : model.signinsPerS);
    const result = await bench({ baseUrl: ctx.baseUrl, stack: ctx.stack, title: phase, sessions, connections, durationS: ctx.durationS(180), overallRate: rate, planFor: planner(ctx) });
    result.signins = signins.stop();
    steps.push(result);
    console.log(`[perf] load ${phase}: ${result.rps} req/s, p95 ${fmtMs(result.latency.p95)} ms, errors ${errPct(result.errors.rate)}`);
    await sleep(5000);
  }
  const markdown = [`### Load: ${model.active} concurrently active users (${model.basis}), think ${model.thinkS} s, ${model.perView} calls/view: ${model.nominal} req/s nominal, ${model.peak} peak (${ctx.label})`, '',
    stepTable(steps), '', ...steps.flatMap((s) => [`Sign-ins during ${s.title}: ${s.signins.perSecond}/s, p95 ${fmtMs(s.signins.p95)} ms, statuses ${JSON.stringify(s.signins.statuses)}`, '']),
    '#### Per route (nominal)', '', routeTable(steps[0]), '', '#### Per route (peak)', '', routeTable(steps[1])].join('\n');
  return { payload: { model, steps }, markdown };
}

export async function stress(ctx) {
  const model = loadModel(ctx);
  const signin = ctx.values.mix === 'signin';
  const sessions = signin ? await ctx.sessionsFor('mix', 40) : await mixSessions(ctx, model);
  const connections = Number(ctx.values.connections ?? (signin ? 64 : Math.max(model.active, 400)));
  const factor = Number(ctx.values.factor ?? 1.5);
  const maxRate = Number(ctx.values['max-rate'] ?? 5000);
  const planFor = signin ? (s) => SCENARIOS.signin.build(null, null, s) : planner(ctx);
  const steps = [];
  let broke = null;
  for (let rate = Number(ctx.values.start ?? (signin ? 5 : model.peak)); rate <= maxRate; rate = Math.max(rate + 1, Math.round(rate * factor))) {
    const ready = startReadyPoller(ctx.baseUrl);
    const result = await bench({ baseUrl: ctx.baseUrl, stack: ctx.stack, title: `${rate} req/s`, sessions, connections, durationS: ctx.durationS(30), overallRate: rate, planFor });
    result.ready = ready.stop();
    steps.push(result);
    console.log(`[perf] stress ${rate}: ${result.rps} req/s, p95 ${fmtMs(result.latency.p95)} ms, errors ${errPct(result.errors.rate)}, ready ${JSON.stringify(result.ready.statuses)}`);
    if (result.latency.p95 > 2000 || result.errors.rate > 0.01) {
      broke = { rate, achieved: result.rps, p95: result.latency.p95, errorRate: result.errors.rate, statusCodes: result.errors.statusCodes, timeouts: result.errors.timeouts };
      break;
    }
    await sleep(3000);
  }
  await sleep(15_000);
  const recovery = await bench({ baseUrl: ctx.baseUrl, stack: ctx.stack, title: 'recovery', sessions, connections: Math.min(connections, 100), durationS: 30, overallRate: signin ? 2 : model.nominal, planFor });
  const lastGood = steps.filter((s) => s.latency.p95 <= 2000 && s.errors.rate <= 0.01).at(-1);
  const knee = steps.filter((s) => s.latency.p95 <= 500 && s.errors.rate <= 0.01).at(-1);
  const markdown = [`### Stress${signin ? ' (sign-in)' : ''}: ramp x${factor} until p95 > 2 s or errors > 1 % (${ctx.label})`, '', stepTable([...steps, recovery]), '',
    `- Highest step within p95 <= 500 ms: ${knee ? `${knee.rps} req/s (${signin ? 'sign-ins' : times(knee.rps, model)})` : 'none'}; last step within the stop rule: ${lastGood ? `${lastGood.rps} req/s${signin ? '' : ` (${times(lastGood.rps, model)})`}` : 'none'}.`,
    `- Breaking point: ${broke ? `${broke.rate} req/s target (${broke.achieved} achieved), p95 ${fmtMs(broke.p95)} ms, errors ${errPct(broke.errorRate)}, statuses ${JSON.stringify(broke.statusCodes)}, timeouts ${broke.timeouts}` : `not reached up to ${maxRate} req/s`}.`,
    `- Readiness during the steps: ${steps.map((s) => `${s.title}: ${JSON.stringify(s.ready.statuses)}`).join('; ')}.`,
    `- Recovery (30 s at ${recovery.targetRps} req/s after 15 s rest): p95 ${fmtMs(recovery.latency.p95)} ms, errors ${errPct(recovery.errors.rate)}.`].join('\n');
  return { payload: { model, steps, broke, recovery, knee: knee?.rps ?? null, kneeTimesNominal: knee ? knee.rps / model.nominal : null, lastGoodTimesNominal: lastGood ? lastGood.rps / model.nominal : null }, markdown };
}

/** Closed loop with N connections and no think time: the most the stack serves, and at what latency (scalability). */
export async function capacity(ctx) {
  const model = loadModel(ctx);
  const sessions = await mixSessions(ctx, { ...model, active: Math.min(model.active, 100) });
  const runs = [];
  for (const connections of (ctx.values.connections ?? '16,64').split(',').map(Number)) {
    runs.push(await bench({ baseUrl: ctx.baseUrl, stack: ctx.stack, title: `${connections} connections`, sessions, connections, durationS: ctx.durationS(60), planFor: planner(ctx) }));
    console.log(`[perf] capacity ${connections}: ${runs.at(-1).rps} req/s, p95 ${fmtMs(runs.at(-1).latency.p95)} ms`);
    await sleep(5000);
  }
  return { payload: { runs }, markdown: [`### Capacity, page mix, closed loop (${ctx.label})`, '', stepTable(runs)].join('\n') };
}

/** Linear regression slope of y over x (x in hours): MB per hour of growth. */
function slopePerHour(points) {
  if (points.length < 3) return null;
  const n = points.length;
  const mx = points.reduce((s, p) => s + p.x, 0) / n;
  const my = points.reduce((s, p) => s + p.y, 0) / n;
  const num = points.reduce((s, p) => s + (p.x - mx) * (p.y - my), 0);
  const den = points.reduce((s, p) => s + (p.x - mx) ** 2, 0);
  return den === 0 ? null : Math.round((num / den) * 10) / 10;
}

export async function soak(ctx) {
  const model = loadModel(ctx);
  const totalS = ctx.durationS(45 * 60);
  const segmentS = Number(ctx.values.segment ?? 300);
  const rate = Number(ctx.values.rate ?? model.nominal);
  let sessions = await mixSessions(ctx, model);
  const connections = ctx.remote ? Number(ctx.values.connections ?? model.active) : model.active;
  const accounts = ctx.remote ? [] : ctx.signinAccounts();
  const segments = [];
  const started = Date.now();
  while ((Date.now() - started) / 1000 < totalS - 5) {
    const signins = startSignins(ctx.baseUrl, accounts, 0.5);
    const r = await bench({ baseUrl: ctx.baseUrl, stack: ctx.stack, title: `${segments.length + 1}`, sessions, connections, durationS: Math.min(segmentS, totalS - (Date.now() - started) / 1000), overallRate: rate, planFor: planner(ctx) });
    r.signins = signins.stop();
    r.elapsedMin = Math.round((Date.now() - started) / 60000);
    segments.push(r);
    console.log(`[perf] soak ${r.elapsedMin} min: ${r.rps} req/s, p95 ${fmtMs(r.latency.p95)} ms, errors ${errPct(r.errors.rate)}`);
    if ((r.errors.statusCodes?.['401']?.count ?? 0) > 0) sessions = await ctx.sessionsFor('mix', sessions.length, true);
  }
  const api = (r) => Object.entries(r.resources?.processes ?? {}).find(([l]) => l.startsWith('api'))?.[1];
  const after = segments.slice(1).filter((r) => api(r) !== undefined);
  const rssSlope = slopePerHour(after.map((r) => ({ x: r.elapsedMin / 60, y: api(r).rssMbEnd })));
  const handleSlope = slopePerHour(after.map((r) => ({ x: r.elapsedMin / 60, y: api(r).handlesEnd })));
  const failed = segments.reduce((s, r) => s + r.errors.non2xx + r.errors.socketErrors, 0);
  const total = segments.reduce((s, r) => s + r.requests, 0);
  const markdown = [`### Soak: ${Math.round(totalS / 60)} min at ${rate} req/s, ${connections} connections (${ctx.label})`, '',
    stepTable(segments, (r) => `${r.elapsedMin} min`), '',
    `- Requests ${total}, failed ${failed} (${errPct(total === 0 ? 0 : failed / total)}).`,
    `- API RSS trend after the first segment: ${rssSlope ?? 'n/a'} MB/h; open handles trend: ${handleSlope ?? 'n/a'} per hour.`].join('\n');
  return { payload: { model, rate, segments, rssSlopeMbPerHour: rssSlope, handleSlopePerHour: handleSlope, total, failed }, markdown };
}
