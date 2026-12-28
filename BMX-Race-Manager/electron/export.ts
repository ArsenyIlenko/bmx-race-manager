import ExcelJS from 'exceljs'
import { documentData, documentExcel } from './documents'
import type { Signature } from '../src/bridge'
import { sign, printSheets } from './forms'
import { protocol } from '../src/core/report'
import type { Race } from '../src/core/model'
import { stages } from '../src/core/rules'
export function workbook(r: Race, panel?: Signature[]) {
  const doc = documentData(r, 'final')
  sign(doc.form!, panel)
  if (r.format !== 'BMX Race 64') return documentExcel(doc)
  const report = protocol(r)
  const book = new ExcelJS.Workbook()
  printSheets(book, doc.form!)
  const sh = book.addWorksheet(report.experimental ? 'Экспериментальный итог' : 'Итоговые места', {
    views: [{ state: 'frozen', ySplit: 4 }],
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToHeight: 0,
      fitToWidth: 1,
    },
  })
  sh.addRow([(report.experimental ? 'Эксперимент • ' : '') + report.name + ' • ' + report.category])
  sh.addRow([[report.date, report.venue, report.organizer].join('   /   ')])
  sh.addRow(['В столбцах этапов указаны код заезда и место на финише.'])
  for (let i = 1; i <= 3; i++) sh.mergeCells(i, 1, i, 7)
  sh.addRow(['Место', 'Номер', 'ФИО', ...stages])
  for (const { place, rider, history } of report.rows) {
    sh.addRow([
      place,
      rider.bib,
      rider.name,
      ...stages.map((_, i) => {
        return history
          .filter((x) => x.stage === i)
          .map((x) => x.heat + ' · ' + x.place)
          .join(' / ')
      }),
    ])
  }
  sh.getColumn(2).numFmt = '@'
  ;[12, 20, 38, 42, 23, 21, 17].forEach((width, i) => (sh.getColumn(i + 1).width = width))
  sh.autoFilter = 'A4:G' + sh.rowCount
  sh.eachRow((row, i) => {
    row.height = i === 1 ? 32 : 23
    row.eachCell((c) => {
      c.font = {
        name: 'Calibri',
        size: i === 1 ? 15 : 11,
        bold: i === 1 || i === 4 || Number(c.col) === 1,
        color: { argb: i === 4 ? 'FFFFFFFF' : 'FF142438' },
      }
      c.alignment = { vertical: 'middle', indent: 1, shrinkToFit: true }
      c.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: {
          argb: i === 4 ? 'FF162438' : i === 1 ? 'FFC2F552' : i % 2 ? 'FFF0F4F7' : 'FFFFFFFF',
        },
      }
    })
  })
  return book
}
