/**
 * A minimal PDF writer for the mock's month-end export (docs/05 section 10.8: "Excel and PDF in Innovo branding").
 * Text only (Helvetica), A4, one column: the demo's stand-in for the API's branded report (ADR-0025).
 */

const PAGE = { width: 595, height: 842, margin: 50, lineHeight: 14, fontSize: 10 } as const;
const LINES_PER_PAGE = Math.floor((PAGE.height - 2 * PAGE.margin) / PAGE.lineHeight);

/** Codes 0x80 to 0x9F of the font's WinAnsi encoding (a space = unused); 0xA0 to 0xFF are the Latin-1 characters. */
const WIN_ANSI = '€ ‚ƒ„…†‡ˆ‰Š‹Œ Ž  ‘’“”•–—˜™š›œ žŸ';

/** Characters the standard font does not have, written another way. */
const PLAIN: Readonly<Record<string, string>> = { '\t': '    ', '≤': '<=', '≥': '>=', '−': '-', '→': '->', '\u200b': '', '\ufeff': '' };

/** One character in a PDF string: as it is, as an octal code, or "?" when the font cannot show it (e.g. Arabic). */
function encode(char: string): string {
  const plain = PLAIN[char];
  if (plain !== undefined) return plain;
  if (/[\\()]/.test(char)) return `\\${char}`;
  const code = char.codePointAt(0) ?? 0;
  if (code >= 0x20 && code <= 0x7e) return char;
  const extra = WIN_ANSI.indexOf(char);
  if (extra >= 0) return `\\${(0x80 + extra).toString(8)}`;
  if (code >= 0xa0 && code <= 0xff) return `\\${code.toString(8)}`;
  // A letter with another accent keeps its base letter.
  const base = char.normalize('NFD').charAt(0);
  return /[A-Za-z]/.test(base) ? base : '?';
}

const escape = (text: string): string => [...text.normalize('NFC')].map(encode).join('');

function pageStream(lines: readonly string[]): string {
  const ops = lines.map((line, i) => {
    const y = PAGE.height - PAGE.margin - i * PAGE.lineHeight;
    return `BT /F1 ${PAGE.fontSize} Tf ${PAGE.margin} ${y} Td (${escape(line)}) Tj ET`;
  });
  return ops.join('\n');
}

/** Lines of text to a PDF document (bytes). Long lines are cut, long documents continue on the next page. */
export function writePdf(lines: readonly string[]): Uint8Array {
  const pages: string[][] = [];
  for (let i = 0; i < Math.max(lines.length, 1); i += LINES_PER_PAGE)
    pages.push(lines.slice(i, i + LINES_PER_PAGE).map((l) => l.slice(0, 95)));
  // Objects: 1 catalog, 2 pages, 3 font, then per page a page object and a content stream.
  const objects: string[] = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pages.map((_, i) => `${4 + 2 * i} 0 R`).join(' ')}] /Count ${pages.length} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  ];
  pages.forEach((page, i) => {
    const stream = pageStream(page);
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.width} ${PAGE.height}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + 2 * i} 0 R >>`,
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    );
  });
  let body = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((object, i) => {
    offsets.push(body.length);
    body += `${i + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) body += `${String(offset).padStart(10, '0')} 00000 n \n`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(body);
}
