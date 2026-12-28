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
      updated: false,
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
  expect(documentHtml(start)).toContain('&lt;B&gt;ТЕСТ')
  expect(documentData(r, 'heat', 'М1.1').rows).toHaveLength(8)
  expect(() => documentData(r, 'heat', 'Ч1')).toThrow()
  expect(() => documentData(r, 'final')).toThrow()
  const b = new Excel.Workbook()
  await b.xlsx.load(await documentExcel(start).xlsx.writeBuffer())
  expect(b.worksheets[0].pageSetup.orientation).toBe('portrait')
  expect(b.worksheets[0].getCell('A5').value).toBe('<B>ТЕСТ</B>')
  expect(b.getWorksheet('Данные')!.getCell('C3').value).toBe('007')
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
  expect(workbook(r).getWorksheet('Данные')!.getCell('I3').value).toBe('0:40,002')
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

it('Печать восьми групп без разрыва заездов, с раскладкой и текстовыми номерами', async () => {
  const race = newDemo()
  race.format = 'classic'
  race.qualification = false
  race.heading = { logos: false }
  Object.assign(race.riders[0], { uci: '00012', rank: 'б/р', birth: '01.01.2015', club: 'Клуб <А>' })
  const d = documentData(race, 'start')
  const book = new Excel.Workbook()
  await book.xlsx.load(await documentExcel(d).xlsx.writeBuffer())
  const pages = book.worksheets.slice(0, -1)
  expect(pages).toHaveLength(2)
  const bibs = []
  for (const sheet of pages) {
    expect(sheet.getImages()).toHaveLength(0)
    expect(sheet.pageSetup.paperSize).toBe(9)
    expect(sheet.pageSetup.fitToWidth).toBe(1)
    expect(sheet.pageSetup.scale).toBe(38)
    for (let block = 0; block < 4; block++) {
      const row = 17 + block * 11
      expect(sheet.getCell(row, 1).text).toContain('№ заезда')
      expect(sheet.getCell(row + 1, 8).text).toBe('СТАРТОВАЯ ПОЗИЦИЯ')
      expect(sheet.getCell(row + 2, 11).value).toBe(1)
      for (let j = 0; j < 8; j++) bibs.push(sheet.getCell(row + 3 + j, 2).text)
    }
  }
  expect(bibs.sort()).toEqual(race.riders.map((r) => r.bib).sort())
  expect(pages[0].getCell('C20').value).toBe('00012')
  expect(pages[0].getCell('G20').value).toBe('Клуб <А>')
  expect([8, 9, 10].map((i) => pages[0].getCell(20, i).value)).toEqual([8, 2, 3])
  expect(documentHtml(d)).toContain('Клуб &lt;А&gt;')
})
it('Шапка сохраняется в категории отдельно от заездов и необязательна для старых гонок', () => {
  const db = new Store(':memory:')
  try {
    const s = db.create(newDemo())
    const heading = {
      logos: false,
      chief: 'Судья <1>',
      track: 'Трек & школа',
      agency: 'Ведомство',
      finish: 'Финиш',
    }
    const saved = db.change(s.race.id, s.revision, { type: 'heading', heading })
    expect(db.load(s.race.id).race.heading).toEqual(heading)
    expect(saved.race.results).toEqual(s.race.results)
    const html = documentHtml(documentData(saved.race, 'start'))
    expect(html).toContain('Судья &lt;1&gt;')
    expect(html).toContain('Трек &amp; школа')
    expect(html).not.toContain('<img')
    expect(() =>
      db.change(s.race.id, saved.revision, { type: 'heading', heading: { chief: 'а'.repeat(151) } }),
    ).toThrow()
    expect(documentData(demo(), 'start').form?.pages.length).toBeGreaterThan(0)
  } finally {
    db.close()
  }
})
it('Итоги хроно на нескольких листах сохраняют время, статус, место и подписи', () => {
  let r = newDemo()
  r.format = 'chrono'
  r.heading = { logos: false, chief: 'Судья А', finish: 'Судья Б', secretary: 'Секретарь В' }
  for (const [i, x] of r.riders.entries())
    r = change(
      r,
      i === 63
        ? { type: 'time', rider: x.id, ms: null, status: 'DNS' }
        : { type: 'time', rider: x.id, ms: 41001 + i },
    )[0]
  r = change(r, { type: 'finishChrono', order: r.riders.slice(0, 63).map((x) => x.id) })[0]
  const data = documentData(r, 'final')
  const pages = data.form!.pages
  expect(pages.length).toBeGreaterThan(1)
  for (const page of pages)
    expect(page.some((l) => l.cells[0].value === 'ИТОГОВЫЙ ПРОТОКОЛ')).toBe(true)
  expect(pages[0].some((l) => l.cells.at(-1)?.value === '0:41,001')).toBe(true)
  expect(pages.at(-1)!.some((l) => l.cells[0].value === '64\nDNS')).toBe(true)
  expect(
    pages
      .at(-1)!
      .at(-2)!
      .cells.map((c) => c.value),
  ).toEqual(['Судья А', 'Секретарь В', 'Судья Б'])
  expect(data.rows).toHaveLength(64)
})
