import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";
import { TEMPLATE_NOTICE, type TemplateBody } from "./schema";

const W = 612, H = 792, M = 54;
const INK = rgb(0.1, 0.12, 0.16), MUTED = rgb(0.4, 0.43, 0.48), RULE = rgb(0.75, 0.77, 0.8);

/** pdf-lib's standard fonts only encode WinAnsi; replace anything else so rendering never throws. */
export function toWinAnsi(s: string) {
  return s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/…/g, "...").replace(/[^\x20-\x7E\xA0-\xFF\n]/g, "");
}

export function wrap(text: string, font: PDFFont, size: number, width: number) {
  const out: string[] = [];
  for (const para of toWinAnsi(text).split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) > width && line) {
        out.push(line);
        line = word;
      } else line = next;
    }
    out.push(line);
  }
  return out;
}

export async function renderTemplatePdf(input: { title: string; body: TemplateBody; brand: string }) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(toWinAnsi(input.title));
  pdf.setCreator(input.brand);
  pdf.setProducer(input.brand);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  let page: PDFPage = pdf.addPage([W, H]);
  let y = H - M;
  const ensure = (h: number) => {
    if (y - h < M + 30) {
      page = pdf.addPage([W, H]);
      y = H - M;
    }
  };
  const text = (s: string, size = 10, f = font, color = INK) => {
    for (const l of wrap(s, f, size, W - 2 * M)) {
      ensure(size + 4);
      page.drawText(l, { x: M, y: y - size, size, font: f, color });
      y -= size + 4;
    }
  };
  const rule = (x1: number, x2: number) => page.drawLine({ start: { x: x1, y }, end: { x: x2, y }, thickness: 0.6, color: RULE });

  text(input.title, 18, bold);
  y -= 6;
  if (input.body.intro) {
    text(input.body.intro, 10, font, MUTED);
    y -= 6;
  }
  for (const s of input.body.sections) {
    ensure(40);
    y -= 8;
    text(s.heading, 12, bold);
    y -= 2;
    if (s.text) {
      text(s.text, 10);
      y -= 4;
    }
    for (const f of s.fields ?? []) {
      ensure(22 * f.lines + 12);
      text(f.label, 9, font, MUTED);
      for (let i = 0; i < f.lines; i++) {
        y -= 18;
        rule(M, W - M);
      }
      y -= 8;
    }
    for (const c of s.checklist ?? []) {
      ensure(18);
      page.drawRectangle({ x: M, y: y - 10, width: 9, height: 9, borderColor: INK, borderWidth: 0.8 });
      const lines = wrap(c, font, 10, W - 2 * M - 18);
      lines.forEach((l, i) => page.drawText(l, { x: M + 16, y: y - 9 - i * 13, size: 10, font, color: INK }));
      y -= Math.max(16, lines.length * 13 + 3);
    }
    if (s.table) {
      const cols = s.table.columns;
      const colW = (W - 2 * M) / cols.length;
      const header = () => {
        ensure(40);
        y -= 4;
        cols.forEach((c, i) => {
          const l = wrap(c, bold, 8, colW - 6)[0] ?? "";
          page.drawText(l, { x: M + i * colW + 3, y: y - 10, size: 8, font: bold, color: INK });
        });
        y -= 14;
        rule(M, W - M);
      };
      header();
      for (let r = 0; r < s.table.rows; r++) {
        if (y - 22 < M + 30) {
          page = pdf.addPage([W, H]);
          y = H - M;
          header();
        }
        const top = y;
        y -= 22;
        rule(M, W - M);
        for (let i = 0; i <= cols.length; i++) page.drawLine({ start: { x: M + i * colW, y: top }, end: { x: M + i * colW, y }, thickness: 0.4, color: RULE });
      }
      y -= 6;
    }
  }
  if (input.body.signature) {
    ensure(70);
    y -= 24;
    for (const [label, x1, x2] of [["Signature", M, M + 300], ["Date", M + 330, W - M]] as const) {
      page.drawLine({ start: { x: x1, y }, end: { x: x2, y }, thickness: 0.6, color: INK });
      page.drawText(label, { x: x1, y: y - 11, size: 8, font, color: MUTED });
    }
    y -= 20;
  }
  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    const notice = wrap(TEMPLATE_NOTICE, font, 7, W - 2 * M - 60);
    notice.forEach((l, k) => p.drawText(l, { x: M, y: M - 10 - k * 9, size: 7, font, color: MUTED }));
    p.drawText(`${i + 1} / ${pages.length}`, { x: W - M - 30, y: M - 10, size: 7, font, color: MUTED });
  });
  return pdf.save();
}
