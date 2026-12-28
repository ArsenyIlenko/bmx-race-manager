import { motoGrid, dropped } from './moto'
import {
  formats,
  headingFields,
  check,
  unique,
  validateRiders,
  type Heat,
  type Race,
  type Rider,
} from './model'
import { advances, codes, split, startCount } from './rules'

export function seed(riders: Rider[]) {
  const count = startCount(riders.length)
  const heats: Rider[][] = Array.from({ length: count }, () => [])
  ;[...riders]
    .sort((a, b) => (a.rating ?? Infinity) - (b.rating ?? Infinity))
    .forEach((r, i) => heats[i % count].push(r))
  return heats
}
export function ordered(h: Heat) {
  return [...h.riders].sort((a, b) => h.places[a.id] - h.places[b.id])
}
function validate(r: Race) {
  check(
    r &&
      typeof r.id === 'string' &&
      Array.isArray(r.riders) &&
      r.results &&
      typeof r.results === 'object' &&
      !Array.isArray(r.results) &&
      Array.isArray(r.rules?.pairs),
    'Неверная структура соревнования.',
  )
  check(
    /^[\w-]{1,64}$/.test(r.id) &&
      Object.hasOwn(formats, r.format) &&
      (r.version === 2 || r.format === 'BMX Race 64') &&
      (r.format === 'classic' ? typeof r.qualification === 'boolean' : !r.qualification),
    'Неизвестный формат или не выбран способ посева.',
  )
  check(
    [r.name, r.category, r.organizer, r.venue, r.date].every(
      (x) => typeof x === 'string' && x.trim() && x.length <= 150,
    ),
    'Заполните все поля соревнования.',
  )
  check(
    /^\d{4}-\d{2}-\d{2}$/.test(r.date) &&
      Number.isFinite(Date.parse(r.date)) &&
      new Date(r.date).toISOString().slice(0, 10) === r.date,
    'Проверьте дату.',
  )
  check(Number.isInteger(r.size) && r.size >= 1 && r.size <= 64, 'Допустимо от 1 до 64 участников.')
  check(
    typeof r.started === 'boolean' &&
      typeof r.rules.early === 'boolean' &&
      r.rules.pairs.length === 4 &&
      r.rules.pairs.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isInteger)) &&
      r.rules.pairs.flat().sort().join('') === '12345678',
    'Каждый стартовый заезд должен входить ровно в одну пару.',
  )
  check(r.updated === undefined || typeof r.updated === 'boolean', 'Проверьте версию регламента.')
  if (r.heading !== undefined)
    check(
      r.heading &&
        typeof r.heading === 'object' &&
        !Array.isArray(r.heading) &&
        Object.entries(r.heading).every(([key, v]) =>
          key === 'logos'
            ? typeof v === 'boolean'
            : Object.hasOwn(headingFields, key) && typeof v === 'string' && v.length <= 150,
        ),
      'Проверьте реквизиты протокола.',
    )
  validateRiders(r.riders, r.size)
  check(!r.started || r.size === r.riders.length, 'Сначала заполните весь стартовый список.')
}

// Строим составы заново из подтверждённых мест. В базе нет копий зависимой сетки.
export function grid(r: Race): Heat[] {
  validate(r)
  check(r.version === undefined || r.version === 2, 'Неизвестная версия правил.')
  if (r.version === 2) {
    const heats = motoGrid(r)
    if (r.exitOrder) dropped(r, heats)
    return heats
  }
  const all: Heat[] = []
  function add(
    stage: number,
    index: number,
    range: [number, number],
    riders: Rider[],
    parents: Heat[] = [],
  ) {
    const id = codes[stage] + (index + 1)
    const ready = !!riders.length
    const allowed = ready && (r.rules.early || all.every((h) => h.stage === stage || h.confirmed))
    const result = r.results[id]
    const h: Heat = {
      id,
      stage,
      index,
      range,
      riders,
      ready,
      allowed,
      sources: parents.map((h) => h.id),
      places: result?.places ?? {},
      confirmed: result?.confirmed ?? false,
    }
    if (id in r.results) {
      check(
        result &&
          typeof result.confirmed === 'boolean' &&
          result.places &&
          typeof result.places === 'object' &&
          !Array.isArray(result.places) &&
          ready,
        'Нет состава для ' + id + '.',
      )
      const values = Object.values(h.places)
      check(
        Object.keys(h.places).every((key) => riders.some((x) => x.id === key)),
        'Участника нет в заезде.',
      )
      check(
        values.every((v) => Number.isInteger(v) && v >= 1 && v <= riders.length),
        'Место должно быть от 1 до ' + riders.length + '.',
      )
      check(unique(values), 'Это место уже занято. Сначала освободите его.')
      check(!h.confirmed || values.length === riders.length, 'Укажите места всех спортсменов.')
    }
    all.push(h)
  }
  if (r.started) seed(r.riders).forEach((group, i) => add(r.size <= 8 ? 3 : 0, i, [1, r.size], group))
  if (r.started && r.size === 64) {
    advances(r.rules).forEach(({ groupSize, pairs }, prev) => {
      const previous = all.filter((h) => h.stage === prev)
      let index = 0
      for (let offset = 0; offset < previous.length; offset += groupSize) {
        for (const low of [false, true]) {
          for (const [a, b] of pairs) {
            const parents = [previous[offset + a - 1], previous[offset + b - 1]]
            const riders: Rider[] = []
            if (parents.every((p) => p.confirmed)) {
              const lists = parents.map(ordered)
              const start = low ? split : 0
              for (let i = start; i < start + split; i++) riders.push(lists[0][i], lists[1][i])
            }
            const width = groupSize * split
            const first = Math.floor(index / pairs.length) * width + 1
            add(prev + 1, index++, [first, first + width - 1], riders, parents)
          }
        }
      }
      const ids = all.filter((h) => h.stage === prev + 1).flatMap((h) => h.riders.map((x) => x.id))
      check(
        unique(ids) && (!previous.every((p) => p.confirmed) || ids.length === r.size),
        'Нарушена целостность сетки.',
      )
    })
  }
  check(
    Object.keys(r.results).every((id) => all.some((h) => h.id === id)),
    'Неизвестный заезд.',
  )
  return all
}
export function dependents(heats: Heat[], id: string) {
  const reached = new Set([id])
  return heats.filter((h) => {
    if (!h.sources.some((s) => reached.has(s))) return false
    reached.add(h.id)
    return true
  })
}
export function affected(r: Race, id: string) {
  const heats = grid(r)
  return dependents(heats, id)
}
export function enter(r: Race, id: string, rider: string, place: number | null) {
  const h = grid(r).find((h) => h.id === id)
  check(h?.allowed && !h.confirmed && !h.times, 'Ввод для этого заезда закрыт.')
  check(
    h.riders.some((x) => x.id === rider),
    'Нет такого участника.',
  )
  check(!h.exits?.[rider], 'Сначала снимите статус.')
  const places = { ...h.places }
  if (place === null) delete places[rider]
  else places[rider] = place
  const updated = {
    ...r,
    results: { ...r.results, [id]: { places, exits: h.exits, confirmed: false } },
  }
  grid(updated)
  return updated
}
export function confirmHeat(r: Race, id: string) {
  const h = grid(r).find((h) => h.id === id)
  check(h?.allowed && !h.confirmed && !h.times, 'Заезд закрыт или уже подтверждён.')
  const updated = {
    ...r,
    results: { ...r.results, [id]: { places: h.places, exits: h.exits, confirmed: true } },
  }
  grid(updated)
  return updated
}
export function canCorrect(r: Race, h: Heat, heats: Heat[]) {
  return (
    !!r.updated &&
    h.confirmed &&
    !heats.some(
      (x) =>
        r.results[x.id] &&
        (x.stage > h.stage ||
          (x.stage === h.stage && x.range[0] < h.range[0]) ||
          (x.stage === h.stage && (x.moto ?? 0) > (h.moto ?? 0))),
    )
  )
}
export function reopen(r: Race, id: string, approved = false) {
  if (r.updated) {
    const heats = grid(r)
    const h = heats.find((x) => x.id === id)
    check(h && canCorrect(r, h, heats), 'Следующий этап уже начался.')
    return {
      ...r,
      exitOrder: undefined,
      results: { ...r.results, [id]: { ...r.results[id], confirmed: false, tieOrder: undefined } },
    }
  }
  check(!r.version, 'Подтверждённое решение изменять нельзя.')
  check(r.results[id]?.confirmed, 'Заезд ещё не подтверждён.')
  const results = { ...r.results, [id]: { ...r.results[id], confirmed: false } }
  for (const h of affected(r, id)) {
    check(!results[h.id] || approved, 'Требуется подтверждение сброса следующих результатов.')
    delete results[h.id]
  }
  return { ...r, results }
}
export const status = (h: Heat) =>
  h.skipped
    ? 'Нет участников'
    : h.confirmed
      ? 'Завершён'
      : !h.ready
        ? 'Ждёт состав'
        : !h.allowed
          ? 'Состав готов'
          : Object.keys(h.places).length
            ? 'Ввод мест'
            : 'К старту'
