/** Cuts words into the pieces the listening model knows (byte-pair encoding; the lower a piece's number, the sooner it is joined). */
export function wordPieces(tokens: readonly string[]): (word: string) => number[] {
  const rank = new Map(tokens.map((t, i) => [t, i]))
  // The model writes every byte as a printable letter.
  const plain = (b: number): boolean => (b > 32 && b < 127) || (b > 160 && b < 173) || b > 173
  const letter: string[] = []
  for (let b = 0, extra = 256; b < 256; b++) letter[b] = String.fromCharCode(plain(b) ? b : extra++)
  const utf8 = new TextEncoder()
  const cache = new Map<string, number[]>()
  const join = (chunk: string): number[] => {
    let parts = Array.from(utf8.encode(chunk), (b) => letter[b])
    for (;;) {
      let at = -1
      let low = Infinity
      for (let i = 0; i + 1 < parts.length; i++) {
        const r = rank.get(parts[i] + parts[i + 1])
        if (r !== undefined && r < low) [low, at] = [r, i]
      }
      if (at < 0) break
      parts = [...parts.slice(0, at), parts[at] + parts[at + 1], ...parts.slice(at + 2)]
    }
    return parts.map((p) => rank.get(p)).filter((x): x is number => x !== undefined)
  }
  return (word) => {
    let ids = cache.get(word)
    if (!ids) {
      ids = (` ${word}`.match(/'s|'t|'re|'ve|'m|'ll|'d| ?\p{L}+| ?\p{N}+| ?[^\s\p{L}\p{N}]+|\s+/gu) ?? []).flatMap(join)
      cache.set(word, ids)
    }
    return ids
  }
}
