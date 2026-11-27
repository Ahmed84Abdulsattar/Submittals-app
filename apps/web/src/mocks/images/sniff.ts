import type { ProjectImageType } from '@innovo/contracts';

/**
 * What the first bytes of an upload say (D43): the image type by its magic number, never by the name or the part
 * header, and the declared pixel size from the header, so a pixel bomb is refused before anything is decoded.
 */
export type Sniffed =
  | { readonly kind: 'image'; readonly type: ProjectImageType; width: number; height: number }
  /** Not a JPEG, PNG or WebP at all (GIF, SVG, text, an .exe renamed .png): 415. */
  | { readonly kind: 'not-allowed' }
  /** Starts like an allowed image but the header is broken or truncated: 422. */
  | { readonly kind: 'unreadable' };

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG = [0xff, 0xd8, 0xff];
const RIFF = [0x52, 0x49, 0x46, 0x46];
const WEBP = [0x57, 0x45, 0x42, 0x50];

const at = (b: Uint8Array, i: number): number => b[i] ?? 0;
const be16 = (b: Uint8Array, i: number): number => (at(b, i) << 8) | at(b, i + 1);
const be32 = (b: Uint8Array, i: number): number => be16(b, i) * 0x10000 + be16(b, i + 2);
const le16 = (b: Uint8Array, i: number): number => at(b, i) | (at(b, i + 1) << 8);
const le24 = (b: Uint8Array, i: number): number => le16(b, i) | (at(b, i + 2) << 16);
const ascii = (b: Uint8Array, i: number, n: number): string =>
  String.fromCharCode(...b.subarray(i, i + n));
const startsWith = (b: Uint8Array, sig: readonly number[], offset = 0): boolean =>
  b.byteLength >= offset + sig.length && sig.every((v, i) => b[offset + i] === v);

type Size = { width: number; height: number } | null;

function pngSize(b: Uint8Array): Size {
  if (b.byteLength < 24 || ascii(b, 12, 4) !== 'IHDR') return null;
  return { width: be32(b, 16), height: be32(b, 20) };
}

/** Start-of-frame markers carry the size; DHT (C4), JPG (C8) and DAC (CC) share the range but do not. */
const isStartOfFrame = (m: number): boolean =>
  m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc;

function jpegSize(b: Uint8Array): Size {
  let i = 2;
  while (i + 9 < b.byteLength) {
    if (at(b, i) !== 0xff) return null;
    const marker = at(b, i + 1);
    if (marker === 0xff) {
      i += 1;
      continue;
    }
    if (isStartOfFrame(marker)) return { height: be16(b, i + 5), width: be16(b, i + 7) };
    if (marker === 0xd9 || marker === 0xda) return null;
    i += marker >= 0xd0 && marker <= 0xd8 ? 2 : 2 + be16(b, i + 2);
  }
  return null;
}

function webpSize(b: Uint8Array): Size {
  if (b.byteLength < 30) return null;
  const chunk = ascii(b, 12, 4);
  if (chunk === 'VP8X') return { width: le24(b, 24) + 1, height: le24(b, 27) + 1 };
  if (chunk === 'VP8L' && at(b, 20) === 0x2f) {
    const bits = at(b, 21) | (at(b, 22) << 8) | (at(b, 23) << 16) | (at(b, 24) << 24);
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  if (chunk === 'VP8 ' && startsWith(b, [0x9d, 0x01, 0x2a], 23))
    return { width: le16(b, 26) & 0x3fff, height: le16(b, 28) & 0x3fff };
  return null;
}

function typeOf(b: Uint8Array): ProjectImageType | null {
  if (startsWith(b, PNG)) return 'image/png';
  if (startsWith(b, JPEG)) return 'image/jpeg';
  if (startsWith(b, RIFF) && startsWith(b, WEBP, 8)) return 'image/webp';
  return null;
}

const SIZE_OF: Readonly<Record<ProjectImageType, (b: Uint8Array) => Size>> = {
  'image/png': pngSize,
  'image/jpeg': jpegSize,
  'image/webp': webpSize,
};

export function sniffImage(bytes: Uint8Array): Sniffed {
  const type = typeOf(bytes);
  if (type === null) return { kind: 'not-allowed' };
  const size = SIZE_OF[type](bytes);
  if (size === null || size.width < 1 || size.height < 1) return { kind: 'unreadable' };
  return { kind: 'image', type, ...size };
}
