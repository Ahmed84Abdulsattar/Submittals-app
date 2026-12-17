import { Canvas, CONTENT, PAGE, type TextStyle } from './canvas';
import { PdfFile, pdfText } from './pdf-file';
import { Typography } from './typography';

const LINE = 1.5;

interface Running {
  /** Document title, also in the head of every page after the first. */
  readonly title: string;
  readonly footer: string;
}

/** Pages filled from top to bottom: what does not fit goes to the next page. */
export class PdfDocument {
  readonly type = new Typography();
  readonly pages: Canvas[] = [];
  /** Where the next thing starts. */
  y: number = PAGE.top;

  constructor(private readonly running: Running) {
    this.addPage();
  }

  get canvas(): Canvas {
    return this.pages.at(-1) ?? this.addPage();
  }

  /** A page of its own for the next part, without the running title: the part draws its head there. */
  startPart(): void {
    this.addPage(false);
  }

  private addPage(titled = this.pages.length > 0): Canvas {
    const page = new Canvas(this.type);
    if (titled) {
      page.text(this.running.title, PAGE.margin, 38, { size: 8.5, color: 'muted' });
      page.line(PAGE.margin, 46, CONTENT);
    }
    this.pages.push(page);
    this.y = PAGE.top;
    return page;
  }

  /** Starts a page when less than `height` is left; true when it did. */
  ensure(height: number): boolean {
    if (this.y + height <= PAGE.height - PAGE.bottom) return false;
    this.addPage();
    return true;
  }

  space(height: number): void {
    this.y += height;
  }

  /** Lines of text at the left margin, wrapped. */
  paragraph(text: string, style: TextStyle): void {
    for (const line of this.type.wrap(text, CONTENT, style.size, style.weight)) {
      this.ensure(style.size * LINE);
      this.y += style.size * LINE;
      this.canvas.text(line, PAGE.margin, this.y - style.size * 0.35, style);
    }
  }

  /** A section title, kept on the page of what follows it (`next` points high). */
  heading(text: string, next: number, hint?: string): void {
    if (this.y > PAGE.top) this.space(20);
    this.ensure(28 + (hint === undefined ? 0 : 14) + next);
    this.paragraph(text, { size: 13, weight: 'semibold' });
    if (hint !== undefined) this.paragraph(hint, { size: 8.5, color: 'muted' });
    this.space(8);
  }

  private footers(): void {
    const at = PAGE.height - 28;
    this.pages.forEach((page, i) => {
      page.line(PAGE.margin, at - 14, CONTENT);
      page.text(this.running.footer, PAGE.margin, at, { size: 8, color: 'muted' });
      page.text(`Page ${i + 1} of ${this.pages.length}`, PAGE.width - PAGE.margin, at, { size: 8, color: 'muted', align: 'end' });
    });
  }

  /** The finished file: page numbers, fonts, title and language. */
  bytes(): Uint8Array {
    this.footers();
    const file = new PdfFile();
    const [catalog, tree] = [file.reserve(), file.reserve()];
    const fonts = this.type.embed(file);
    const size = `/MediaBox [0 0 ${PAGE.width} ${PAGE.height}]`;
    const kids = this.pages.map((page) => {
      const content = file.stream(page.content());
      return file.add(`<< /Type /Page /Parent ${tree} 0 R ${size} /Resources << /Font ${fonts} >> /Contents ${content} 0 R >>`);
    });
    file.set(tree, `<< /Type /Pages /Kids [${kids.map((id) => `${id} 0 R`).join(' ')}] /Count ${kids.length} >>`);
    file.set(catalog, `<< /Type /Catalog /Pages ${tree} 0 R /Lang (en-GB) /ViewerPreferences << /DisplayDocTitle true >> >>`);
    const info = file.add(`<< /Title ${pdfText(this.running.title)} /Author (Innovo) /Creator (Innovo Submittals) >>`);
    return file.bytes(catalog, info);
  }
}
