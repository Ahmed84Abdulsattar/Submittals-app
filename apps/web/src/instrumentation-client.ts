import { config } from 'zod';

/**
 * Runs in the browser before the app's code (Next.js client instrumentation). Zod compiles its object parsers with
 * `new Function` when the page allows it, and probes that once, when the first schema is defined. Our Content Security
 * Policy forbids eval, so the probe always fails; the throw is caught, but Firefox still reports it as a page error on
 * every page. `jitless` skips the probe and the compiled parsers; parsing is the same, without eval.
 */
config({ jitless: true });
