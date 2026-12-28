import { check, unique, type Heat, type Race } from './model'

export const hasChrono = (r: Race) => r.format === 'chrono' || r.qualification === true

export function parseTime(text: string) {
  const match = /^(?:(\d{1,2}):([0-5]\d)|(\d{1,4}))(?:[.,](\d{1,3}))?$/.exec(text.trim())
  if (!match) return null
  const seconds = match[3] ? +match[3] : +match[1] * 60 + +match[2]
  const ms = seconds * 1000 + Number((match[4] ?? '').padEnd(3, '0'))
  return ms > 0 && ms < 6000000 ? ms : null
}

export function formatTime(ms?: number) {
  if (!ms) return ''
  return (
    Math.floor(ms / 60000) +
    ':' +
    String(Math.floor(ms / 1000) % 60).padStart(2, '0') +
    ',' +
    String(ms % 1000).padStart(3, '0')
  )
}

export function chronoHeat(r: Race): Heat {
  const id = 'Х'
  const result = r.results[id]
  const { times = {}, exits = {}, confirmed = false, tieOrder } = result ?? {}
  check(
    !r.groups &&
      (!(id in r.results) ||
        (result &&
          typeof result.confirmed === 'boolean' &&
          result.places &&
          !Object.keys(result.places).length &&
          (!tieOrder || Array.isArray(tieOrder)))) &&
      times &&
      exits &&
      typeof times === 'object' &&
      typeof exits === 'object' &&
      !Array.isArray(times) &&
      !Array.isArray(exits),
    'Некорректный протокол времени.',
  )
  const ids = [...Object.keys(times), ...Object.keys(exits)]
  check(
    unique(ids) &&
      ids.every((k) => r.riders.some((x) => x.id === k)) &&
      Object.values(times).every((ms) => Number.isInteger(ms) && ms > 0 && ms < 6000000) &&
      Object.values(exits).every((v) => ['DNS', 'DNF', 'DSQ'].includes(v)),
    'Проверьте время и статусы участников.',
  )
  const ranking = r.riders
    .filter((x) => times[x.id])
    .sort(
      (a, b) =>
        times[a.id] - times[b.id] || (tieOrder ? tieOrder.indexOf(a.id) - tieOrder.indexOf(b.id) : 0),
    )
  check(
    confirmed
      ? ids.length === r.size &&
          Array.isArray(tieOrder) &&
          tieOrder.length === ranking.length &&
          ranking.every((x, i) => tieOrder[i] === x.id)
      : !tieOrder && Object.keys(r.results).every((k) => k === id),
    'Укажите время или статус каждого участника. Порядок можно изменить только при равном времени.',
  )
  return {
    id,
    stage: -1,
    index: 0,
    range: [1, r.size],
    riders: r.riders,
    times,
    exits,
    confirmed,
    ready: true,
    allowed: true,
    sources: [],
    ranking,
    places: Object.fromEntries(ranking.map((x, i) => [x.id, i + 1])),
  }
}
