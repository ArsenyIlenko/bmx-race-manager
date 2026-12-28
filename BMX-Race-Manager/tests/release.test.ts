import { change } from '../src/core/commands'
import { parseTime, formatTime } from '../src/core/chrono'
import { workbook } from '../electron/export'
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
    const base = {
      ...newRace(),
      name: 'Тест',
      venue: 'Трек',
      organizer: 'Клуб',
      category: 'А',
      size: 8,
    }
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

it('Время до тысячной, отдельный этап, контроль ошибок и равные результаты', async () => {
  expect(['42,51', '0:42.510', '42.510', '1:02,002'].map(parseTime)).toEqual([
    42510, 42510, 42510, 62002,
  ])
  for (const t of ['0', '-1', '1:60', '1.2001', '1:2', 'нет', '1e2']) expect(parseTime(t)).toBeNull()
  expect(formatTime(62002)).toBe('1:02,002')
  const base = newDemo()
  let r: typeof base = { ...base, format: 'chrono', size: 3, riders: base.riders.slice(0, 3) }
  const [a, b, c] = r.riders.map((x) => x.id)
  expect(() => change(r, { type: 'time', rider: a, ms: 0 })).toThrow()
  expect(() => change(r, { type: 'time', rider: 'unknown', ms: 1 })).toThrow()
  r = change(r, { type: 'time', rider: a, ms: 50000 })[0]
  expect(() => change(r, { type: 'finishChrono', order: [a] })).toThrow()
  r = change(r, { type: 'time', rider: b, ms: 40002 })[0]
  r = change(r, { type: 'time', rider: c, ms: 40002 })[0]
  expect(() => change(r, { type: 'finishChrono', order: [a, b, c] })).toThrow()
  expect(() => change(r, { type: 'confirm', heat: 'Х' })).toThrow()
  expect(() => documentData(r, 'final')).toThrow()
  r = change(r, { type: 'finishChrono', order: [c, b, a] })[0]
  expect(standings(r).map((x) => x.rider.id)).toEqual([c, b, a])
  expect(documentData(r, 'start').rows).toHaveLength(3)
  expect(documentData(r, 'heat', 'Х').rows[2]).toContain('0:40,002')
  expect(documentHtml(documentData(r, 'final'))).toContain('0:40,002')
  expect(workbook(r).worksheets[0].getCell('I3').value).toBe('0:40,002')
})
it('Стартовые протоколы квалификации и Классика с дорожками и данными гонщиков', () => {
  const base = newDemo()
  let r: typeof base = {
    ...base,
    format: 'classic',
    qualification: true,
    size: 2,
    riders: base.riders.slice(0, 2),
  }
  const [a, b] = r.riders.map((x) => x.id)
  expect(documentData(r, 'chrono').rows).toHaveLength(2)
  expect(() => documentData(r, 'start')).toThrow()
  r = change(r, { type: 'time', rider: a, ms: 41500 })[0]
  r = change(r, { type: 'time', rider: b, ms: 40500 })[0]
  r = change(r, { type: 'finishChrono', order: [b, a] })[0]
  const data = documentData(r, 'start')
  expect(data.rows[0]).toContain('0:40,500')
  expect(data.rows[0]).toContain('8 / 2 / 3')
  expect(data.rows.every((row) => row.length === data.headers.length)).toBe(true)
})
it('Удаление из архива защищено от устаревшей версии и сохраняет соседнюю категорию', () => {
  const db = new Store(':memory:')
  try {
    const a = db.create(newDemo())
    const b = db.create({ ...newDemo(), eventId: a.race.eventId, category: 'Другая' })
    const saved = db.change(a.race.id, a.revision, {
      type: 'enter',
      heat: 'М1.1',
      rider: a.race.riders[0].id,
      place: 1,
    })
    expect(() => db.remove(a.race.id, a.revision)).toThrow()
    expect(db.log(a.race.id)).toHaveLength(2)
    db.remove(a.race.id, saved.revision)
    expect(db.log(a.race.id)).toHaveLength(0)
    expect(() => db.load(a.race.id)).toThrow()
    expect(db.list().map((s) => s.id)).toEqual([b.race.id])
    expect(db.load(b.race.id)).toEqual(b)
  } finally {
    db.close()
  }
})
it('Отдельные блоки списка в книге, пробел в номере, данные для печати', async () => {
  const b = new Excel.Workbook()
  const header = [
    'МЕСТО',
    'НОМЕР',
    'КОД UCI',
    'ФАМИЛИЯ ИМЯ ОТЧЕСТВО',
    'ДАТА РОЖД.',
    'РАЗРЯД',
    'СУБЪЕКТ, ГОРОД',
    'СПОРТИВНАЯ ОРГАНИЗАЦИЯ',
  ]
  b.addWorksheet('Старт').addRows([
    ['Категория А'],
    header,
    [1, '012 а', 0, 'Тест Один', new Date('2010-12-01'), 'б/р', 'Город', 'Клуб'],
    ['Категория Б'],
    header,
    [1, '023', 0, 'Тест Два'],
  ])
  const sheets = await readSheets(await b.xlsx.writeBuffer())
  expect(sheets).toHaveLength(2)
  const data = preview(sheets[0], guess(sheets[0].rows), [], 1)
  expect(data.errors).toEqual([])
  expect(data.riders[0]).toMatchObject({ bib: '012а', birth: '01.12.2010', club: 'Клуб' })
})
