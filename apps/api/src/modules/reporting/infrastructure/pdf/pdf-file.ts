import { deflateSync } from 'node:zlib';

/** A text of the document information: UTF-16, so every language is right. */
export const pdfText = (text: string): string => `<feff${Buffer.from(text, 'utf16le').swap16().toString('hex')}>`;

/** The numbered objects of a PDF and its cross-reference table. */
export class PdfFile {
  private readonly objects: (Buffer | null)[] = [];

  /** An object other objects point to before it is written. */
  reserve(): number {
    return this.objects.push(null);
  }

  set(id: number, content: string): void {
    this.objects[id - 1] = Buffer.from(content, 'latin1');
  }

  add(content: string): number {
    const id = this.reserve();
    this.set(id, content);
    return id;
  }

  stream(data: Buffer, entries = ''): number {
    const packed = deflateSync(data);
    const id = this.reserve();
    this.objects[id - 1] = Buffer.concat([
      Buffer.from(`<< /Length ${packed.length} /Filter /FlateDecode ${entries}>>\nstream\n`, 'latin1'),
      packed,
      Buffer.from('\nendstream', 'latin1'),
    ]);
    return id;
  }

  bytes(root: number, info: number): Uint8Array {
    const parts: Buffer[] = [];
    let length = 0;
    const write = (part: Buffer | string) => {
      const data = typeof part === 'string' ? Buffer.from(part, 'latin1') : part;
      parts.push(data);
      length += data.length;
    };
    // The second line tells every program that the file is binary.
    write('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n');
    const offsets = this.objects.map((object, i) => {
      const offset = length;
      write(`${i + 1} 0 obj\n`);
      write(object ?? 'null');
      write('\nendobj\n');
      return offset;
    });
    const xref = length;
    write(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n`);
    for (const offset of offsets) write(`${String(offset).padStart(10, '0')} 00000 n \n`);
    write(`trailer\n<< /Size ${offsets.length + 1} /Root ${root} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    return new Uint8Array(Buffer.concat(parts));
  }
}
