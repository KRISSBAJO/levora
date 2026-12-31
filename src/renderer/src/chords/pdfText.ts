/** The words of a PDF and where each stands on its page, read on this computer. */
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { PdfPage } from './chordBook'

const MOST_BYTES = 60_000_000
const MOST_PAGES = 600

export async function readPdf(file: File, onPage?: (done: number, of: number) => void): Promise<PdfPage[]> {
  if (file.size > MOST_BYTES) throw new Error('This book is too big. Split it into smaller files first.')
  // Only loaded when somebody opens a PDF.
  const pdf = await import('pdfjs-dist')
  pdf.GlobalWorkerOptions.workerSrc = workerUrl
  const task = pdf.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false, disableFontFace: true, useSystemFonts: false, verbosity: 0 })
  try {
    const doc = await task.promise
    if (doc.numPages > MOST_PAGES) throw new Error(`This book has ${doc.numPages} pages. Levora reads up to ${MOST_PAGES} at a time.`)
    const pages: PdfPage[] = []
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n)
      const [left, , right] = page.view
      const { items } = await page.getTextContent()
      pages.push({
        width: right - left,
        items: items.flatMap((i) => ('str' in i && i.str && i.width >= 0
          ? [{ text: i.str, x: i.transform[4] - left, y: i.transform[5], width: i.width, size: Math.round(Math.hypot(i.transform[2], i.transform[3])), font: i.fontName }]
          : []))
      })
      page.cleanup()
      onPage?.(n, doc.numPages)
    }
    return pages
  } catch (e) {
    const name = (e as Error).name
    if (name === 'PasswordException') throw new Error('This PDF is locked with a password. Save a copy without it first.')
    if (/^(InvalidPDF|FormatError|MissingPDF|UnknownError)/.test(name)) throw new Error('This is not a PDF Levora can read.')
    throw e
  } finally {
    void task.destroy()
  }
}
