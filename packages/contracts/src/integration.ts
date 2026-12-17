import { z } from 'zod';
import { IsoDateTimeSchema } from './common';
import { LogTypeSchema } from './enums';

/**
 * SharePoint connection (admin, permission `users:manage`; ADR-0008). Nothing here ever carries a token or secret.
 * Errors on these routes: 409 CONFLICT with rule code SHAREPOINT_DISABLED (sync switched off),
 * SHAREPOINT_SIGN_IN_NOT_REQUIRED (app mode), SHAREPOINT_SIGN_IN_REQUIRED or SHAREPOINT_TOKEN_UNREADABLE (sign in again).
 */

export const SharePointAuthModeSchema = z.enum(['delegated', 'app']);

/** NOT_REQUIRED = app mode or sync off; SIGNED_OUT = nobody signed in yet; PENDING = device code issued, not completed. */
export const SharePointSignInStateSchema = z.enum([
  'NOT_REQUIRED',
  'SIGNED_OUT',
  'PENDING',
  'SIGNED_IN',
  'EXPIRED',
  'FAILED',
]);

/** The device-code challenge: the admin opens `verificationUri` and types `userCode` within `expiresInSeconds`. */
export const SharePointDeviceCodeSchema = z.object({
  userCode: z.string(),
  verificationUri: z.string(),
  expiresInSeconds: z.number().int().min(1),
  message: z.string(),
});

/**
 * Whether the sync still runs: SIGN_IN = nobody is signed in, or the sign-in ended; LATE = the last check is older than
 * three poll intervals; NEVER = not checked yet.
 */
export const SharePointHealthSchema = z.enum(['OK', 'SIGN_IN', 'LATE', 'NEVER']);

export const SharePointWatchedFolderSchema = z.object({
  logType: LogTypeSchema,
  /** Folder path in the site's document library (SHAREPOINT_SD_FOLDER / _MS_FOLDER). */
  path: z.string(),
});

/** GET /integrations/sharepoint. */
export const SharePointStatusSchema = z.object({
  enabled: z.boolean(),
  /** Null when sync is off. */
  auth: SharePointAuthModeSchema.nullable(),
  signIn: z.object({
    state: SharePointSignInStateSchema,
    /** Present while `state` is PENDING. */
    challenge: SharePointDeviceCodeSchema.nullable(),
  }),
  /** The signed-in Microsoft account (delegated mode), else null. */
  account: z.string().nullable(),
  /** When the watched folders were last polled, or null. */
  lastPollAt: IsoDateTimeSchema.nullable(),
  /** Null when sync is off. Admins are warned on the Import page unless it is OK. */
  health: SharePointHealthSchema.nullable(),
  folders: z.array(SharePointWatchedFolderSchema),
});

/** POST /integrations/sharepoint/sign-in (201): starts the device-code flow (delegated mode). */
export const SharePointSignInResponseSchema = SharePointDeviceCodeSchema;

/** POST /integrations/sharepoint/poll (202): a poll of the watched folders was queued. */
export const SharePointPollResponseSchema = z.object({ status: z.literal('accepted') });

export type SharePointAuthMode = z.infer<typeof SharePointAuthModeSchema>;
export type SharePointSignInState = z.infer<typeof SharePointSignInStateSchema>;
export type SharePointDeviceCode = z.infer<typeof SharePointDeviceCodeSchema>;
export type SharePointWatchedFolder = z.infer<typeof SharePointWatchedFolderSchema>;
export type SharePointHealth = z.infer<typeof SharePointHealthSchema>;
export type SharePointStatus = z.infer<typeof SharePointStatusSchema>;
export type SharePointPollResponse = z.infer<typeof SharePointPollResponseSchema>;
