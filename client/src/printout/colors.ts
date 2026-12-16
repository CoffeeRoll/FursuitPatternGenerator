/** "#rrggbb" as 0..1 channels. Anything else is mid grey. */
export function parseHex(hex: string): [number, number, number] {
  if (typeof hex === 'string' && /^#[0-9a-f]{6}$/i.test(hex)) {
    const v = parseInt(hex.slice(1), 16)
    return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255]
  }
  return [0.5, 0.5, 0.5]
}

/** Blend a hex colour toward white. amount = 0 keeps the colour, 1 gives white. */
export function tint(hex: string, amount: number): [number, number, number] {
  const [r, g, b] = parseHex(hex)
  return [r + (1 - r) * amount, g + (1 - g) * amount, b + (1 - b) * amount]
}
