import { strToU8, zipSync, type Zippable } from 'fflate'
import { download, type Novel } from './model'
import { arrange } from './chapters'

export type Includes = { chapters: boolean; characters: boolean; notes: boolean; cover: boolean }
type ExportCover = { bytes: Uint8Array; width: number; height: number }
type Manuscript = Pick<Novel, 'title' | 'design'> & {
  chapters: { title: string; body: string }[]
  image?: ExportCover
}

const fileName = (n: Manuscript) =>
  n.title.replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').slice(0, 120) || 'Manuscript'

export function downloadBundle(n: Novel, include: Includes) {
  const document: Novel = {
    title: n.title,
    created: n.created,
    genre: n.genre,
    synopsis: include.chapters ? n.synopsis : '',
    design: { ...n.design, dedication: include.chapters ? n.design.dedication : '' },
    cover: include.cover ? n.cover : undefined,
    chapters: include.chapters ? n.chapters.map(c => ({ ...c, history: [] })) : [],
    volumes: include.chapters ? n.volumes : [],
    characters: include.characters ? n.characters : [],
    links: include.characters ? n.links : [],
    notes: include.notes ? n.notes : [],
    pins: [],
  }
  const bundle = { format: 'CrosSTales', version: 1, document }
  download(fileName(n) + '.crosstales', JSON.stringify(bundle), 'application/json')
}

export function downloadMarkdown(n: Manuscript, cover?: string) {
  const text = [
    '# ' + n.title,
    cover?.startsWith('data:image/webp;base64,') ? '![Cover](' + cover + ')' : '',
    n.design.author,
    n.design.dedication,
    ...n.chapters.map(c => '## ' + c.title + '\n\n' + c.body),
  ].filter(Boolean).join('\n\n')
  download(fileName(n) + '.md', text, 'text/markdown;charset=utf-8')
}

// Isolate printing from the studio and modal. User prose only ever becomes
// text nodes, including when it contains HTML-like text.
export async function printManuscript(n: Manuscript, cover?: string) {
  const frame = document.createElement('iframe')
  frame.title = 'Print manuscript'
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0;left:-100vw;'
  document.body.append(frame)
  try {
    const page = frame.contentDocument!
    page.title = fileName(n)
    const style = page.createElement('style')
    style.textContent = `
      @page { margin: 22mm }
      body { font: 12pt/1.8 Georgia, serif; overflow-wrap: anywhere }
      img { display: block; margin: auto; max-width: 80%; max-height: 140mm }
      p { white-space: pre-wrap }
      h2 { break-before: page }
    `
    page.head.append(style)
    if (cover?.startsWith('data:image/webp;base64,')) {
      const image = page.createElement('img')
      image.src = cover
      page.body.append(image)
      await image.decode()
    }
    function append(tag: 'h1' | 'h2' | 'p', text: string) {
      const node = page.createElement(tag)
      node.textContent = text
      page.body.append(node)
    }
    append('h1', n.title)
    append('p', n.design.author)
    append('p', n.design.dedication)
    for (const chapter of n.chapters) {
      append('h2', chapter.title)
      append('p', chapter.body)
    }
    frame.contentWindow!.print()
  } finally {
    setTimeout(() => frame.remove(), 1000)
  }
}

// A JPEG is supported by both Word and EPUB 3 readers. Only decode covers
// stored by the local uploader, never external URLs embedded in a manuscript.
export async function exportCover(source: string): Promise<ExportCover> {
  if (!source.startsWith('data:image/webp;base64,'))
    throw new Error('Unable to read the cover. Try exporting without it.')
  const img = new Image()
  img.src = source
  await img.decode()
  const canvas = document.createElement('canvas')
  const width = canvas.width = img.naturalWidth
  const height = canvas.height = img.naturalHeight
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(img, 0, 0)
  const jpeg = canvas.toDataURL('image/jpeg', .94).split(',')[1]
  return { bytes: Uint8Array.from(atob(jpeg), ch => ch.charCodeAt(0)), width, height }
}

function wordCover({ width, height }: ExportCover) {
  const size = 'cx="' + width * 9525 + '" cy="' + height * 9525 + '"'
  return `<w:p><w:r><w:drawing>
    <wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
      xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
      xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"
      xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
      <wp:extent ${size}/><wp:docPr id="1" name="Cover"/>
      <a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
        <pic:pic>
          <pic:nvPicPr><pic:cNvPr id="0" name="Cover"/><pic:cNvPicPr/></pic:nvPicPr>
          <pic:blipFill><a:blip r:embed="cover"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>
          <pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext ${size}/></a:xfrm>
            <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
          </pic:spPr>
        </pic:pic>
      </a:graphicData></a:graphic>
    </wp:inline>
  </w:drawing></w:r></w:p>`
}

// Project only the selected sections. In particular, never export revision history
// or deleted chapters as part of a library download.
export function selectedManuscript(n: Novel, include: Includes): Manuscript {
  const chapters: Manuscript['chapters'] = []
  if (include.chapters) {
    for (const { chapter } of arrange(n.chapters))
      chapters.push({ title: chapter.title, body: chapter.body })
  }
  if (include.characters) {
    const names = new Map(n.characters.map(c => [c.id, c.name]))
    for (const c of n.characters)
      chapters.push({ title: c.name, body: [c.role, c.bio].filter(Boolean).join('\n\n') })
    if (n.links.length) chapters.push({
      title: 'Relationships',
      body: n.links.map(l =>
        [names.get(l.from), l.label, names.get(l.to)].filter(Boolean).join(' — ')
      ).join('\n'),
    })
  }
  if (include.notes) {
    for (const note of n.notes)
      chapters.push({ title: note.title, body: [note.category, note.body].filter(Boolean).join('\n\n') })
  }
  return {
    title: n.title,
    design: { ...n.design, dedication: include.chapters ? n.design.dedication : '' },
    chapters,
  }
}

const xml = (s: string) =>
  s
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const pack = (files: Record<string, string>): Zippable =>
  Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)]))
export function exportBook(n: Manuscript, kind: string) {
  const safe = fileName(n)
  if (kind === 'txt') {
    download(
      safe + '.txt',
      [
        n.title,
        n.design.author,
        n.design.dedication,
        ...n.chapters.map((c) => c.title + '\n\n' + c.body),
      ]
        .filter(Boolean)
        .join('\n\n\n'),
    )
    return
  }
  if (kind === 'docx') {
    const p = (s: string, bold = false) =>
      '<w:p><w:r>' +
      (bold ? '<w:rPr><w:b/><w:sz w:val="36"/></w:rPr>' : '') +
      '<w:t xml:space="preserve">' +
      xml(s) +
      '</w:t></w:r></w:p>'
    const body = [
      n.image ? wordCover(n.image) : '',
      p(n.title, true),
      p(n.design.author),
      p(n.design.dedication),
      ...n.chapters.flatMap((c) => [
        p(c.title, true),
        ...c.body.split('\n').map((t) => p(t)),
      ]),
    ].join('')
    const files = pack({
      '[Content_Types].xml':
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
      '_rels/.rels':
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
      'word/document.xml':
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
        body +
        '<w:sectPr/></w:body></w:document>',
    })
    if (n.image) {
      files['word/media/cover.jpg'] = n.image.bytes
      files['word/_rels/document.xml.rels'] = strToU8(
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="cover" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/cover.jpg"/></Relationships>',
      )
    }
    download(
      safe + '.docx',
      new Uint8Array(zipSync(files)).buffer,
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    )
    return
  }
  const page = (title: string, body: string) =>
    '<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="en"><head><title>' +
    xml(title) +
    '</title></head><body>' +
    body +
    '</body></html>'
  const pages = [
    { title: n.title, body: n.design.author + '\n' + n.design.dedication },
    ...n.chapters,
  ]
  const manifest = pages
    .map(
      (_, i) =>
        '<item id="p' +
        i +
        '" href="p' +
        i +
        '.xhtml" media-type="application/xhtml+xml"/>',
    )
    .join('')
  const files: Zippable = {
    mimetype: [strToU8('application/epub+zip'), { level: 0 }],
    ...pack({
      'META-INF/container.xml':
        '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
      'book.opf':
        '<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="uid">urn:uuid:' +
        crypto.randomUUID() +
        '</dc:identifier><dc:title>' +
        xml(n.title) +
        '</dc:title><dc:language>en</dc:language><dc:creator>' +
        xml(n.design.author) +
        '</dc:creator><meta property="dcterms:modified">' +
        new Date().toISOString().replace(/\.\d+Z/, 'Z') +
        '</meta></metadata><manifest><item id="nav" properties="nav" href="nav.xhtml" media-type="application/xhtml+xml"/>' +
        (n.image ? '<item id="cover" properties="cover-image" href="cover.jpg" media-type="image/jpeg"/>' : '') +
        manifest +
        '</manifest><spine>' +
        pages.map((_, i) => '<itemref idref="p' + i + '"/>').join('') +
        '</spine></package>',
      'nav.xhtml': page(
        'Contents',
        '<nav epub:type="toc"><h1>Contents</h1><ol>' +
          pages
            .map(
              (p, i) =>
                '<li><a href="p' + i + '.xhtml">' + xml(p.title) + '</a></li>',
            )
            .join('') +
          '</ol></nav>',
      ),
      ...Object.fromEntries(
        pages.map((p, i) => [
          'p' + i + '.xhtml',
          page(
            p.title,
            (n.image && i === 0 ? '<img style="max-width:100%" src="cover.jpg" alt="Cover"/>' : '') +
            '<h1>' +
              xml(p.title) +
              '</h1>' +
              p.body
                .split('\n')
                .map((t) => '<p>' + xml(t) + '</p>')
                .join(''),
          ),
        ]),
      ),
    }),
  }
  if (n.image) files['cover.jpg'] = n.image.bytes
  download(
    safe + '.epub',
    new Uint8Array(zipSync(files)).buffer,
    'application/epub+zip',
  )
}
