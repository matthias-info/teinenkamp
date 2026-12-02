// Thin layout layer over jsPDF + autotable in the sober style of professional heating-cost
// statements: black and greys, hairlines, grey section bands. Red is reserved for missing data.
// The writer keeps a vertical cursor `y` (mm) and starts a new page when content does not fit.

export const PAGE = { left: 22, right: 190, top: 40, bottom: 272 };
PAGE.width = PAGE.right - PAGE.left;

/** Grey levels (0 = black, 255 = white). */
export const GREY = { black: 0, text: 20, muted: 95, rule: 160, hair: 205, band: 228 };
export const RED = [190, 0, 0];
const MISSING_FILL = [255, 244, 204];

/** Cell style for missing values / placeholders. */
export const MISSING_STYLE = { textColor: RED, fillColor: MISSING_FILL, fontStyle: "bold" };

/** The standard PDF font (WinAnsi) lacks some characters; replace them with readable equivalents. */
export const pdfText = text => String(text ?? "")
  .replace(/₂/g, "2").replace(/−/g, "-").replace(/→/g, "->")
  .replace(/≥/g, ">=").replace(/≤/g, "<=").replace(/\s?‰/g, " Promille").replace(/[  ]/g, " ");

/** A missing value is an autotable cell object carrying MISSING_STYLE. */
export const isMissing = cell => typeof cell === "object" && cell.styles === MISSING_STYLE;
/** Text of a plain string or an autotable cell object. */
export const cellText = cell => (typeof cell === "object" ? cell.content : cell);

const BASE_STYLES = { font: "helvetica", fontSize: 8.3, cellPadding: { top: 1.25, bottom: 1.25, left: 1.6, right: 1.6 }, textColor: GREY.text, lineWidth: 0 };
export const COMPACT_STYLES = { ...BASE_STYLES, fontSize: 7.8, cellPadding: { top: 1.25, bottom: 1.25, left: 1.3, right: 1.3 } };

export class PdfWriter {
  constructor(doc) {
    this.doc = doc;
    this.y = PAGE.top;
  }

  font(size, style = "normal", color = GREY.text) {
    const { doc } = this;
    doc.setFont("helvetica", style);
    doc.setFontSize(size);
    Array.isArray(color) ? doc.setTextColor(...color) : doc.setTextColor(color);
  }

  newPage() {
    this.doc.addPage();
    this.y = PAGE.top;
  }

  /** Starts a new page if `height` mm do not fit below the cursor. */
  ensureSpace(height) {
    if (this.y + height > PAGE.bottom) this.newPage();
  }

  /** Wrapped paragraph at the cursor. */
  paragraph(text, { size = 9, style = "normal", color = GREY.text, gap = 1.6, x = PAGE.left, width = PAGE.width } = {}) {
    this.font(size, style, color);
    const lines = this.doc.splitTextToSize(pdfText(text), width);
    const height = lines.length * size * 0.43;
    this.ensureSpace(height + gap);
    this.doc.text(lines, x, this.y);
    this.y += height + gap;
  }

  /** Single line of text at the cursor; missing values are drawn bold red on a yellow background. */
  text(cell, x, size, style = "normal", align = "left", color = GREY.text) {
    const { doc } = this;
    const text = cellText(cell);
    if (isMissing(cell)) {
      this.font(size, "bold", RED);
      const width = doc.getTextWidth(text);
      doc.setFillColor(...MISSING_FILL);
      doc.rect((align === "right" ? x - width : x) - 0.5, this.y - size * 0.34, width + 1, size * 0.45, "F");
    } else {
      this.font(size, style, color);
    }
    doc.text(text, x, this.y, { align });
  }

  /** Bold label at the cursor without moving it (used above small tables). */
  label(text, size = 9) {
    this.font(size, "bold", GREY.black);
    this.doc.text(text, PAGE.left, this.y);
  }

  /**
   * Grey section band. `keep` is the height (mm) of the whole section: if it does not fit,
   * the section starts on a new page so heading and table stay together.
   */
  band(title, keep = 18) {
    const { doc } = this;
    this.ensureSpace(keep + 3);
    this.y += 3;
    doc.setFillColor(GREY.band);
    doc.rect(PAGE.left, this.y - 4.2, PAGE.width, 6, "F");
    this.font(9, "bold", GREY.black);
    doc.text(pdfText(title), PAGE.left + 2, this.y);
    this.y += 5;
  }

  /**
   * Table at the cursor. Header gets a black rule, body rows hairlines, and rows listed in
   * `totals` a black rule above. Tables are never split across pages.
   */
  table({ totals = [], lines = true, ...options }) {
    const { doc } = this;
    window.autoTable(doc, {
      startY: this.y,
      margin: { left: PAGE.left, right: 210 - PAGE.right, top: PAGE.top, bottom: 297 - PAGE.bottom },
      theme: "plain", pageBreak: "avoid", rowPageBreak: "avoid",
      styles: BASE_STYLES,
      headStyles: { fontStyle: "bold", textColor: GREY.black, fontSize: 7.8 },
      ...options,
      didDrawCell: data => {
        if (!lines) return;
        const { x, y, width, height } = data.cell;
        if (data.section === "head") {
          doc.setDrawColor(GREY.black); doc.setLineWidth(0.3);
          doc.line(x, y + height, x + width, y + height);
        }
        if (data.section === "body") {
          const isTotal = totals.includes(data.row.index);
          doc.setDrawColor(isTotal ? GREY.black : GREY.hair); doc.setLineWidth(isTotal ? 0.3 : 0.1);
          if (isTotal) doc.line(x, y, x + width, y);
          else if (data.row.index < data.table.body.length - 1) doc.line(x, y + height, x + width, y + height);
        }
      },
    });
    this.y = doc.lastAutoTable.finalY + 3;
  }

  /** Borderless two-column key/value list. */
  keyValues(rows, keyWidth = 62) {
    this.table({
      columnStyles: { 0: { cellWidth: keyWidth, textColor: GREY.muted }, 1: { fontStyle: "normal" } },
      styles: { ...BASE_STYLES, cellPadding: { top: 0.7, bottom: 0.7, left: 0, right: 1 } },
      body: rows,
      lines: false,
    });
  }

  /** Double underline below the amount column of the table just drawn (final amount). */
  doubleUnderline(columnWidth = 35) {
    const { doc } = this;
    doc.setDrawColor(GREY.black); doc.setLineWidth(0.25);
    doc.line(PAGE.right - columnWidth, this.y - 3, PAGE.right, this.y - 3);
    doc.line(PAGE.right - columnWidth, this.y - 2.4, PAGE.right, this.y - 2.4);
    this.y += 3;
  }
}
