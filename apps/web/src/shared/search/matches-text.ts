import { foldText } from '@innovo/ui';

/**
 * True when every word typed is somewhere in the texts (a code, a name, an e-mail): "i128 tower" finds "i128" + "Tower
 * Residences". Case and accents are ignored; an empty search matches everything. For lists already on the page.
 */
export function matchesText(search: string, ...texts: readonly string[]): boolean {
  const all = foldText(texts.join(' '));
  return foldText(search)
    .split(/\s+/)
    .every((word) => all.includes(word));
}
