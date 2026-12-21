/** The parts of an AudioBuffer the bank needs; lets tests use plain objects. */
export interface BufferLike {
  length: number
  numberOfChannels: number
}

interface Entry<B> {
  buffer: B
  bytes: number
  pinned: boolean
  lastUsed: number
}

export interface BankStats {
  samples: number
  bytes: number
  budgetBytes: number
  evictions: number
}

/**
 * Decoded samples, held in memory so nothing is decoded during a performance.
 *
 * Memory is counted as decoded PCM (32-bit float per sample per channel).
 * When the budget is exceeded the least recently used unpinned samples are
 * released. Samples in the loaded kit are pinned and never evicted mid-service.
 */
export class SampleBank<B extends BufferLike = AudioBuffer> {
  private entries = new Map<string, Entry<B>>()
  private clock = 0
  private evictions = 0

  constructor(private budgetBytes = 512 * 1024 * 1024) {}

  static bytesOf(buffer: BufferLike): number {
    return buffer.length * buffer.numberOfChannels * 4
  }

  add(id: string, buffer: B, opts: { pinned?: boolean } = {}): void {
    this.entries.set(id, {
      buffer,
      bytes: SampleBank.bytesOf(buffer),
      pinned: opts.pinned ?? false,
      lastUsed: ++this.clock
    })
    this.enforceBudget(id)
  }

  /** Decodes and stores an encoded file (WAV etc.), unless already loaded. */
  async load(
    id: string,
    data: () => Promise<ArrayBuffer>,
    decode: (bytes: ArrayBuffer) => Promise<B>,
    opts: { pinned?: boolean } = {}
  ): Promise<B> {
    const existing = this.entries.get(id)
    if (existing) {
      if (opts.pinned) existing.pinned = true
      existing.lastUsed = ++this.clock
      return existing.buffer
    }
    const buffer = await decode(await data())
    this.add(id, buffer, opts)
    return buffer
  }

  get(id: string): B | undefined {
    const e = this.entries.get(id)
    if (!e) return undefined
    e.lastUsed = ++this.clock
    return e.buffer
  }

  has(id: string): boolean {
    return this.entries.has(id)
  }

  setPinned(id: string, pinned: boolean): void {
    const e = this.entries.get(id)
    if (e) e.pinned = pinned
    if (!pinned) this.enforceBudget()
  }

  remove(id: string): void {
    this.entries.delete(id)
  }

  setBudget(bytes: number): void {
    this.budgetBytes = bytes
    this.enforceBudget()
  }

  stats(): BankStats {
    let bytes = 0
    for (const e of this.entries.values()) bytes += e.bytes
    return { samples: this.entries.size, bytes, budgetBytes: this.budgetBytes, evictions: this.evictions }
  }

  private enforceBudget(keep?: string): void {
    let total = this.stats().bytes
    if (total <= this.budgetBytes) return
    const candidates = [...this.entries.entries()]
      .filter(([id, e]) => !e.pinned && id !== keep)
      .sort((a, b) => a[1].lastUsed - b[1].lastUsed)
    for (const [id, e] of candidates) {
      if (total <= this.budgetBytes) break
      this.entries.delete(id)
      total -= e.bytes
      this.evictions++
    }
  }
}
