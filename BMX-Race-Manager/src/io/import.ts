import type ExcelJS from 'exceljs'
import { check, validateRiders, type Rider } from '../core/model'
export type Sheet = { name: string; rows: string[][] }
export type Mapping = { header: number; name: number; bib: number; rating: number }
function display(cell: ExcelJS.Cell) {
  let v = cell.value
  if (v && typeof v === 'object' && ('formula' in v || 'sharedFormula' in v)) {
    v = cell.result
    if (v == null) return '#НЕТ ЗНАЧЕНИЯ'
  }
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
  return book.worksheets.map((sh) => {
    check(
      sh.rowCount <= 10000 && sh.columnCount <= 256 && sh.rowCount * sh.columnCount <= 300000,
      'Лист слишком большой. Скопируйте список в отдельную книгу.',
    )
    const cols = sh.columnCount
    return {
      name: sh.name,
      rows: Array.from({ length: sh.rowCount }, (_, i) =>
        Array.from({ length: cols }, (_, j) => display(sh.getCell(i + 1, j + 1))),
      ),
    }
  })
}
export function guess(rows: string[][]): Mapping {
  for (const [header, cols] of rows.slice(0, 30).entries()) {
    const name = cols.findIndex((x) => /^(фио?|участник|спортсмен|фамилия)(\s|$)/i.test(x))
    const bib = cols.findIndex((x) => /номер|^№$|^bib$/i.test(x))
    const rating = cols.findIndex((x) => /место|рейтинг|ранг|позиц|результат/i.test(x))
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
  const riders: Rider[] = []
  const errors: string[] = []
  let skipped = 0
  sheet.rows.slice(m.header).forEach((row, i) => {
    const name = row[m.name] ?? '',
      bib = row[m.bib] ?? '',
      raw = row[m.rating] ?? ''
    if (!name && !bib) {
      if (raw) skipped++
      return
    }
    const rider = {
      name,
      bib,
      rating: !raw || /^не участвовал[а]?$/i.test(raw) ? null : Number(raw),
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
