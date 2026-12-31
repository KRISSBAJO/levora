import { deflateRawSync } from 'node:zlib'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { BookReview } from '../../src/renderer/src/words/BookReview'
import { breaths, readWordFile, repeats, titled } from '../../src/renderer/src/words/wordFile'

function zip(files: Record<string, string>): Uint8Array<ArrayBuffer> {
  const parts: Buffer[] = []
  const list: Buffer[] = []
  let at = 0
  for (const [name, text] of Object.entries(files)) {
    const [raw, n] = [deflateRawSync(Buffer.from(text)), Buffer.from(name)]
    const head = Buffer.alloc(30)
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(8, 8); head.writeUInt16LE(n.length, 26)
    const entry = Buffer.alloc(46)
    entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(8, 10); entry.writeUInt32LE(raw.length, 20); entry.writeUInt16LE(n.length, 28); entry.writeUInt32LE(at, 42)
    parts.push(head, n, raw); list.push(entry, n)
    at += 30 + n.length + raw.length
  }
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(at, 16)
  return new Uint8Array(Buffer.concat([...parts, ...list, end]))
}
const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
const p = (text: string, rPr = '', style = ''): string => `<w:p>${style && `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>`}<w:r><w:rPr>${rPr}</w:rPr>${text.split('\n').map((t) => `<w:t xml:space="preserve">${t}</w:t>`).join('<w:br/>')}</w:r></w:p>`
const RED = '<w:b/><w:color w:val="EE0000"/>'
const doc = (body: string, name = 'Praise.docx'): File => new File([zip({
  'word/styles.xml': `<w:styles ${NS}><w:style w:styleId="H1"><w:name w:val="heading 1"/></w:style><w:style w:styleId="Song"><w:basedOn w:val="H1"/></w:style></w:styles>`,
  'word/document.xml': `<w:document ${NS}><w:body>${body}</w:body></w:document>`
})], name)

describe('songs in a Word document', () => {
  it('takes red capitals as titles and writes repeats out', async () => {
    const found = await readWordFile(doc([
      p('ALL MY MORNING', RED), p('First line here'), p('Second line'), p(''),
      p('2. TODAY O, I’LL SING', RED), p(''), p('Sing it loud (x2)'), p('Now (d/c)'), p(''), p('CHORUS:', '<w:b/>'), p('Joy'), p('Peace'), p('2ce')
    ].join('')))
    expect(found).toEqual([
      { title: 'All My Morning', text: 'First line here\nSecond line', loose: false },
      { title: "Today O, I'll Sing", text: 'Sing it loud\nSing it loud\n\nNow\n\n[CHORUS]\nJoy\nPeace\n\nJoy\nPeace', loose: false }
    ])
  })
  it('knows titles by their style, and keeps a bold chorus as words', async () => {
    const found = await readWordFile(doc(p('Grace Church') + p('One', '', 'Song') + p('Words a\nWords b') + p('Two', '', 'Song') + p('Loud', '<w:b/>') + p('Louder', '<w:b/>')))
    expect(found.map((f) => [f.title, f.text, f.loose])).toEqual([['Praise', 'Grace Church', true], ['One', 'Words a\nWords b', false], ['Two', 'Loud\nLouder', false]])
    const bold = await readWordFile(doc(p('One', '<w:b/>') + p('a') + p('') + p('Loud', '<w:b/>') + p('Louder', '<w:b/>') + p('') + p('Two', '<w:b/>') + p('b')))
    expect(bold.map((f) => [f.title, f.text])).toEqual([['One', 'a\n\nLoud\nLouder'], ['Two', 'b']])
  })
  it('takes the === titles of a text file pasted into Word, even one with nothing under it', async () => {
    const found = await readWordFile(doc(p('=== One ===') + p('a') + p('Loud', '<w:b/>') + p('=== Empty ===') + p('=== Two ===\nb')))
    expect(found.map((f) => [f.title, f.text])).toEqual([['One', 'a\nLoud'], ['Two', 'b']])
  })
  it('never drops a coloured last line unseen', async () => {
    const found = await readWordFile(doc(p('ONE', RED) + p('a line of words') + p('and one more') + p('') + p('TWO', RED) + p('b') + p('') + p('Shake it up', RED)))
    expect(found.at(-1)).toEqual({ title: 'Shake it up', text: '', loose: true })
    const save = vi.fn()
    render(<BookReview found={found} onSave={save} onClose={() => {}} />)
    await userEvent.click(screen.getAllByRole('button', { name: 'Join to the song above' })[1])
    await userEvent.click(screen.getByRole('button', { name: 'Save 2 songs' }))
    expect(save.mock.calls[0][0][1]).toEqual({ title: 'Two', text: 'b\n\nShake it up' })
  })
  it('makes one song of a document without titles, and refuses what is no Word document', async () => {
    expect(await readWordFile(doc(p('Only words') + p('and more'), 'My Song.docx'))).toEqual([{ title: 'My Song', text: 'Only words\nand more', loose: false }])
    await expect(readWordFile(new File(['old'], 'a.doc'))).rejects.toThrow(/Save As/)
    await expect(readWordFile(doc(p('')))).rejects.toThrow(/no words/)
  })
  it('reads the marks singers write', () => {
    expect(['Praise Him 2x', 'Praise Him (2ce)', 'Praise Him [x 3]', 'Praise Him twice', 'Psalm 2', 'Seven (x2) times'].map((l) => repeats(l))).toEqual([
      { text: 'Praise Him', times: 2 }, { text: 'Praise Him', times: 2 }, { text: 'Praise Him', times: 3 }, { text: 'Praise Him', times: 2 }, { text: 'Psalm 2', times: 1 }, { text: 'Seven times', times: 1 }
    ])
    expect(titled('12) YOU ALONE (x2)')).toBe('You Alone')
    expect(breaths('We have been walking on the road for long, from the early morning, and that is why we sing')).toEqual(['We have been walking on the road for long,', 'from the early morning, and that is why we sing'])
  })
  it('shows them before saving: a false title is joined, a loose piece is left out', async () => {
    const save = vi.fn()
    render(<BookReview found={[{ title: 'Church', text: 'Hello', loose: true }, { title: 'One', text: 'a', loose: false }, { title: 'Louder', text: 'b', loose: false }]} onSave={save} onClose={() => {}} />)
    expect(screen.getByRole('button', { name: 'Save 2 songs' })).toBeInTheDocument()
    await userEvent.click(screen.getAllByRole('button', { name: 'Join to the song above' })[1])
    await userEvent.type(screen.getByRole('textbox', { name: 'Title 2' }), ' Song')
    await userEvent.click(screen.getByRole('button', { name: 'Save 1 song' }))
    expect(save).toHaveBeenCalledWith([{ title: 'One Song', text: 'a\n\nLouder\nb' }])
  })
})
