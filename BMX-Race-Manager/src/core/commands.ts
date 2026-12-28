import { formatTime, hasChrono } from './chrono'
import { lineups, finished } from './moto'
import type { Exit } from './model'
import { check, type Race, type Rider } from './model'
import { confirmHeat, enter, grid, reopen } from './engine'
export type Action =
  | { type: 'list'; riders: Rider[] }
  | { type: 'size'; size: number }
  | { type: 'start' }
  | { type: 'heading'; heading: NonNullable<Race['heading']> }
  | { type: 'time'; rider: string; ms: number | null; status?: Exit }
  | { type: 'finishChrono'; order: string[]; reason?: string }
  | {
      type: 'enter'
      heat: string
      rider: string
      place: number | null
      reason?: string
    }
  | { type: 'confirm'; heat: string }
  | {
      type: 'exit'
      heat: string
      rider: string
      value: Exit | null
      reason: string
    }
  | { type: 'swap'; a: string; b: string; reason: string }
  | { type: 'late'; group: number; rider: Rider }
  | { type: 'tail'; order: string[]; reason?: string }
  | { type: 'reopen'; heat: string; approved: boolean }
export function change(r: Race, a: Action): [Race, string] {
  switch (a.type) {
    case 'heading':
      return [{ ...r, heading: a.heading }, 'Оформление протоколов']
    case 'time': {
      const h = grid(r)[0]
      const x = h?.riders.find((x) => x.id === a.rider)
      check(h?.times && !h.confirmed && x, 'Ввод времени закрыт.')
      const times = { ...h.times },
        exits = { ...h.exits }
      if (a.ms === null) delete times[x.id]
      else times[x.id] = a.ms
      if (a.status) exits[x.id] = a.status
      else delete exits[x.id]
      const next = {
        ...r,
        results: { ...r.results, [h.id]: { places: {}, confirmed: false, times, exits } },
      }
      grid(next)
      return [next, 'Хроно · № ' + x.bib + ' · ' + (a.status ?? (a.ms ? formatTime(a.ms) : 'сброс'))]
    }
    case 'finishChrono': {
      const h = grid(r)[0]
      check(h?.times && !h.confirmed && Array.isArray(a.order), 'Проверьте результаты хроно.')
      const next = {
        ...r,
        results: {
          ...r.results,
          [h.id]: {
            ...r.results[h.id],
            confirmed: true,
            tieOrder: a.order,
          },
        },
      }
      grid(next)
      return [
        next,
        'Хроно · подтверждение · ' +
          a.order.map((id) => r.riders.find((x) => x.id === id)!.bib).join(', ') +
          (a.reason?.trim() ? ' · ' + a.reason.trim() : ''),
      ]
    }
    case 'late':
    case 'swap': {
      check(
        r.version === 2 && !hasChrono(r) && r.started && !Object.keys(r.results).length,
        'Посев меняется только до ввода результатов.',
      )
      const groups = lineups(r).map((g) => g.map((x) => x.id))
      if (a.type === 'late') {
        check(groups[a.group]?.length < 8, 'В заезде нет свободных мест.')
        groups[a.group].push(a.rider.id)
        return [
          { ...r, size: r.size + 1, riders: [...r.riders, a.rider], groups },
          'Дозаявка № ' + a.rider.bib + ' в группу ' + (a.group + 1),
        ]
      }
      check(
        a.a !== a.b && groups.flat().includes(a.a) && groups.flat().includes(a.b) && a.reason.trim(),
        'Укажите двух гонщиков и причину.',
      )
      return [
        {
          ...r,
          groups: groups.map((g) => g.map((id) => (id === a.a ? a.b : id === a.b ? a.a : id))),
        },
        'Обмен местами № ' +
          [a.a, a.b].map((id) => r.riders.find((x) => x.id === id)!.bib).join(' и № ') +
          ' · ' +
          a.reason,
      ]
    }
    case 'exit': {
      const h = grid(r).find((h) => h.id === a.heat)
      const x = h?.riders.find((x) => x.id === a.rider)
      check(
        r.version === 2 && h?.allowed && !h.times && !h.confirmed && x && a.reason.trim(),
        'Проверьте участника и основание решения.',
      )
      check(!h.places[x.id], 'Сначала очистите место у этого спортсмена.')
      const exits = { ...h.exits }
      if (a.value) exits[x.id] = a.value
      else delete exits[x.id]
      return [
        {
          ...r,
          results: {
            ...r.results,
            [h.id]: { confirmed: false, places: h.places, exits },
          },
        },
        h.id + ' · № ' + x.bib + ' · ' + (a.value ?? 'снят статус') + ' · ' + a.reason,
      ]
    }
    case 'tail': {
      check(r.version === 2 && !r.exitOrder && Array.isArray(a.order), 'Проверьте решение судьи.')
      const next = { ...r, exitOrder: a.order }
      grid(next)
      const bibs = a.order.map((id) => r.riders.find((x) => x.id === id)!.bib)
      return [next, ['Порядок выбывших', bibs.join(', '), a.reason?.trim()].filter(Boolean).join(' · ')]
    }
    case 'list':
      check(!r.started, 'Список закрыт.')
      return [{ ...r, riders: a.riders }, 'Список участников · ' + a.riders.length]
    case 'size':
      check(!r.started, 'Список закрыт.')
      return [{ ...r, size: a.size }, 'Число участников · ' + a.size]
    case 'start':
      check(!r.started, 'Гонка уже началась.')
      return [{ ...r, started: true }, hasChrono(r) ? 'Открыт ввод времени' : 'Сформирована сетка']
    case 'enter': {
      const old = r.results[a.heat]?.places[a.rider]
      const correcting = r.version === 2 && old !== undefined && old !== a.place
      if (correcting) check(a.reason?.trim(), 'Укажите причину исправления места.')
      const bib = r.riders.find((x) => x.id === a.rider)?.bib
      return [
        enter(r, a.heat, a.rider, a.place),
        a.heat +
          ' · № ' +
          bib +
          ' · ' +
          (a.place === null ? 'место снято' : 'место ' + a.place) +
          (correcting ? ' · было ' + old + ' · ' + a.reason!.trim() : ''),
      ]
    }
    case 'confirm': {
      check(!('tieOrder' in a), 'При равных очках порядок определяет последнее мото.')
      const result = confirmHeat(r, a.heat)
      const tied = grid(result).find((h) => h.id === a.heat)?.tied
      return [result, a.heat + ' · подтверждение' + (tied ? ' · равные очки, порядок по мото 3' : '')]
    }
    case 'reopen':
      return [reopen(r, a.heat, a.approved), a.heat + ' · исправление']
    default:
      throw new Error('Неизвестная команда.')
  }
}
export function summary(r: Race) {
  const heats = grid(r).filter((h) => !(r.qualification && h.times && h.confirmed))
  return {
    id: r.id,
    format: r.format,
    eventId: r.eventId,
    name: r.name,
    date: r.date,
    category: r.category,
    started: r.started,
    size: r.size,
    count: r.riders.length,
    total: heats.length,
    done: heats.filter(finished).length,
  }
}
