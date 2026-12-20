/** SVG path data (24×24 view box, stroked) for the editor's icons. */
export const ICON_PATHS = {
  // A sparkle: presets and getting started.
  start: ['M12 3v4', 'M12 17v4', 'M3 12h4', 'M17 12h4', 'M12 8.5 13.2 10.8 15.5 12 13.2 13.2 12 15.5 10.8 13.2 8.5 12 10.8 10.8z'],
  // A round head.
  head: ['M12 3.5c4.4 0 7.5 3.3 7.5 7.6 0 4.6-3.4 9.4-7.5 9.4s-7.5-4.8-7.5-9.4C4.5 6.8 7.6 3.5 12 3.5z'],
  // A snout seen from the side, with a nose.
  muzzle: ['M4 8.5c3-1.5 7-1.6 11-.6l4 1.3c1.4.5 1.4 2.4 0 2.9l-2.8 1', 'M4 15.5c3 1.3 7 1.4 10.5.4l1.7-.7', 'M17.6 8.6c.9 0 1.6.7 1.6 1.6'],
  eyes: ['M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z', 'M12 9.2a2.8 2.8 0 1 1 0 5.6 2.8 2.8 0 0 1 0-5.6z'],
  // Two pointed ears.
  ears: ['M4 20 6.5 4l5 9', 'M20 20 17.5 4l-5 9'],
  // A tuft of hair.
  hair: ['M6 20c0-6 1-11 6-15', 'M10.5 20c0-5 1.5-9 6.5-12', 'M15 20c0-3 1.5-6 5-8'],
  // A fur ruff round the neck.
  neck: ['M8 3v5', 'M16 3v5', 'M4 9c3 2.5 13 2.5 16 0', 'M4 9l2 9 3-3.5 3 4.5 3-4.5 3 3.5 2-9'],
  // A paint drop.
  color: ['M12 3.5s6 6.4 6 10.5a6 6 0 0 1-12 0c0-4.1 6-10.5 6-10.5z', 'M9.5 14.5a2.5 2.5 0 0 0 2.5 2.5'],
  // A dashed seam line between two pieces.
  seams: ['M4 4c4 3 4 13 0 16', 'M20 4c-4 3-4 13 0 16', 'M12 4v2.5', 'M12 9.5v2.5', 'M12 15v2.5'],
  // A ruler.
  fit: ['M3.5 15.5 15.5 3.5l5 5-12 12z', 'M7.5 11.5l2 2', 'M10.5 8.5l1.5 1.5', 'M13.5 5.5l2 2'],
  // Tools on the 3D view.
  orbit: ['M12 7.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9z', 'M2.5 12c0-1.9 4.3-3.4 9.5-3.4s9.5 1.5 9.5 3.4-4.3 3.4-9.5 3.4S2.5 13.9 2.5 12z'],
  paint: ['M5 13 13 5l6 6-8 8z', 'M5 13l-1.5 4.5 3 3L11 19', 'M19.5 15.5s1.5 1.8 1.5 2.8a1.5 1.5 0 0 1-3 0c0-1 1.5-2.8 1.5-2.8z'],
  draw: ['M4 20c3-1 4-6 7-8s6-1 9-7', 'M4 20h.01'],
  dart: ['M4 5h16', 'M7 5l5 14l5-14'],
  move: ['M12 3v18', 'M3 12h18', 'M12 3l-2.5 2.5', 'M12 3l2.5 2.5', 'M12 21l-2.5-2.5', 'M12 21l2.5-2.5', 'M3 12l2.5-2.5', 'M3 12l2.5 2.5', 'M21 12l-2.5-2.5', 'M21 12l-2.5 2.5'],
  file: ['M6 3h8l4 4v14H6z', 'M14 3v4h4'],
  chevron: ['M6 9l6 6 6-6'],
  eye: ['M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z', 'M12 10a2 2 0 1 1 0 4 2 2 0 0 1 0-4z'],
} as const satisfies Record<string, readonly string[]>

export type IconName = keyof typeof ICON_PATHS
