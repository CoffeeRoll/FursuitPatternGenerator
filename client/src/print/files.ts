/** Binary STL (millimetres) from flat positions and triangle indices. */
export function toStl(name: string, positions: ArrayLike<number>, indices: ArrayLike<number>): Uint8Array {
  const tris = indices.length / 3
  const buf = new ArrayBuffer(84 + tris * 50)
  const dv = new DataView(buf)
  const header = `Fursuit Designer - ${name}`.slice(0, 79)
  for (let i = 0; i < header.length; i++) dv.setUint8(i, header.charCodeAt(i) & 0x7f)
  dv.setUint32(80, tris, true)
  let o = 84
  for (let t = 0; t < tris; t++) {
    const a = indices[3 * t] * 3
    const b = indices[3 * t + 1] * 3
    const c = indices[3 * t + 2] * 3
    const ux = positions[b] - positions[a]
    const uy = positions[b + 1] - positions[a + 1]
    const uz = positions[b + 2] - positions[a + 2]
    const vx = positions[c] - positions[a]
    const vy = positions[c + 1] - positions[a + 1]
    const vz = positions[c + 2] - positions[a + 2]
    let nx = uy * vz - uz * vy
    let ny = uz * vx - ux * vz
    let nz = ux * vy - uy * vx
    const l = Math.hypot(nx, ny, nz) || 1
    nx /= l
    ny /= l
    nz /= l
    dv.setFloat32(o, nx, true)
    dv.setFloat32(o + 4, ny, true)
    dv.setFloat32(o + 8, nz, true)
    o += 12
    for (const v of [a, b, c]) {
      dv.setFloat32(o, positions[v], true)
      dv.setFloat32(o + 4, positions[v + 1], true)
      dv.setFloat32(o + 8, positions[v + 2], true)
      o += 12
    }
    dv.setUint16(o, 0, true)
    o += 2
  }
  return new Uint8Array(buf)
}

let crcTable: Uint32Array | null = null

export function crc32(data: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256)
    for (let n = 0; n < 256; n++) {
      let c = n
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
      crcTable[n] = c >>> 0
    }
  }
  let c = 0xffffffff
  for (let i = 0; i < data.length; i++) c = crcTable[(c ^ data[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

/** A file for `zip`: `deflated`, when given, is the raw DEFLATE stream of `data` (the entry is then compressed). */
export interface ZipEntry {
  name: string
  data: Uint8Array
  deflated?: Uint8Array
}

/**
 * The raw DEFLATE stream of data, by the browser's CompressionStream ('deflate' without its 2-byte zlib header
 * and 4-byte Adler-32 trailer); null where CompressionStream is not available.
 */
export async function deflateRaw(data: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream('deflate'))
  const z = new Uint8Array(await new Response(stream).arrayBuffer())
  return z.length > 6 ? z.subarray(2, z.length - 4) : null
}

/** The entries with their data deflated where that makes them smaller (stored otherwise, also if compressing fails). */
export async function deflateEntries(files: ZipEntry[]): Promise<ZipEntry[]> {
  return Promise.all(
    files.map(async (f) => {
      const d = await deflateRaw(f.data).catch(() => null)
      return d && d.length < f.data.length ? { ...f, deflated: d } : f
    }),
  )
}

/** Minimal ZIP archive: entries with `deflated` data are compressed (DEFLATE), the others stored. */
export function zip(files: ZipEntry[]): Uint8Array {
  const enc = new TextEncoder()
  const chunks: Uint8Array[] = []
  const central: Uint8Array[] = []
  let offset = 0
  for (const f of files) {
    const name = enc.encode(f.name)
    const crc = crc32(f.data)
    const body = f.deflated ?? f.data
    const method = f.deflated ? 8 : 0
    const local = new DataView(new ArrayBuffer(30))
    local.setUint32(0, 0x04034b50, true)
    local.setUint16(4, 20, true)
    local.setUint16(6, 0x0800, true) // UTF-8 names
    local.setUint16(8, method, true)
    local.setUint16(10, 0, true)
    local.setUint16(12, 0x21, true) // 1980-01-01
    local.setUint32(14, crc, true)
    local.setUint32(18, body.length, true)
    local.setUint32(22, f.data.length, true)
    local.setUint16(26, name.length, true)
    local.setUint16(28, 0, true)
    chunks.push(new Uint8Array(local.buffer), name, body)
    const cd = new DataView(new ArrayBuffer(46))
    cd.setUint32(0, 0x02014b50, true)
    cd.setUint16(4, 20, true)
    cd.setUint16(6, 20, true)
    cd.setUint16(8, 0x0800, true)
    cd.setUint16(10, method, true)
    cd.setUint16(12, 0, true)
    cd.setUint16(14, 0x21, true)
    cd.setUint32(16, crc, true)
    cd.setUint32(20, body.length, true)
    cd.setUint32(24, f.data.length, true)
    cd.setUint16(28, name.length, true)
    cd.setUint32(42, offset, true)
    central.push(new Uint8Array(cd.buffer), name)
    offset += 30 + name.length + body.length
  }
  const cdSize = central.reduce((s, c) => s + c.length, 0)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, files.length, true)
  end.setUint16(10, files.length, true)
  end.setUint32(12, cdSize, true)
  end.setUint32(16, offset, true)
  const all = [...chunks, ...central, new Uint8Array(end.buffer)]
  const out = new Uint8Array(all.reduce((s, c) => s + c.length, 0))
  let o = 0
  for (const c of all) {
    out.set(c, o)
    o += c.length
  }
  return out
}
