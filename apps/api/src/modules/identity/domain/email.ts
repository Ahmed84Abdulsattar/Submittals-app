export const normaliseEmail = (email: string): string => email.trim().toLowerCase();

/** True when the address ends with `@<allowed domain>`, compared case-insensitively (ADR-0013). */
export const hasAllowedDomain = (email: string, allowedDomain: string): boolean =>
  normaliseEmail(email).endsWith(`@${allowedDomain.trim().toLowerCase()}`);
