import { IsoDateTimeSchema } from '@innovo/contracts';
import { z } from 'zod';

const Pixels = z.number().int().min(1);

/** One stored rendition of the project photo; its bytes are the blob `project-image:<projectId>:<size>`. */
const StoredRenditionSchema = z.object({ contentType: z.string(), width: Pixels, height: Pixels });

/**
 * The project photo next to the project (D43). `version` goes up by one whenever the bytes change (the cache buster
 * `v` and the ETag); a focal-point change keeps it.
 */
export const StoredProjectImageSchema = z.object({
  version: z.number().int().min(1),
  focalX: z.number().min(0).max(1),
  focalY: z.number().min(0).max(1),
  updatedAt: IsoDateTimeSchema,
  banner: StoredRenditionSchema,
  thumb: StoredRenditionSchema,
});

export type StoredProjectImage = z.infer<typeof StoredProjectImageSchema>;
