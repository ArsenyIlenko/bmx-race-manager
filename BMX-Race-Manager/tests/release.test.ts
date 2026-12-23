import { expect, it } from 'vitest'
import Excel from 'exceljs'
import { newDemo, newRace, demo } from '../src/core/demo'
import { grid } from '../src/core/engine'
import { Store } from '../electron/store'
import { documentData, documentExcel, documentHtml } from '../electron/documents'
import { readSheets, guess, preview } from '../src/io/import'
import { standings } from '../src/core/report'

it('Справочник переносит последний итог, не смешивает категории и исключает демо', () => {
  const db = new Store(':memory:')
  try {
    const base = { ...newRace(), name: 'Тест', venue: 'Трек', organizer: 'Клуб', category: 'А', size: 8 }
    const roster = newDemo()
      .riders.slice(0, 8)
      .map((x, i) => ({ ...x, id: 'synthetic-' + i }))
    db.create(newDemo())
    expect(standings(base)).toEqual([])
    const s = db.create({ ...base, riders: roster, started: true })
    const b = db.create({ ...base, id: 'second', category: 'Б', riders: roster })
    db.create({ ...base, id: 'third', category: 'В' })
    db.create({ ...base, id: 'fourth', category: 'Г' })
    expect(() => db.create({ ...base, id: 'fifth', category: ' г ' })).toThrow()
    let current = s
    for (const [i, x] of roster.entries())
      current = db.change(base.id, current.revision, {
        type: 'enter',
        heat: 'Ф1',
        rider: x.id,
        place: 8 - i,
      })
    const closed = db.change(base.id, current.revision, { type: 'confirm', heat: 'Ф1' })
    expect(() => db.restore(base.id, closed.revision, current.revision)).toThrow()
    expect(db.directory(b.race.id).every((x) => x.rating === null)).toBe(true)
    db.create({ ...base, id: 'next', eventId: 'other' })
    const directory = db.directory('next')
    expect(directory).toHaveLength(8)
    expect(directory[0].rating).toBe(8)
    expect(db.load(base.id)).toEqual(closed)
    expect(
      db
        .list()
        .filter((x) => x.eventId === base.eventId)
        .sort((a, b) => a.created - b.created)
        .map((x) => x.category),
    ).toEqual(['А', 'Б', 'В', 'Г'])
  } finally {
    db.close()
  }
})
it('Зелёный лист ссылается на посев, место H не попадает в рейтинг', async () => {
  const b = new Excel.Workbook()
  b.addWorksheet('Группа').addRows([
    ['место', 'ФИО', 'номер'],
    [13, 'Тест Имя', '007'],
    [14, null, null],
  ])
  const sh = b.addWorksheet('Сетка', { properties: { tabColor: { argb: 'FF92D050' } } })
  sh.addRows([
    ['Тест'],
    ['заезд', 'ФИ', '№', null, null, null, 'очки', 'место'],
    [
      1,
      { formula: "'Группа'!B2", result: 'Тест Имя' },
      { formula: "'Группа'!C2", result: '007' },
      1,
      1,
      1,
      3,
      1,
    ],
    [1, { formula: "'Группа'!B3", result: 0 }, { formula: "'Группа'!C3", result: 0 }],
  ])
  const green = (await readSheets(await b.xlsx.writeBuffer()))[1]
  expect(green.green).toBe(true)
  const rows = preview(green, guess(green.rows), [], 8)
  expect(rows.skipped).toBe(1)
  expect(rows.errors).toEqual([])
  expect(rows.riders[0]).toMatchObject({ name: 'Тест Имя', bib: '007', rating: 13 })
})
it('Документы, защита от разметки и совместимость архива', async () => {
  const r = newDemo()
  r.name = '<b>Тест</b>'
  expect(grid(demo())).toHaveLength(32)
  expect(grid(r)).toHaveLength(48)
  expect(documentData(r, 'list').rows).toHaveLength(64)
  const start = documentData(r, 'start')
  expect(start.rows).toHaveLength(64)
  expect(start.headers[7]).toBe('Место')
  expect(documentHtml(start)).toContain('&lt;b&gt;Тест')
  expect(documentData(r, 'heat', 'М1.1').rows).toHaveLength(8)
  expect(() => documentData(r, 'heat', 'Ч1')).toThrow()
  expect(() => documentData(r, 'final')).toThrow()
  const b = new Excel.Workbook()
  await b.xlsx.load(await documentExcel(start).xlsx.writeBuffer())
  expect(b.worksheets[0].getCell('C3').value).toBe('007')
})
it('В стартовом протоколе и карточке заезда учитываются свободные позиции', () => {
  const r = newDemo()
  r.size = 42
  r.riders = r.riders.slice(0, 42)
  const start = documentData(r, 'start')
  expect(start.rows).toHaveLength(64)
  expect(start.rows.filter((row) => !row[1])).toHaveLength(22)
  expect(documentData(r, 'heat', 'М1.1').rows[7]).toEqual([1, '', '', '', '', '', '', ''])
})
