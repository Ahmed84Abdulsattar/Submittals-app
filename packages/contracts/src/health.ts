import { z } from 'zod';

/** GET /api/health — liveness of the API and its storage. */
export const HealthResponseSchema = z.object({
  status: z.literal('ok'),
  /** Parts that do not answer while the app still works without them, e.g. `storage` (/api/ready). */
  degraded: z.array(z.string()).optional(),
});

export type HealthResponse = z.infer<typeof HealthResponseSchema>;
