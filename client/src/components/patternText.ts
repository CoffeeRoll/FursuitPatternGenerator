/** Wording and choices shared by the pattern pages (the head's and the paws'). */

export const PAPERS = [
  { id: 'letter', name: 'US Letter' },
  { id: 'a4', name: 'A4' },
  { id: 'legal', name: 'US Legal' },
  { id: 'tabloid', name: 'Tabloid' },
  { id: 'a3', name: 'A3' },
  { id: 'a0', name: 'A0 (copy shop)' },
  { id: 'plotter36', name: '36" plotter' },
]

export function fmtLen(mm: number, units: 'mm' | 'in') {
  return units === 'mm' ? `${Math.round(mm)} mm` : `${(mm / 25.4).toFixed(1)}"`
}

export function saText(mm: number) {
  const frac = Math.round((mm / 25.4) * 16)
  const g = (a: number, b: number): number => (b ? g(b, a % b) : a)
  const d = g(frac, 16) || 1
  return `Seam allowance ${mm.toFixed(1)} mm (${frac / d}/${16 / d}") included`
}
