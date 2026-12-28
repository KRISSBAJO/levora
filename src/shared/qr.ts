/**
 * QR codes for short web addresses, made here so pairing a tablet needs no
 * internet and no library. Byte mode, error level L, versions 1 to 5 (up to
 * 106 characters): each of those is a single block of data.
 */

const DATA = [19, 34, 55, 80, 108]
const CHECK = [7, 10, 15, 20, 26]

const EXP: number[] = []
const LOG: number[] = []
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = x
  LOG[x] = i
  x = x & 128 ? (x << 1) ^ 0x11d : x << 1
}
const times = (a: number, b: number): number => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0)

/** Reed–Solomon check bytes. */
function check(data: number[], n: number): number[] {
  let gen = [1]
  for (let i = 0; i < n; i++) {
    const next = new Array<number>(gen.length + 1).fill(0)
    gen.forEach((g, j) => {
      next[j] ^= g
      next[j + 1] ^= times(g, EXP[i])
    })
    gen = next
  }
  const rest = [...data, ...new Array<number>(n).fill(0)]
  for (let i = 0; i < data.length; i++) {
    const f = rest[i]
    if (f) gen.forEach((g, j) => { rest[i + j] ^= times(g, f) })
  }
  return rest.slice(data.length)
}

const MASKS: ((r: number, c: number) => boolean)[] = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (_r, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0
]

/** Long runs, solid blocks and an uneven balance are hard for a camera. */
function penalty(m: boolean[][]): number {
  const n = m.length
  let score = 0
  let dark = 0
  for (let i = 0; i < n; i++) {
    for (const line of [m[i], m.map((r) => r[i])]) {
      let run = 1
      for (let j = 1; j <= n; j++) {
        if (j < n && line[j] === line[j - 1]) run++
        else {
          if (run >= 5) score += run - 2
          run = 1
        }
      }
    }
    for (let j = 0; j < n; j++) {
      if (m[i][j]) dark++
      if (i && j && m[i][j] === m[i - 1][j] && m[i][j] === m[i][j - 1] && m[i][j] === m[i - 1][j - 1]) score += 3
    }
  }
  return score + Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5) * 10
}

/** The code as rows of dark (true) and light squares, without the quiet border it needs around it. */
export function qrCode(text: string, forceMask?: number): boolean[][] {
  const bytes = [...new TextEncoder().encode(text)]
  const v = DATA.findIndex((d) => bytes.length <= d - 2)
  if (v < 0) throw new Error('Too long for a QR code.')

  const bits: number[] = []
  const put = (value: number, n: number): void => { for (let i = n - 1; i >= 0; i--) bits.push((value >> i) & 1) }
  put(4, 4)
  put(bytes.length, 8)
  bytes.forEach((b) => put(b, 8))
  put(0, 4)
  const data: number[] = []
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2))
  for (let i = 0; data.length < DATA[v]; i++) data.push(i % 2 ? 17 : 236)
  const stream = [...data, ...check(data, CHECK[v])].flatMap((b) => [7, 6, 5, 4, 3, 2, 1, 0].map((i) => ((b >> i) & 1) === 1))

  const n = 21 + v * 4
  const grid: (boolean | null)[][] = Array.from({ length: n }, () => new Array<boolean | null>(n).fill(null))
  const ring = (row: number, col: number, r: number, dark: (d: number) => boolean): void => {
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
      if (grid[row + y]?.[col + x] !== undefined) grid[row + y][col + x] = dark(Math.max(Math.abs(x), Math.abs(y)))
    }
  }
  for (const [r, c] of [[3, 3], [3, n - 4], [n - 4, 3]]) ring(r, c, 4, (d) => d !== 2 && d !== 4)
  if (v) ring(n - 7, n - 7, 2, (d) => d !== 1)
  for (let i = 8; i < n - 8; i++) grid[6][i] = grid[i][6] = i % 2 === 0

  const format = (m: boolean[][] | (boolean | null)[][], mask: number): void => {
    let rem = (1 << 3) | mask // level L is 01
    const info = rem
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ (rem >> 9 ? 0x537 : 0)
    const code = ((info << 10) | rem) ^ 0x5412
    const bit = (i: number): boolean => ((code >> i) & 1) === 1
    for (let i = 0; i < 15; i++) {
      // Beside the top left corner, then split between the other two.
      if (i < 6) m[i][8] = bit(i)
      else if (i < 8) m[i + 1][8] = bit(i)
      else if (i === 8) m[8][7] = bit(i)
      else m[8][14 - i] = bit(i)
      if (i < 8) m[8][n - 1 - i] = bit(i)
      else m[n - 15 + i][8] = bit(i)
    }
    m[n - 8][8] = true
  }
  format(grid, 0) // reserves the squares

  const free: [number, number][] = []
  for (let right = n - 1, up = true; right > 0; right -= 2, up = !up) {
    if (right === 6) right--
    for (let k = 0; k < n; k++) {
      const row = up ? n - 1 - k : k
      for (const col of [right, right - 1]) if (grid[row][col] === null) free.push([row, col])
    }
  }
  const drawn = (mask: number): boolean[][] => {
    const m = grid.map((r) => r.map((x) => x === true))
    free.forEach(([r, c], i) => { m[r][c] = (stream[i] ?? false) !== MASKS[mask](r, c) })
    format(m, mask)
    return m
  }
  if (forceMask !== undefined) return drawn(forceMask)
  return MASKS.map((_, i) => drawn(i)).reduce((a, b) => (penalty(b) < penalty(a) ? b : a))
}
