import { z } from 'zod';

/** GET /api/health — liveness of the API and its storage. */
export const HealthResponseSchema = z.object({
  status: z.literal('ok'),
});

export type HealthResponse = z.infer<typeof HealthResponseSchema>;
