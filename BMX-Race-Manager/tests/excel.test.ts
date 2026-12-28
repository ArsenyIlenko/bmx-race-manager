import Excel from 'exceljs'
import { expect, it } from 'vitest'
import { guess, preview, readSheets } from '../src/io/import'
import { workbook } from '../electron/export'
import { demo } from '../src/core/demo'
import { confirmHeat, enter } from '../src/core/engine'

it('Сопоставление по второму ряду, нули, формула и проверка повреждённой ссылки', async () => {
  const b = new Excel.Workbook()
  b.addWorksheet('Пустой')
  const s = b.addWorksheet('Категория')
  s.addRows([
    ['Список'],
    ['место', '', 'ФИ', 'номер'],
    [2, '', 'Участник 1', 7],
    [null, '', { formula: '"Тест"', result: 'Тест' }, '15А'],
  ])
  s.getCell('D3').numFmt = '000'
  const sheets = await readSheets(await b.xlsx.writeBuffer())
  const sh = sheets[1]
  const m = guess(sh.rows)
  expect(m).toEqual({ name: 2, bib: 3, rating: 0, header: 2 })
  sh.rows.push(['3', '', '', ''])
  const data = preview(sh, m, [], 64)
  expect(data.skipped).toBe(1)
  expect(data.errors).toEqual([])
  expect(data.riders.map((x) => [x.name, x.bib, x.rating])).toEqual([
    ['Участник 1', '007', 2],
    ['Тест', '15А', null],
  ])
  expect(preview(sh, m, data.riders, 64).errors).toHaveLength(2)
  s.getCell('C4').value = { formula: 'A1', result: { error: '#REF!' } }
  const bad = (await readSheets(await b.xlsx.writeBuffer()))[1]
  expect(preview(bad, m, [], 64).errors[0]).toContain('формулы')
})
it('Полный финал, повторное чтение Excel и защита от преждевременного итога', async () => {
  let r = demo()
  r.riders = r.riders.slice(0, 8)
  r.size = 8
  for (const x of r.riders) r = enter(r, 'Ф1', x.id, 9 - x.rating!)
  expect(() => workbook(r)).toThrow()
  r = confirmHeat(r, 'Ф1')
  const bytes = await workbook(r).xlsx.writeBuffer()
  const b = new Excel.Workbook()
  await b.xlsx.load(bytes)
  expect(b.worksheets[0].getCell('A8').value).toBe('ИТОГОВЫЙ ПРОТОКОЛ')
  const sh = b.worksheets.at(-1)!
  expect(sh.getCell('B12').value).toBe('007')
  expect(sh.getCell('A12').value).toBe(8)
  expect(sh.getCell('G5').value).toBe('Ф1 · 1')
})
