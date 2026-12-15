export type PdfFont = 'Helvetica' | 'Helvetica-Bold'

// Advance widths (1/1000 em) of the standard Helvetica fonts for ASCII 32..126.
// prettier-ignore
const REGULAR = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, // 32-47
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, // 48-63
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, // 64-79
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, // 80-95
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, // 96-111
  556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584, // 112-126
]

// prettier-ignore
const BOLD = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611,
  975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556,
  333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611,
  611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
]

/** Width of the text in points. Characters outside ASCII count as 556. */
export function textWidth(text: string, size: number, font: PdfFont = 'Helvetica'): number {
  const table = font === 'Helvetica-Bold' ? BOLD : REGULAR
  let w = 0
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    w += code >= 32 && code <= 126 ? table[code - 32] : 556
  }
  return (w * size) / 1000
}

/** Greedy word wrap to a maximum width in points. */
export function wrapText(text: string, size: number, maxWidth: number, font: PdfFont = 'Helvetica'): string[] {
  const lines: string[] = []
  for (const para of text.split('\n')) {
    const words = para.split(' ').filter((w) => w.length > 0)
    let line = ''
    for (const word of words) {
      const candidate = line.length === 0 ? word : line + ' ' + word
      if (textWidth(candidate, size, font) <= maxWidth || line.length === 0) line = candidate
      else {
        lines.push(line)
        line = word
      }
    }
    lines.push(line)
  }
  return lines
}
