import { check, type Race, type Rider } from './model'
import { confirmHeat, enter, grid, reopen } from './engine'
export type Action =
  | { type: 'list'; riders: Rider[] }
  | { type: 'size'; size: number }
  | { type: 'start' }
  | { type: 'enter'; heat: string; rider: string; place: number | null }
  | { type: 'confirm'; heat: string }
  | { type: 'reopen'; heat: string; approved: boolean }
export function change(r: Race, a: Action): [Race, string] {
  switch (a.type) {
    case 'list':
      check(!r.started, 'Список закрыт.')
      return [{ ...r, riders: a.riders }, 'Список участников · ' + a.riders.length]
    case 'size':
      check(!r.started, 'Список закрыт.')
      return [{ ...r, size: a.size }, 'Число участников · ' + a.size]
    case 'start':
      check(!r.started, 'Гонка уже началась.')
      return [{ ...r, started: true }, 'Сформирована сетка']
    case 'enter': {
      const bib = r.riders.find((x) => x.id === a.rider)?.bib
      return [
        enter(r, a.heat, a.rider, a.place),
        a.heat + ' · № ' + bib + ' · ' + (a.place === null ? 'место снято' : 'место ' + a.place),
      ]
    }
    case 'confirm':
      return [confirmHeat(r, a.heat), a.heat + ' · подтверждение']
    case 'reopen':
      return [reopen(r, a.heat, a.approved), a.heat + ' · исправление']
    default:
      throw new Error('Неизвестная команда.')
  }
}
export function summary(r: Race) {
  const heats = grid(r)
  return {
    id: r.id,
    name: r.name,
    date: r.date,
    category: r.category,
    started: r.started,
    size: r.size,
    count: r.riders.length,
    total: heats.length,
    done: heats.filter((h) => h.confirmed).length,
  }
}
