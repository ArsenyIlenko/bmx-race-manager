import type ExcelJS from 'exceljs'
import { check, validateRiders, type Rider } from '../core/model'
export type Sheet = { green?: boolean; name: string; rows: string[][] }
export type Mapping = { header: number; name: number; bib: number; rating: number }
function display(cell: ExcelJS.Cell) {
  let v = cell.value
  if (v && typeof v === 'object' && ('formula' in v || 'sharedFormula' in v)) {
    v = cell.result
    if (v == null) return '#НЕТ ЗНАЧЕНИЯ'
  }
  if (v instanceof Date) return v.toISOString().slice(0, 10).split('-').reverse().join('.')
  if (typeof v === 'number' && /^0+$/.test(cell.numFmt))
    return String(v).padStart(Math.min(32, cell.numFmt.length), '0')
  if (v && typeof v === 'object') {
    if ('error' in v) return '#ОШИБКА'
    if ('richText' in v)
      return v.richText
        .map((t) => t.text)
        .join('')
        .trim()
    if ('text' in v) return v.text.trim()
  }
  return String(v ?? '').trim()
}
export async function readSheets(bytes: ArrayBuffer): Promise<Sheet[]> {
  check(bytes.byteLength <= 10 * 1024 * 1024, 'Выберите книгу до 10 МБ.')
  const { default: Excel } = await import('exceljs')
  const book = new Excel.Workbook()
  await book.xlsx.load(bytes)
  check(book.worksheets.length, 'Книга не содержит листов.')
  return book.worksheets.flatMap((sh) => {
    check(
      sh.rowCount <= 10000 && sh.columnCount <= 256 && sh.rowCount * sh.columnCount <= 300000,
      'Лист слишком большой. Скопируйте список в отдельную книгу.',
    )
    const cols = sh.columnCount
    // Для листа с посевом ссылки B/C указывают на строку списка категории.
    // Рейтинг берём из A этой строки, а не из итогового места H.
    const green = sh.properties.tabColor?.argb?.toUpperCase() === 'FF92D050'
    const linked = green && sh.getCell('A2').text.trim().toLowerCase() === 'заезд'
    const rows = Array.from({ length: sh.rowCount }, (_, i) =>
      Array.from({ length: cols }, (_, j) => display(sh.getCell(i + 1, j + 1))),
    )
    if (linked)
      rows.forEach((row, i) => {
        let rating = ''
        // Читаем только прямые ссылки внутри книги. Пустая ячейка-источник
        // может иметь закэшированное значение 0 в протоколе.
        for (const col of [2, 3]) {
          const ref = sh.getCell(i + 1, col).formula?.match(/^'?([^'!]+)'?!\$?([A-Z]{1,3})\$?(\d+)$/i)
          if (!ref) continue
          const source = book.getWorksheet(ref[1])
          if (!source || +ref[3] === 0 || +ref[3] > source.rowCount) {
            row[col - 1] = '#ОШИБКА'
            continue
          }
          row[col - 1] = display(source.getCell(ref[2] + ref[3]))
          if (col === 2) rating = display(source.getCell(+ref[3], 1))
        }
        row.push(i === 1 ? 'Рейтинг' : rating)
      })
    // В официальной стартовой книге на одном листе может быть несколько списков.
    const headers = rows.flatMap((row, i) =>
      /^(место|№ п\/п)$/i.test(row[0]) &&
      /^номер$/i.test(row[1]) &&
      /^код UCI$/i.test(row[2]) &&
      /^фамилия/i.test(row[3])
        ? [i]
        : [],
    )
    if (headers.length)
      return headers.map((header, i) => {
        const section = rows
          .slice(header + 1, headers[i + 1])
          .filter(
            (row) =>
              /^(\d+|НС|НФ|ДСК|DNS|DNF|DSQ)$/i.test(row[0]) &&
              (row[1] || row[3]) &&
              !(row[1].startsWith('#') && row[3].startsWith('#')),
          )
        return {
          name:
            headers.length === 1
              ? sh.name
              : sh.name + ' · ' + (i + 1) + ' · ' + (rows[header - 1]?.[0] ?? ''),
          green,
          rows: [rows[header], ...section],
        }
      })
    return [{ name: sh.name, green, rows }]
  })
}
export function guess(rows: string[][]): Mapping {
  for (const [header, cols] of rows.slice(0, 30).entries()) {
    const name = cols.findIndex((x) => /^(фио?|участник|спортсмен|фамилия)(\s|$)/i.test(x))
    const bib = cols.findIndex((x) => /номер|^№$|^bib$/i.test(x))
    const heat = cols.some((x) => /^заезд$/i.test(x))
    const rating = heat
      ? cols.findIndex((x) => /^рейтинг$/i.test(x))
      : cols.findIndex((x) => /место|рейтинг|ранг|позиц|результат/i.test(x))
    if (name >= 0 && bib >= 0) return { header: header + 1, name, bib, rating }
  }
  return { header: 1, name: -1, bib: -1, rating: -1 }
}
export function preview(sheet: Sheet, m: Mapping, existing: Rider[], limit: number) {
  check(
    m.header >= 0 && Number.isInteger(m.header) && m.header < sheet.rows.length,
    'Укажите номер строки заголовков. Без заголовка укажите 0.',
  )
  check(
    m.bib >= 0 && m.name >= 0 && new Set([m.bib, m.name, m.rating]).size === 3,
    'Выберите разные столбцы для ФИО, номера и рейтинга.',
  )
  const headings = sheet.rows[m.header - 1] ?? []
  const extras = {
    uci: /^(код UCI|UCI ID|UCI)$/i,
    birth: /^дата( рожд|$)/i,
    rank: /^разряд/i,
    region: /^(субъект|регион)/i,
    club: /^(спортивная организация|принадлежность|клуб)/i,
  }
  const riders: Rider[] = []
  const errors: string[] = []
  let skipped = 0
  sheet.rows.slice(m.header).forEach((row, i) => {
    const name = row[m.name] ?? '',
      bib = (row[m.bib] ?? '').replace(/^(\d+)\s+([а-яёa-z])$/i, '$1$2'),
      raw = row[m.rating] ?? ''
    if (!name && !bib) {
      if (raw) skipped++
      return
    }
    const rider = {
      name,
      bib,
      ...Object.fromEntries(
        Object.entries(extras).flatMap(([field, pattern]) => {
          const value = row[headings.findIndex((title) => pattern.test(title))]
          return value && value !== '0' && !value.startsWith('#') ? [[field, value]] : []
        }),
      ),
      rating: !raw || /^(не участвовал[а]?|НС|НФ|ДСК|DNS|DNF|DSQ)$/i.test(raw) ? null : Number(raw),
      id: crypto.randomUUID(),
    }
    try {
      check(
        ![name, bib, raw].some((s) => s.startsWith('#')),
        'Ошибка формулы. Проверьте ячейку в Excel.',
      )
      validateRiders([...existing, ...riders, rider], limit)
      riders.push(rider)
    } catch (e) {
      errors.push('Строка ' + (i + m.header + 1) + '. ' + (e as Error).message)
    }
  })
  check(riders.length || errors.length, 'Нет строк с участниками.')
  return { riders, errors, skipped }
}
