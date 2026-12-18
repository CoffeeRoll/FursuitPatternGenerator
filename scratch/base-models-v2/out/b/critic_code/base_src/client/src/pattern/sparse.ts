/** Minimal symmetric sparse matrix + preconditioned conjugate gradients. */

export class SparseBuilder {
  private rows: Map<number, number>[]
  readonly n: number
  constructor(n: number) {
    this.n = n
    this.rows = Array.from({ length: n }, () => new Map<number, number>())
  }

  add(i: number, j: number, v: number) {
    const r = this.rows[i]
    r.set(j, (r.get(j) ?? 0) + v)
  }

  /**
   * Build CSR, applying Dirichlet constraints (dof -> value). Returns the
   * matrix and the right-hand-side correction to add to b.
   */
  build(fixed: Map<number, number> = new Map(), rhs?: Float64Array): CsrMatrix {
    const n = this.n
    const b = rhs ?? new Float64Array(n)
    // Move fixed columns to the right-hand side.
    for (let i = 0; i < n; i++) {
      if (fixed.has(i)) continue
      for (const [j, v] of this.rows[i]) {
        const val = fixed.get(j)
        if (val !== undefined) b[i] -= v * val
      }
    }
    let nnz = 0
    for (let i = 0; i < n; i++) nnz += fixed.has(i) ? 1 : this.rows[i].size
    const rowPtr = new Int32Array(n + 1)
    const cols = new Int32Array(nnz)
    const vals = new Float64Array(nnz)
    const diag = new Float64Array(n)
    let k = 0
    for (let i = 0; i < n; i++) {
      rowPtr[i] = k
      const fv = fixed.get(i)
      if (fv !== undefined) {
        cols[k] = i
        vals[k] = 1
        diag[i] = 1
        b[i] = fv
        k++
        continue
      }
      for (const [j, v] of this.rows[i]) {
        if (fixed.has(j)) continue
        cols[k] = j
        vals[k] = v
        if (j === i) diag[i] = v
        k++
      }
    }
    rowPtr[n] = k
    return { n, rowPtr, cols: cols.subarray(0, k), vals: vals.subarray(0, k), diag, rhs: b }
  }
}

export interface CsrMatrix {
  n: number
  rowPtr: Int32Array
  cols: Int32Array
  vals: Float64Array
  diag: Float64Array
  rhs: Float64Array
}

export function mulVec(A: CsrMatrix, x: Float64Array, out: Float64Array) {
  const { n, rowPtr, cols, vals } = A
  for (let i = 0; i < n; i++) {
    let s = 0
    for (let k = rowPtr[i]; k < rowPtr[i + 1]; k++) s += vals[k] * x[cols[k]]
    out[i] = s
  }
}

/** Jacobi-preconditioned CG. x is used as the starting guess and overwritten. */
export function solveCG(A: CsrMatrix, b: Float64Array, x: Float64Array, tol = 1e-9, maxIter = 2000): number {
  const n = A.n
  const r = new Float64Array(n)
  const z = new Float64Array(n)
  const p = new Float64Array(n)
  const Ap = new Float64Array(n)
  mulVec(A, x, Ap)
  let bnorm = 0
  for (let i = 0; i < n; i++) {
    r[i] = b[i] - Ap[i]
    bnorm += b[i] * b[i]
  }
  bnorm = Math.sqrt(bnorm) || 1
  const inv = new Float64Array(n)
  for (let i = 0; i < n; i++) inv[i] = Math.abs(A.diag[i]) > 1e-20 ? 1 / A.diag[i] : 1
  let rz = 0
  for (let i = 0; i < n; i++) {
    z[i] = r[i] * inv[i]
    p[i] = z[i]
    rz += r[i] * z[i]
  }
  let it = 0
  for (; it < maxIter; it++) {
    let rn = 0
    for (let i = 0; i < n; i++) rn += r[i] * r[i]
    if (Math.sqrt(rn) / bnorm < tol) break
    mulVec(A, p, Ap)
    let pAp = 0
    for (let i = 0; i < n; i++) pAp += p[i] * Ap[i]
    if (Math.abs(pAp) < 1e-30) break
    const alpha = rz / pAp
    let rzNew = 0
    for (let i = 0; i < n; i++) {
      x[i] += alpha * p[i]
      r[i] -= alpha * Ap[i]
      z[i] = r[i] * inv[i]
      rzNew += r[i] * z[i]
    }
    const beta = rzNew / rz
    rz = rzNew
    for (let i = 0; i < n; i++) p[i] = z[i] + beta * p[i]
  }
  return it
}
