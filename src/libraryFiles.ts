import { strToU8, zipSync } from 'fflate'
import { api, download, newChapter, type BookCard, type RecordData } from './model'

export function titleOf(file: File) {
  return file.name.replace(/\.(txt|md|crosstales)$/i, '').trim().slice(0, 240) || 'Untitled'
}

/** Keep one manuscript per import. Each source becomes one chapter in file name order. */
export async function readChapters(files: File[]) {
  if (!files.length) throw new Error('Choose at least one text file.')
  if (files.reduce((size, file) => size + file.size, 0) > 12 * 1024 * 1024)
    throw new Error('Choose text files under 12 MB combined.')
  const chapters = []
  for (const file of files) {
    if (!/\.(txt|md)$/i.test(file.name))
      throw new Error('Choose .txt or .md files.')
    const bytes = await file.arrayBuffer()
    let body: string
    try {
      body = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
      if (body.includes('\0')) throw new Error()
    } catch {
      throw new Error('Save “' + file.name + '” as UTF-8 text before importing.')
    }
    chapters.push({ ...newChapter(titleOf(file)), body: body.replace(/\r\n?/g, '\n') })
  }
  return chapters
}

/** Store a small embedded thumbnail, keeping the original image on the device. */
export async function readCover(file: File, framing?: { fit: boolean; position: number }) {
  if (!/^image\/(png|jpeg|webp)$/i.test(file.type))
    throw new Error('Choose a PNG, JPEG or WebP cover.')
  const bitmap = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    for (const width of [400, 300, 200]) {
      const scale = framing && !framing.fit
        ? Math.max(width / bitmap.width, width * 1.55 / bitmap.height)
        : Math.min(1, width / bitmap.width, width * (framing ? 1.55 : 1.6) / bitmap.height)
      const w = Math.max(1, Math.round(bitmap.width * scale))
      const h = Math.max(1, Math.round(bitmap.height * scale))
      canvas.width = framing ? width : w
      canvas.height = framing ? Math.round(width * 1.55) : h
      const ctx = canvas.getContext('2d')!
      if (framing) {
        ctx.fillStyle = '#d0a679'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
      }
      const pos = framing && !framing.fit ? framing.position / 100 : .5
      ctx.drawImage(bitmap, (canvas.width-w)*pos, (canvas.height-h)*pos, w, h)
      const data = canvas.toDataURL('image/webp', 0.8)
      if (data.startsWith('data:image/webp;base64,') && data.length <= 65536)
        return data
    }
    throw new Error('Could not fit this image. Try a smaller cover.')
  } finally {
    bitmap.close()
  }
}

export async function exportSelection(books: BookCard[]) {
  const entries: Record<string, Uint8Array> = {}
  for (const [index, book] of books.entries()) {
    const { document } = await api<RecordData>('novels/' + book.id)
    const name = document.title.replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').slice(0, 120)
    const text = [
      document.title, document.design.author, document.design.dedication,
      ...document.chapters.map((c) => c.title + '\n\n' + c.body),
    ].filter(Boolean).join('\n\n\n')
    entries[(index + 1) + ' - ' + name + '.txt'] = strToU8(text)
  }
  download('CrosSTales manuscripts.zip', new Uint8Array(zipSync(entries)).buffer, 'application/zip')
}
