import { ApiError } from '@/shared/api';

/** The server's own sentence for a refusal (e.g. the idea was accepted meanwhile), else the screen's message. */
export const reasonOf = (error: unknown, fallback: string): string =>
  error instanceof ApiError && (error.status === 403 || error.status === 409) ? error.reason.message : fallback;
