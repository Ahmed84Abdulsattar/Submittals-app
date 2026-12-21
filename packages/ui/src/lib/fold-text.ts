/** A text for searching: accents dropped (NFKD, marks removed), lower case, no outer spaces. */
export const foldText = (text: string): string => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim();
