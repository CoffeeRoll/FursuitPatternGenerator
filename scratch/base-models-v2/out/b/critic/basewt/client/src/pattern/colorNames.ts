/** Friendly names for fur colours on the cut list ("Cream #efe9df"). */
const NAMED: [string, string][] = [
  ['White', '#ffffff'],
  ['Snow', '#f6f4f0'],
  ['Cream', '#efe6d2'],
  ['Ivory', '#f4efe6'],
  ['Beige', '#d9c6a5'],
  ['Tan', '#c49a6c'],
  ['Caramel', '#b5713a'],
  ['Ginger', '#d9782d'],
  ['Orange', '#f08a24'],
  ['Rust', '#a8471f'],
  ['Red', '#c62828'],
  ['Burgundy', '#6d1a2b'],
  ['Pink', '#f2a2b8'],
  ['Blush', '#e9cfc7'],
  ['Magenta', '#c2185b'],
  ['Purple', '#7b3fa0'],
  ['Lavender', '#b9a3d9'],
  ['Navy', '#1f2f5c'],
  ['Blue', '#3a6fc4'],
  ['Sky blue', '#8ec5ea'],
  ['Teal', '#1d8a8a'],
  ['Mint', '#a8e0c8'],
  ['Green', '#3f9142'],
  ['Olive', '#7a7a32'],
  ['Lime', '#b6d93a'],
  ['Yellow', '#f5d33b'],
  ['Gold', '#d4a72c'],
  ['Chocolate', '#5a3825'],
  ['Brown', '#7b4f2e'],
  ['Light brown', '#a67b52'],
  ['Charcoal', '#3a3a3c'],
  ['Black', '#141414'],
  ['Dark grey', '#5a5d63'],
  ['Grey', '#8a8f99'],
  ['Silver', '#b9bcc2'],
  ['Light grey', '#d4d6da'],
]

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

export function colorName(hex: string): string {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return hex
  const [r, g, b] = rgb(hex)
  let best = NAMED[0][0]
  let bestD = Infinity
  for (const [name, h] of NAMED) {
    const [r2, g2, b2] = rgb(h)
    const rm = (r + r2) / 2
    const d = (2 + rm / 256) * (r - r2) ** 2 + 4 * (g - g2) ** 2 + (2 + (255 - rm) / 256) * (b - b2) ** 2
    if (d < bestD) {
      bestD = d
      best = name
    }
  }
  return `${best} ${hex.toLowerCase()}`
}
