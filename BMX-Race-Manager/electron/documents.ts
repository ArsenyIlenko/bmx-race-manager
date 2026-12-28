import ExcelJS from 'exceljs'
import { sign, signedRace, makeForm, formHtml, printSheets, type Form } from './forms'
import type { Signature, DocumentKind } from '../src/bridge'
import { formatTime } from '../src/core/chrono'
import { classicLanes } from '../src/core/rules'
import { formats, check, type Rider, type Race } from '../src/core/model'
import { grid } from '../src/core/engine'
import { round, provisional } from '../src/core/rules'
import { slots } from '../src/core/moto'
import { protocol } from '../src/core/report'

const titles = {
  list: 'Список участников',
  start: 'Стартовый протокол',
  chrono: 'Стартовый протокол хроно',
  heat: 'Протокол заезда',
  final: 'Итоговый протокол',
}
type Row = (string | number)[]
function motoMarks(heats: ReturnType<typeof grid>, index: number, id?: string): Row {
  if (!id) return ['', '', '', '', '']
  const group = heats.filter((h) => h.moto && h.index === index)
  const third = group[2]
  const rank = third?.ranking?.findIndex((x) => x.id === id) ?? -1
  const marks = group.map((h) => (h.confirmed ? (h.exits?.[id] ?? h.places[id] ?? '') : ''))
  return [
    ...marks,
    third?.confirmed ? (third.points?.[id] ?? '') : '',
    third?.confirmed && rank >= 0 ? rank + 1 : '',
  ]
}
type Doc = {
  form?: Form
  title: string
  meta: string
  headers: string[]
  rows: Row[]
  kind: DocumentKind
}
export function documentData(r: Race, kind: DocumentKind, id?: string): Doc {
  const doc = documentRows(r, kind, id)
  if (kind === 'start' || kind === 'chrono' || kind === 'final') doc.form = makeForm(r, kind, doc.rows)
  return doc
}
function documentRows(r: Race, kind: DocumentKind, id?: string): Doc {
  check(Object.hasOwn(titles, kind), 'Неизвестный документ.')
  const heats = grid(r)
  const meta = [
    r.date.split('-').reverse().join('.'),
    r.name,
    r.category,
    formats[r.format],
    r.organizer,
    r.venue,
    r.judge,
    r.version && r.format === 'BMX Race 64' && provisional(r.size) ? 'Предварительная схема' : '',
  ]
    .filter(Boolean)
    .join(' · ')
  const title = titles[kind]
  if (kind === 'list') {
    check(r.riders.length, 'Список пуст.')
    return {
      kind,
      title,
      meta,
      headers: ['Рейтинг', 'ФИО', 'Номер'],
      rows: r.riders.map((x) => [x.rating ?? '', x.name, x.bib]),
    }
  }
  const h = heats.find((h) => h.id === id)
  const timing = heats[0]?.times ? heats[0] : undefined
  const details = [
    'ФИО',
    'Номер',
    'Код UCI',
    'Дата рожд.',
    'Разряд',
    'Субъект, город',
    'Спортивная организация',
  ]
  const profile = (x: Rider | null): Row => [
    x?.name ?? '',
    x?.bib ?? '',
    x?.uci ?? '',
    x?.birth ?? '',
    x?.rank ?? '',
    x?.region ?? '',
    x?.club ?? '',
  ]
  if (
    kind === 'chrono' ||
    (kind === 'start' && r.format === 'chrono') ||
    (kind === 'heat' && h?.times)
  ) {
    check(timing, 'Сначала начните хроно.')
    const result = kind === 'heat'
    return {
      kind,
      title: result ? 'Результаты хроно' + (timing.confirmed ? '' : ' · Черновик') : titles.chrono,
      meta,
      headers: ['Старт', ...details, 'Время', 'Место'],
      rows: timing.riders.map((x, i) => [
        i + 1,
        ...profile(x),
        result ? (timing.exits?.[x.id] ?? formatTime(timing.times?.[x.id])) : '',
        result ? (timing.places[x.id] ?? '') : '',
      ]),
    }
  }
  if (kind === 'start' && r.format === 'classic') {
    const first = heats.filter((m) => m.moto === 1)
    check(first.length, 'Подтвердите квалификацию или сформируйте сетку.')
    return {
      kind,
      title,
      meta,
      headers: [
        'Заезд',
        ...details,
        ...(timing ? ['Хроно'] : []),
        'Дор. 1/2/3',
        'М1',
        'М2',
        'М3',
        ...(r.updated ? ['Место'] : ['¼', '½', 'Финал']),
      ],
      rows: first.flatMap((m) =>
        slots(m).map((x, i) => [
          m.index + 1,
          ...profile(x),
          ...(timing ? [x ? formatTime(timing.times?.[x.id]) : ''] : []),
          classicLanes[i].join(' / '),
          ...(r.updated
            ? motoMarks(heats, m.index, x?.id).filter((_, j) => j !== 3)
            : ['', '', '', '', '', '']),
        ]),
      ),
    }
  }
  if (kind === 'final' && r.format !== 'BMX Race 64') {
    const classic = r.format === 'classic'
    return {
      kind,
      title,
      meta,
      headers: [
        'Место',
        ...details,
        ...(timing ? ['Время'] : []),
        ...(classic ? ['Очки мото', 'Место в группе'] : []),
        'Статус',
      ],
      rows: protocol(r).rows.map(({ place, rider, history }) => {
        const moto = heats.find((m) => m.moto === 3 && m.ranking?.includes(rider))
        const last = history.at(-1)?.place
        return [
          place,
          ...profile(rider),
          ...(timing ? [formatTime(timing.times?.[rider.id])] : []),
          ...(classic
            ? [moto?.points?.[rider.id] ?? '', moto ? moto.ranking!.indexOf(rider) + 1 : '']
            : []),
          typeof last === 'string' ? last : '',
        ]
      }),
    }
  }
  if (kind === 'final')
    return {
      kind,
      title,
      meta,
      headers: ['Место', 'ФИО', 'Номер', 'Путь по заездам'],
      rows: protocol(r).rows.map((x) => [
        x.place,
        x.rider.name,
        x.rider.bib,
        x.history.map((y) => y.heat + ' · ' + y.place).join(' / '),
      ]),
    }
  check(heats.length, 'Сначала сформируйте сетку.')
  if (kind === 'start') {
    const first = heats.filter((x) => round(x) === round(heats[0]))
    return {
      kind,
      title:
        title + ' · ' + (first[0].moto ? (r.size <= 8 ? 'Три мото' : '1/8 финала') : round(first[0])),
      meta,
      headers: first[0].moto
        ? ['Заезд', 'ФИО', '№', 'Мото 1', 'Мото 2', 'Мото 3', 'Очки', 'Место']
        : ['Заезд', 'ФИО', '№', 'Выбор', 'Место'],
      rows: first.flatMap((h) =>
        (r.version ? slots(h) : h.riders).map((x, i) =>
          !x
            ? h.moto
              ? [h.index + 1, '', '', '', '', '', '', '']
              : [h.index + 1, '', '', i + 1, '']
            : h.moto
              ? [
                  h.index + 1,
                  x.name,
                  x.bib,
                  ...(r.updated ? motoMarks(heats, h.index, x.id) : ['', '', '', '', '']),
                ]
              : [
                  h.index + 1,
                  x.name,
                  x.bib,
                  i + 1,
                  r.updated && h.confirmed ? (h.exits?.[x.id] ?? h.places[x.id]) : '',
                ],
        ),
      ),
    }
  }
  check(h?.ready && !h.skipped, 'Состав ещё не определён.')
  if (h.moto) {
    const series = heats.filter((m) => m.moto && m.index === h.index && m.moto <= h.moto!)
    const original = slots(series[0])
    return {
      kind,
      title: title + ' ' + h.id + (h.confirmed ? '' : ' · Черновик'),
      meta,
      headers: ['Заезд', 'ФИО', '№', 'Мото 1', 'Мото 2', 'Мото 3', 'Очки', 'Место'],
      rows: original.map((x) => {
        if (!x) return [h.index + 1, '', '', '', '', '', '', '']
        const marks = series.map((m) => m.exits?.[x.id] ?? m.places[x.id] ?? '')
        const sum = r.updated
          ? (h.points?.[x.id] ?? 0)
          : marks.reduce<number>((s, m) => s + (typeof m === 'number' ? m : 0), 0)
        const pos = h.ranking?.indexOf(x) ?? -1
        return [
          h.index + 1,
          x.name,
          x.bib,
          marks[0],
          marks[1] ?? '',
          marks[2] ?? '',
          sum || '',
          h.confirmed && pos >= 0 ? pos + 1 : '',
        ]
      }),
    }
  }
  return {
    kind,
    title: title + ' ' + h.id + (h.confirmed ? '' : ' · Черновик'),
    meta,
    headers: ['Выбор', 'ФИО', '№', 'Рейтинг', 'Очки', 'Место'],
    rows: (r.version ? slots(h) : h.riders).map((x, i) =>
      !x
        ? [i + 1, '', '', '', '', '']
        : [
            i + 1,
            x.name,
            x.bib,
            x.rating ?? '',
            h.points?.[x.id] ?? '',
            h.exits?.[x.id] ?? h.places[x.id] ?? '',
          ],
    ),
  }
}
export function documentExcel(d: Doc) {
  const book = new ExcelJS.Workbook()
  if (d.form) printSheets(book, d.form)
  const sh = book.addWorksheet(d.form ? 'Данные' : titles[d.kind], {
    views: [{ state: 'frozen', ySplit: 2 }],
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      printTitlesRow: '1:2',
    },
  })
  sh.addRow([d.title + '   ' + d.meta])
  sh.mergeCells(1, 1, 1, d.headers.length)
  sh.addRow(d.headers)
  sh.addRows(d.rows)
  d.headers.forEach((v, i) => {
    sh.getColumn(i + 1).width =
      i === 1
        ? 38
        : v === 'Путь по заездам'
          ? 75
          : v === 'Спортивная организация'
            ? 35
            : v.length <= 2
              ? 6
              : Math.max(14, v.length + 3)
  })
  sh.getColumn(3).numFmt = '@'
  sh.eachRow((row, i) => {
    row.height = i === 1 ? 36 : 23
    row.eachCell((c) => {
      c.font = {
        name: 'Calibri',
        size: i === 1 ? 14 : 11,
        bold: i <= 2 || Number(c.col) === 3,
        color: { argb: i === 2 ? 'FFFFFFFF' : 'FF142033' },
      }
      c.alignment = {
        vertical: 'middle',
        horizontal: Number(c.col) === 2 ? 'left' : 'center',
        shrinkToFit: true,
      }
      c.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: {
          argb: i === 2 ? 'FF142033' : i === 1 ? 'FFC4F76E' : i % 2 ? 'FFEDF2F6' : 'FFFFFFFF',
        },
      }
      c.border = { bottom: { style: 'thin', color: { argb: 'FFC9D2D9' } } }
    })
  })
  return book
}
const escapeText = (s: string | number) =>
  String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
export function documentHtml(d: Doc) {
  if (d.form) return formHtml(d.form)
  const groups = d.rows.map((row) => [row])
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline'">
 <style>@page{size:A4 ${d.headers.length > 8 ? 'landscape' : 'portrait'};margin:10mm}body{font:${d.headers.length > 8 ? '8' : '10'}pt Arial;color:#142033;margin:0}table{width:100%;border-collapse:collapse}th,td{border:1px solid #8794a2;padding:5px;text-align:center;overflow-wrap:anywhere}tbody,tr{break-inside:avoid}td:nth-child(2){text-align:left;width:${d.headers.length > 8 ? '19' : '30'}%}td:nth-child(8){${d.headers.length > 8 ? 'width:16%' : ''}}td:nth-child(3){font-weight:bold;font-size:11pt}th{background:#e5eaf1}thead tr:first-child th{border:0;background:white;text-align:left;padding:0 0 12px;font-weight:400}h1{font-size:17pt;margin:0 0 6px}tbody:nth-child(odd){background:#f2f5f8}</style></head>
 <body><table><thead><tr><th colspan="${d.headers.length}"><h1>${escapeText(d.title)}</h1>${escapeText(d.meta)}</th></tr><tr>${d.headers.map((s) => '<th>' + escapeText(s) + '</th>').join('')}</tr></thead>
 ${groups.map((g) => '<tbody>' + g.map((row) => '<tr>' + row.map((v) => '<td>' + escapeText(v) + '</td>').join('') + '</tr>').join('') + '</tbody>').join('')}</table>${d.headers.length > 8 ? '<p style="display:flex;justify-content:space-between;break-inside:avoid;padding-top:12px"><span>Главный судья ______________</span><span>Главный секретарь ______________</span><span>Судья на финише ______________</span></p>' : ''}</body></html>`
}

export function eventBook(races: Race[], panel?: Signature[], startsOnly = false) {
  const book = new ExcelJS.Workbook()
  for (const [i, race] of races.entries()) {
    const r = signedRace(race, panel)
    const kinds: DocumentKind[] = r.qualification ? ['chrono'] : []
    if (!r.qualification || r.results['Х']?.confirmed) kinds.push('start')
    if (!startsOnly) kinds.push('final')
    for (const kind of kinds) {
      try {
        const d = documentData(r, kind)
        if (kind === 'final') sign(d.form!, panel)
        printSheets(
          book,
          d.form!,
          String(i + 1) + ' ' + (kind === 'chrono' ? 'Хроно' : kind === 'start' ? 'Старт' : 'Итог'),
        )
      } catch (e) {
        throw new Error(r.category + ' — ' + (e as Error).message)
      }
    }
    if (startsOnly) continue
    const data = book.addWorksheet(i + 1 + ' Данные')
    const d = documentData(r, 'final')
    data.addRow([r.category])
    data.addRow(d.headers)
    data.addRows(d.rows)
    data.columns.forEach((col, j) => (col.width = j === 1 ? 40 : 23))
  }
  return book
}
