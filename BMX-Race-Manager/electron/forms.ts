import ExcelJS from 'exceljs'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { classicLanes, provisional } from '../src/core/rules'
import { formats, type Race } from '../src/core/model'
import type { DocumentKind, Signature } from '../src/bridge'

type Value = string | number
type Cell = {
  value: Value
  label?: string
  span?: number
  depth?: number
  size?: number
  bold?: boolean
  align?: 'left' | 'right' | 'center'
  join?: 'right' | 'left' | 'bottom' | 'top'
  frame?: 'middle' | 'first' | 'last'
}
type Line = { height: number; size: number; cells: Cell[]; shade?: boolean; offset?: number }
type Emblem = { png: string; x: number; y: number; w: number; h: number }
export type Form = {
  widths: number[]
  pages: Line[][]
  left: number
  emblems: Emblem[]
  signatures?: Emblem[]
  chrono: boolean
}
const local = join(__dirname, '..', process.versions.electron ? 'dist' : 'public', 'protocol')
function asset(name: string) {
  const path = join(local, name)
  if (existsSync(path)) return readFileSync(path)
}
function organizations(): string[] {
  const saved = asset('organizations.json')
  if (!saved) return []
  const data: unknown = JSON.parse(saved.toString('utf8').replace(/^\uFEFF/, ''))
  if (!Array.isArray(data) || data.some((x) => typeof x !== 'string'))
    throw new Error('Проверьте список организаций для шапки протокола.')
  return data
}
const cell = (value: Value, props: Omit<Cell, 'value'> = {}): Cell => ({ value, ...props })
const line = (height: number, size: number, cells: Cell[], shade = false, offset = 0): Line => ({
  height,
  size,
  cells,
  shade,
  offset,
})
const text = (value: string, span: number, align: Cell['align'] = 'left', bold = false) =>
  cell(value, { span, align, bold })
const height = (lines: Line[]) => lines.reduce((n, row) => n + row.height, 0)
const caption = ['МЕСТО', 'НОМЕР', 'КОД UCI', 'ФАМИЛИЯ ИМЯ ОТЧЕСТВО', 'ДАТА РОЖД.', 'РАЗРЯД,\nЗВАНИЕ']
const club = 'СПОРТИВНАЯ ОРГАНИЗАЦИЯ'

// Размеры на бумаге в пунктах. Один план строк задаёт и PDF, и печатные листы Excel.
export function makeForm(r: Race, kind: DocumentKind, rows: Value[][]): Form {
  const final = kind === 'final'
  const chrono = kind === 'chrono' || (!final && r.format === 'chrono')
  const groups = !final && !chrono
  const timedFinal = final && r.format === 'chrono'
  const classic = r.format === 'classic'
  const widths = groups
    ? [31.9, 17.8, 22.5, 53.7, 42, 16.5, 59, 23.5, 40.5, 37, 24.3, 24.3, 24.3, 24, 24, 24]
    : chrono
      ? [30.2, 24.6, 24.5, 102.5, 40.6, 22.4, 77.6, 163, 32.9, 32.9]
      : [36.2, 29.3, 29.3, 87.5, 42.6, 26.8, 78.1, ...(timedFinal ? [104, 53.7] : [157.7])]
  const n = widths.length
  const h = r.heading ?? {}
  const orgs = h.logos !== false ? organizations() : []
  const agency = groups && orgs[3] ? orgs[3] : orgs[1]
  const emblems: Emblem[] = []
  function logo(name: string, x: number, y: number, w: number, h: number) {
    const data = asset(name + '.png')
    if (data) emblems.push({ png: data.toString('base64'), x, y, w, h })
  }
  if (h.logos !== false) {
    if (final) {
      logo('left', 0, 2, 54.8, 82.1)
      logo('right', 410.6, 6, 68.2, 78.6)
    } else if (chrono) {
      logo('left', 0, 1.6, 43.3, 35.3)
      logo('right', 494.4, 10.4, 33.6, 26.9)
    } else {
      logo('left', 0, 1.2, 32.7, 30)
      logo('right', 439.5, 5.9, 25.8, 24.8)
    }
  }
  const lines: Line[] = []
  const headSize = groups ? 5.3 : chrono ? 7.3 : 8.8
  const titleSize = groups ? 8.4 : chrono ? 11.4 : 13.7
  const small = groups ? 4.25 : chrono ? 5.8 : 6.8
  const infoHeight = groups ? 6 : chrono ? 8.2 : 8.9
  const header = [h.federation || orgs[0], h.agency || agency, h.association || orgs[2], r.organizer]
  const title = (v: string, size: number, bold = false, frame: Cell['frame'] = 'middle') => {
    const area = widths.reduce((a, b) => a + b) - (final ? 160 : 120)
    const chars = Math.max(1, v.length) * (bold ? 0.53 : 0.46)
    const font = Math.max(size * 0.75, Math.min(size, area / chars))
    const length = Math.ceil((chars * font) / area - 0.001)
    const leading = final ? 1.28 : 1.3
    const extra = lines.length >= 7 && !final ? (groups ? 2.45 : 1.55) : 0
    lines.push(
      line(Math.max(size * leading + extra, font * 1.19 * length), font, [
        cell(v, { span: n, bold, frame }),
      ]),
    )
  }
  header.forEach((v, i) => title(v ?? '', headSize, false, i ? 'middle' : 'first'))
  title(r.name.toUpperCase(), titleSize, true)
  title('ПО ВЕЛОСИПЕДНОМУ СПОРТУ ВМХ', titleSize * 0.73, true)
  const subtitle = h.subtitle || ''
  title(subtitle, titleSize * 0.73, true, final ? 'last' : 'middle')
  title(final ? 'ИТОГОВЫЙ ПРОТОКОЛ' : 'СТАРТОВЫЙ ПРОТОКОЛ', headSize, true, final ? 'first' : 'middle')
  title(
    chrono || timedFinal ? '«ВМХ-Гонка на время»' : formats[r.format],
    headSize,
    false,
    final ? 'middle' : 'last',
  )
  if (final) title(r.category, headSize, true, 'last')
  const date = new Date(r.date + 'T00:00:00Z')
    .toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    .replace(/\s*г\.$/, '')
  const split = 7
  const chief = h.chief || r.judge || ''
  const officials = [chief, h.secretary ?? '', h.finish ?? '']
  const roles = ['Главный судья', 'Главный секретарь', 'Судья на финише']
  lines.push(
    line(infoHeight, small, [
      cell(r.venue, { label: 'МЕСТО ПРОВЕДЕНИЯ: ', span: n, align: 'left', join: 'bottom' }),
    ]),
    line(infoHeight, small, [
      cell(groups ? date.toUpperCase() : date, {
        label: 'ДАТА ПРОВЕДЕНИЯ: ',
        span: n,
        align: 'left',
        join: 'top',
      }),
    ]),
    line(
      infoHeight,
      small,
      [
        text('ИНФОРМАЦИЯ О ГСК СОРЕВНОВАНИЙ:', split, 'left', true),
        text(groups ? 'ТЕХНИЧЕСКИЕ ДАННЫЕ ТРАССЫ:' : '', n - split, 'left', true),
      ],
      true,
    ),
  )
  const track = [
    'НАЗВАНИЕ ТРАССЫ / РЕГ. НОМЕР: ',
    'МАКСИМАЛЬНЫЙ ПЕРЕПАД (HD): ',
    'СУММА ПЕРЕПАДОВ (ТС): ',
    'ДЛИНА КРУГА/КРУГОВ: ',
  ]
  const values = [h.track, h.drop, h.climb, h.distance]
  ;['Технический делегат ФВСР', ...roles].forEach((label, i) => {
    const value = [h.delegate, ...officials][i] ?? ''
    lines.push(
      line(infoHeight, small, [
        cell(label.toUpperCase() + ':', { span: 4, align: 'left', bold: true, join: 'right' }),
        cell(value, { span: split - 4, align: 'right', join: 'left' }),
        cell(groups ? (values[i] ?? '') : '', {
          label: groups ? track[i] : undefined,
          span: n - split,
          align: 'left',
        }),
      ]),
    )
  })
  if (r.format === 'BMX Race 64' && (r.version ? provisional(r.size) : r.size !== 64))
    lines.push(line(10, 6, [text('Предварительная схема', n, 'center', true)]))
  const pages: Line[][] = []
  const index = new Map(r.riders.map((x) => [x.bib, x]))
  function athlete(bib: Value, place: Value, extra: Value[]) {
    const x = index.get(String(bib))
    const profile = [
      place,
      bib,
      x?.uci ?? '',
      x?.name ?? '',
      x?.birth ?? '',
      x?.rank ?? '',
      ...(groups ? [] : [x?.region ?? '']),
      x?.club ?? '',
      ...extra,
    ]
    const normal = groups ? 4.6 : chrono ? 6.2 : 7.4
    const base = groups ? 14.5 : chrono ? 23.3 : 23.9
    let rowHeight = base
    const cells = profile.map((v, j) => {
      const width = widths[j] - 2
      const font =
        j === 3 || j === 1
          ? groups
            ? 6.1
            : chrono
              ? 8.3
              : 10
          : j === 5
            ? small
            : groups && j >= 7
              ? 5.3
              : normal
      const fit = j === 1 ? 1.65 : j === 3 ? 3.25 : 3.3
      const size = Math.max(font * 0.7, Math.min(font, (width * fit) / Math.max(1, String(v).length)))
      const count = String(v)
        .split('\n')
        .reduce((n, s) => n + Math.ceil((s.length * size * 0.55) / width), 0)
      // В составной фамилии перенос по дефису может занять дополнительную строку.
      const wrapped = j === 3 && String(v).length * size > 3 * width ? Math.max(count, 3) : count
      rowHeight = Math.max(rowHeight, size * 1.22 * wrapped + 1)
      return cell(v, { size })
    })
    return line(rowHeight, normal, cells)
  }
  if (groups) {
    let page = [...lines]
    const motos = classic || !!(r.version && (r.size > 32 || (r.updated && r.size <= 8)))
    const byGroup = new Map<number, Value[][]>()
    for (const row of rows) {
      const number = Number(row[0])
      if (!byGroup.has(number)) byGroup.set(number, [])
      byGroup.get(number)!.push(row)
    }
    for (const [number, entries] of byGroup) {
      const left = [...caption, club].map((v) => cell(v, { depth: 2, bold: true }))
      const block = [
        line(9.1, 5.3, [
          text('№ заезда _____' + number + '_____', 7, 'left', true),
          text('Возрастная категория: ' + r.category, n - 7, 'center', true),
        ]),
        line(
          9,
          3.4,
          [
            ...left,
            text(classic ? 'СТАРТОВАЯ ПОЗИЦИЯ' : 'ПОРЯДОК ВЫБОРА', 3, 'center', true),
            text(motos ? 'МОТО ЗАЕЗДЫ' : r.updated ? 'ЗАЕЗД' : 'РЕЗУЛЬТАТ', 3, 'center', true),
            ...(r.updated ? ['МЕСТО'] : ['¼', '½', 'ФИНАЛ']).map((v) =>
              cell(v, {
                bold: true,
                depth: 2,
                span: r.updated ? 3 : 1,
                size: v.length === 1 ? 6 : 3.6,
              }),
            ),
          ],
          true,
        ),
        line(
          9,
          3.4,
          motos
            ? [1, 2, 3, 1, 2, 3].map((v) => cell(v, { bold: true }))
            : [text('№', 3, 'center', true), text(r.updated ? 'НОМЕР' : 'МЕСТО', 3, 'center', true)],
          true,
          7,
        ),
        ...entries.map((row, i) => {
          const a = athlete(row[2], i + 1, [
            ...(classic ? classicLanes[i] : motos ? [i + 1, i + 1, i + 1] : [i + 1, '', '']),
            '',
            '',
            '',
            '',
            '',
            '',
          ])
          if (r.updated) {
            if (motos) {
              const marks = classic ? row.slice(-4, -1) : row.slice(3, 6)
              a.cells.splice(10, 3, ...marks.map((x) => cell(x)))
            }
            a.cells.splice(13, 3, cell(row.at(-1) ?? '', { span: 3 }))
            if (!motos) a.cells.splice(7, 6, cell(row[3], { span: 3 }), cell(number, { span: 3 }))
          }
          return a
        }),
      ]
      if (height(page) + height(block) > 700 && page.length > lines.length) {
        pages.push(page)
        page = [...lines]
      }
      page.push(...block)
    }
    pages.push(page)
  } else {
    if (chrono) lines.push(line(19, 7.3, [text(r.category, n, 'left', true)]))
    else lines.push(line(8.6, 6, [cell('', { span: n })]))
    const labels = [chrono ? '№ п/п' : 'МЕСТО', ...caption.slice(1), 'СУБЪЕКТ, ГОРОД', club]
    const headers = labels.map((v) => cell(v, { bold: true }))
    if (chrono || timedFinal) headers.push(cell('РЕЗУЛЬТАТ', { bold: true, span: chrono ? 2 : 1 }))
    lines.push(line(chrono ? 28.4 : 23, chrono ? 4.7 : 5.6, headers, true))
    const foot: Line[] = []
    if (final) {
      const spans = [4, 3, n - 7]
      foot.push(line(11, 7, [cell('', { span: n })]))
      for (const [i, row] of [roles, officials, ['', '', '']].entries())
        foot.push(
          line(
            i === 2 ? 24 : 11.5,
            8.6,
            row.map((v, i) => cell(v, { span: spans[i] })),
          ),
        )
    }
    let page = [...lines]
    for (const row of rows) {
      const status = final && String(row.at(-1)).match(/(?:^| · )(DNF|DNS|DSQ|REL)$/)?.[1]
      const mark = status ? row[0] + '\n' + status : row[0]
      const entry = athlete(row[2], mark, chrono ? ['', ''] : timedFinal ? [row[8]] : [])
      if (height(page) + entry.height + height(foot) > 708 && page.length > lines.length) {
        pages.push(page)
        page = [...lines]
      }
      page.push(entry)
    }
    page.push(...foot)
    pages.push(page)
  }
  return { pages, widths, emblems, left: chrono ? 21.5 : 50.9, chrono }
}
const escape = (v: Value) =>
  String(v)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('\n', '<br>')

export function formHtml(form: Form) {
  const { widths, left, emblems, pages } = form
  const cols = widths.map((w) => '<col style="width:' + w + 'pt">').join('')
  const renderImages = (images: Emblem[]) =>
    images
      .map(
        ({ x, y, w, h, png }) =>
          `<img alt="" style="left:${x}pt;top:${y}pt;width:${w}pt;height:${h}pt" src="data:image/png;base64,${png}">`,
      )
      .join('')
  const parts = pages.map((page, i) => {
    const rows = page
      .map((row) => {
        const cells = row.cells
          .map(
            (c) =>
              `<td class="${c.frame ?? ''}" colspan="${c.span ?? 1}" rowspan="${c.depth ?? 1}" style="${c.join ? 'border-' + c.join + ':0;' : ''}text-align:${c.align ?? 'center'};font-size:${c.size ?? row.size}pt;font-weight:${c.bold ? 700 : 400}">${c.label ? '<b>' + escape(c.label) + '</b>' : ''}${escape(c.value)}</td>`,
          )
          .join('')
        return `<tr class="${row.shade ? 'gray' : ''}" style="height:${row.height}pt">${cells}</tr>`
      })
      .join('')
    return `<section>${renderImages(i === pages.length - 1 ? emblems.concat(form.signatures ?? []) : emblems)}<table><colgroup>${cols}</colgroup>${rows}</table>${form.chrono ? '<footer>Страница ' + (i + 1) + ' из ' + pages.length + '</footer>' : ''}</section>`
  })
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline';img-src data:">
  <style>@page{size:A4 portrait;margin:54pt 14pt 37pt ${left}pt}
  body{margin:0;color:black;font-family:Calibri,Arial,sans-serif;line-height:1.04;print-color-adjust:exact;-webkit-print-color-adjust:exact}
  section{position:relative;width:${widths.reduce((a, b) => a + b)}pt}section+section{break-before:page}
  img{position:absolute}table{border-collapse:collapse;table-layout:fixed;width:100%}td{padding:0 1pt;vertical-align:middle;border:0.55pt solid #000;overflow-wrap:anywhere}
  tr{break-inside:avoid}.gray{background:#d9d9d9}
  .middle,.first,.last{padding:0 ${form.chrono ? 54 : form.widths.length > 10 ? 49 : 79}pt}
  .first,.middle{border-bottom:0}.middle,.last{border-top:0}
  footer{position:absolute;top:730pt;width:100%;text-align:center;font-size:5.2pt}
  </style></head><body>${parts.join('')}</body></html>`
}

export function printSheets(book: ExcelJS.Workbook, form: Form, title = 'Протокол') {
  const { widths, pages, emblems, left } = form
  // В исходной книге листы рассчитаны на 38, 52 и 62 % при печати.
  // В редакторе используем полноразмерный шрифт, на бумаге — размеры плана.
  const scale = form.chrono ? 52 : widths.length > 10 ? 38 : 62
  const points = (v: number) => Math.round((v * 200) / scale) / 2
  const column = (v: number) => (v * 100) / scale / 5.53
  // При автоподборе по ширине Excel сжимает строки. Компенсируем это и для привязок.
  const rowPoints = (v: number) => points(v * 1.055)
  const images = emblems.map((e) => ({ ...e, id: book.addImage({ base64: e.png, extension: 'png' }) }))
  const border: Partial<ExcelJS.Border> = { style: 'thin', color: { argb: 'FF000000' } }
  for (const [i, page] of pages.entries()) {
    const sh = book.addWorksheet(pages.length === 1 ? title : title + ' ' + (i + 1), {
      views: [{ showGridLines: false }],
      pageSetup: {
        paperSize: 9,
        orientation: 'portrait',
        fitToPage: true,
        scale,
        fitToWidth: 1,
        fitToHeight: 1,
        margins: {
          top: 0.75,
          bottom: 0.75,
          left: left / 72,
          right: form.chrono ? 0.25 : 0.7,
          header: 0.2,
          footer: form.chrono ? 0.68 : 0.3,
        },
      },
    })
    widths.forEach((v, j) => (sh.getColumn(j + 1).width = column(v)))
    for (const [k, row] of page.entries()) {
      const y = k + 1
      sh.getRow(y).height = rowPoints(row.height)
      let col = 1 + (row.offset ?? 0)
      for (const c of row.cells) {
        const span = c.span ?? 1,
          depth = c.depth ?? 1
        if (span > 1 || depth > 1) sh.mergeCells(y, col, y + depth - 1, col + span - 1)
        const dest = sh.getCell(y, col)
        dest.value = c.label
          ? {
              richText: [
                { text: c.label, font: { name: 'Calibri', size: points(row.size), bold: true } },
                { text: String(c.value), font: { name: 'Calibri', size: points(row.size) } },
              ],
            }
          : c.value
        if (typeof c.value === 'string') dest.numFmt = '@'
        dest.font = {
          name: 'Calibri',
          size: points(c.size ?? row.size),
          bold: c.bold ?? false,
          color: { argb: 'FF000000' },
        }
        const wrap = String(c.value).includes('\n') || (!c.frame && !c.span && row.height >= 12)
        dest.alignment = {
          horizontal: c.align ?? 'center',
          vertical: 'middle',
          shrinkToFit: !wrap,
          wrapText: wrap,
        }
        dest.border = {
          left: border,
          right: border,
          ...(!c.frame || c.frame === 'first' ? { top: border } : {}),
          ...(!c.frame || c.frame === 'last' ? { bottom: border } : {}),
        }
        if (c.join) delete dest.border[c.join]
        if (row.shade) dest.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9D9D9' } }
        col += span
      }
    }
    // ExcelJS строит двухточечную привязку по смещениям в EMU (12 700 на пункт).
    function anchor(x: number, y: number) {
      let col = 0,
        row = 0
      while (x >= widths[col]) x -= widths[col++]
      while (y >= page[row].height) y -= page[row++].height
      return {
        col,
        row,
        nativeCol: col,
        nativeColOff: Math.round(column(x) * 5.25 * 12700),
        nativeRow: row,
        nativeRowOff: Math.round(rowPoints(y) * 12700),
      } as ExcelJS.Anchor
    }
    if (i === pages.length - 1)
      for (const e of form.signatures ?? [])
        images.push({ ...e, id: book.addImage({ base64: e.png, extension: 'png' }) })
    for (const { id, x, y, w, h } of images)
      sh.addImage(id, {
        tl: anchor(x, y),
        br: anchor(x + w, y + h),
        editAs: 'oneCell',
      })
    if (form.chrono) sh.headerFooter.oddFooter = '&C&10Страница ' + (i + 1) + ' из ' + pages.length
    sh.pageSetup.printArea = 'A1:' + sh.getCell(page.length, widths.length).address
  }
}

export function signedRace(r: Race, panel?: Signature[]): Race {
  if (!panel) return r
  if (
    panel.length !== 3 ||
    panel.some(
      (s) =>
        !s.name.trim() ||
        s.name.length > 150 ||
        !/^iVBORw0KGgo[A-Za-z0-9+/=]+$/.test(s.png) ||
        s.png.length > 700000,
    )
  )
    throw new Error('Проверьте подписи.')
  const heading = { ...r.heading }
  for (const [i, key] of (['chief', 'secretary', 'finish'] as const).entries()) {
    if (heading[key] && heading[key] !== panel[i].name)
      throw new Error(
        'Судьи в шапке и книге подписей не совпадают. Проверьте раздел «Протоколы» для категории ' +
          r.category +
          '.',
      )
    heading[key] = panel[i].name
  }
  return { ...r, heading }
}

export function sign(form: Form, panel?: Signature[]) {
  if (!panel) return
  const page = form.pages.at(-1)!
  const y = height(page) - 23
  form.signatures = panel.map(({ png }, i) => ({
    png,
    x: [26, 191, 341][i],
    y: y + (i === 1 ? 4 : 0),
    w: [130, 127, 136][i],
    h: i === 1 ? 14 : 21,
  }))
}
