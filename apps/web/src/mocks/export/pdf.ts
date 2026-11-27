/**
 * A minimal PDF writer for the mock's month-end export (docs/05 section 10.8: "Excel and PDF in Innovo branding").
 * Text only (Helvetica), A4, one column; the real branded PDF is built by the backend later. No dependencies, no CDN.
 */

const PAGE = { width: 595, height: 842, margin: 50, lineHeight: 14, fontSize: 10 } as const;
const LINES_PER_PAGE = Math.floor((PAGE.height - 2 * PAGE.margin) / PAGE.lineHeight);

const escape = (text: string): string =>
  text.replace(/[\\()]/g, (c) => `\\${c}`).replace(/[^\x20-\x7e]/g, '?');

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
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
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
