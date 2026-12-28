import type { Signature } from '../bridge'
import type { Race } from '../core/model'

// Только на время этой сессии, отдельно от базы, журнала и резервных копий.
export const panels = new Map<string, Signature[]>()
export const panelFor = (r: Race) => panels.get(r.eventId ?? r.id)

export async function readPanel(file: File): Promise<Signature[]> {
  if (file.size > 15 * 1024 * 1024) throw new Error('Для подписей выберите книгу до 15 МБ.')
  const JSZip = (await import('jszip')).default
  const zip = await JSZip.loadAsync(await file.arrayBuffer())
  const error = 'Выберите книгу по образцу с листом «Итоговый» и тремя подписями.'
  async function xml(path: string) {
    const data = await zip.file(path)?.async('string')
    if (!data) throw new Error(error)
    const doc = new DOMParser().parseFromString(data, 'application/xml')
    if (doc.querySelector('parsererror')) throw new Error(error)
    return doc
  }
  const tags = (doc: Element | Document, name: string) =>
    Array.from(doc.getElementsByTagNameNS('*', name))
  const book = await xml('xl/workbook.xml')
  const sheet = tags(book, 'sheet').find(
    (x) => x.getAttribute('name')?.trim().toLowerCase() === 'итоговый',
  )
  if (!sheet) throw new Error(error)
  async function target(path: string, node: Element, attr = 'id') {
    const id = node.getAttributeNS(
      'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
      attr,
    )
    const slash = path.lastIndexOf('/') + 1,
      folder = path.slice(0, slash)
    const rel = await xml(folder + '_rels/' + path.slice(slash) + '.rels')
    const dest = tags(rel, 'Relationship')
      .find((k) => k.getAttribute('Id') === id)
      ?.getAttribute('Target')
    if (!dest) throw new Error(error)
    const url = new URL(dest, 'https://local.invalid/' + folder)
    if (!url.pathname.startsWith('/xl/')) throw new Error(error)
    return url.pathname.slice(1)
  }
  const path = await target('xl/workbook.xml', sheet)
  const page = await xml(path)
  const strings = zip.file('xl/sharedStrings.xml') ? tags(await xml('xl/sharedStrings.xml'), 'si') : []
  const cells = new Map(tags(page, 'c').map((c) => [c.getAttribute('r'), c]))
  function value(ref: string) {
    const cell = cells.get(ref)
    if (!cell) return ''
    const v = tags(cell, 'v')[0]?.textContent ?? ''
    return (
      (cell.getAttribute('t') === 's'
        ? strings[+v]?.textContent
        : cell.getAttribute('t') === 'inlineStr'
          ? cell.textContent
          : v
      )?.trim() ?? ''
    )
  }
  const row = tags(page, 'row').find(
    (r) => value('A' + r.getAttribute('r')).toLowerCase() === 'главный судья',
  )
  const drawing = tags(page, 'drawing')[0]
  if (!row || !drawing) throw new Error(error)
  const footer = Number(row.getAttribute('r'))
  const drawingPath = await target(path, drawing)
  const shapes = await xml(drawingPath)
  const images = Array.from(shapes.documentElement.children).filter(
    (x) => tags(x, 'pic').length && Number(tags(x, 'row')[0]?.textContent) >= footer,
  )
  const result: Signature[] = []
  for (const [i, letter] of ['A', 'E', 'H'].entries()) {
    const matches = images.filter((x) => {
      const col = Number(tags(x, 'col')[0]?.textContent)
      return (col < 4 ? 0 : col < 7 ? 1 : 2) === i
    })
    const name = value(letter + (footer + 1)) || value('G' + (15 + i))
    if (matches.length !== 1 || !name) throw new Error(error)
    const pic = matches[0]
    const image = zip.file(await target(drawingPath, tags(pic, 'blip')[0], 'embed'))
    if (!image) throw new Error(error)
    const src = await createImageBitmap(await image.async('blob'))
    try {
      const crop = tags(pic, 'srcRect')[0]
      const [l, t, r, b] = ['l', 't', 'r', 'b'].map(
        (key) => Number(crop?.getAttribute(key) ?? 0) / 100000,
      )
      const w = src.width * (1 - l - r),
        h = src.height * (1 - t - b)
      if (!(w > 0 && h > 0)) throw new Error(error)
      const ratio = Math.min(1, 640 / w, 180 / h)
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(w * ratio))
      canvas.height = Math.max(1, Math.round(h * ratio))
      canvas
        .getContext('2d')!
        .drawImage(src, l * src.width, t * src.height, w, h, 0, 0, canvas.width, canvas.height)
      result.push({ name, png: canvas.toDataURL('image/png').split(',')[1] })
    } finally {
      src.close()
    }
  }
  return result
}
