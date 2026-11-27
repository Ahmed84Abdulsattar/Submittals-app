import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { TokenDecryptionError } from '../domain/errors';

const VERSION = 'v1';
const SALT = 'innovo-sharepoint-token';

/**
 * AES-256-GCM over the delegated refresh token (ADR-0008): authenticated, a fresh IV per message, the key derived from
 * SHAREPOINT_TOKEN_KEY. Format `v1.<iv>.<tag>.<ciphertext>` (base64url). A wrong key or a tampered value fails to open.
 */
export class TokenCipher {
  private readonly key: Buffer;

  constructor(secret: string) {
    this.key = scryptSync(secret, SALT, 32);
  }

  encrypt(plain: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    const parts = [VERSION, iv, cipher.getAuthTag(), body].map((p) =>
      typeof p === 'string' ? p : p.toString('base64url'),
    );
    return parts.join('.');
  }

  decrypt(sealed: string): string {
    const [version, iv, tag, body, extra] = sealed.split('.');
    if (version !== VERSION || iv === undefined || tag === undefined || body === undefined || extra !== undefined) {
      throw new TokenDecryptionError();
    }
    try {
      const decipher = createDecipheriv('aes-256-gcm', this.key, Buffer.from(iv, 'base64url'));
      decipher.setAuthTag(Buffer.from(tag, 'base64url'));
      return Buffer.concat([decipher.update(Buffer.from(body, 'base64url')), decipher.final()]).toString('utf8');
    } catch {
      throw new TokenDecryptionError();
    }
  }
}
