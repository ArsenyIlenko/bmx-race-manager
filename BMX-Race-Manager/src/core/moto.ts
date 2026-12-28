import { check, unique, type Heat, type Race, type Rider, type Exit } from './model'
import { chronoHeat, hasChrono } from './chrono'
import { codes, standard, startCount, round } from './rules'

export function compareSeed(a: Rider, b: Rider) {
  return (
    (a.rating ?? Infinity) - (b.rating ?? Infinity) ||
    (a.previous ?? Infinity) - (b.previous ?? Infinity)
  )
}
export function lineups(r: Race) {
  const qualified = r.qualification ? chronoHeat(r).ranking : undefined
  const count = startCount(r.updated && qualified ? qualified.length : r.size)
  const groups: Rider[][] = Array.from({ length: count }, () => [])
  if (!r.groups) {
    const seeded = qualified ?? [...r.riders].sort(compareSeed)
    seeded.forEach((x, i) => groups[i % count].push(x))
    return groups
  }
  const byId = new Map(r.riders.map((x) => [x.id, x]))
  check(
    Array.isArray(r.groups) &&
      r.groups.length === count &&
      r.groups.flat().length === r.size &&
      unique(r.groups.flat()),
    'Повтор или потеря гонщика в посеве.',
  )
  return r.groups.map((ids) => {
    check(
      Array.isArray(ids) && ids.length >= 1 && ids.length <= 8,
      'В заезде должно быть от 1 до 8 человек.',
    )
    return ids.map((id) => {
      const x = byId.get(id)
      check(x, 'Неизвестный участник посева.')
      return x
    })
  })
}
// Свободная позиция не участвует в подсчёте мест и не получает статус DNS.
export function slots(h: Heat): (Rider | null)[] {
  return h.ready ? Array.from({ length: 8 }, (_, i) => h.riders[i] ?? null) : []
}
export const finished = (h: Heat) => h.confirmed || !!h.skipped
export const finishers = (h: Heat) => h.riders.filter((x) => !h.exits?.[x.id])
export function orderByHeat(h: Heat) {
  return h.ranking ?? finishers(h).sort((a, b) => h.places[a.id] - h.places[b.id])
}
export function complete(h: Heat) {
  const active = finishers(h)
  return active.every((x) => h.places[x.id] >= 1 && h.places[x.id] <= active.length)
}
function validateResult(h: Heat, raw: Race['results'][string]) {
  check(
    h.allowed &&
      raw &&
      typeof raw.confirmed === 'boolean' &&
      raw.places &&
      typeof raw.places === 'object' &&
      !Array.isArray(raw.places),
    'Недопустимый результат ' + h.id,
  )
  check(!raw.exits || (typeof raw.exits === 'object' && !Array.isArray(raw.exits)), 'Ошибка статуса.')
  const ids = [...Object.keys(h.places), ...Object.keys(h.exits ?? {})]
  check(
    unique(ids) && ids.every((id) => h.riders.some((x) => x.id === id)),
    'Проверьте состав и статусы заезда.',
  )
  check(
    Object.values(h.exits ?? {}).every(
      (v) => ['DNS', 'DNF', 'DSQ'].includes(v) || (v === 'REL' && h.stage === 3),
    ),
    'Неизвестный статус.',
  )
  const places = Object.values(h.places)
  check(
    unique(places) && places.every((n) => Number.isInteger(n) && n >= 1 && n <= h.riders.length),
    'Места должны быть разными и в пределах заезда.',
  )
  check(!h.confirmed || complete(h), 'Проставьте места финишировавшим подряд с первого.')
  check(
    !raw.tieOrder || (h.confirmed && h.moto === 3 && Array.isArray(raw.tieOrder)),
    'Некорректное решение по очкам.',
  )
}
const penalty = (h: Heat, id: string) => h.places[id] ?? (h.exits?.[id] ? h.riders.length + 2 : 0)
function continuing(h: Heat) {
  return h.riders.filter((x) => h.exits?.[x.id] !== 'DSQ')
}
function score(h: Heat, updated?: boolean, previous?: Heat) {
  h.points = Object.fromEntries(
    h.riders.map((x) => [
      x.id,
      (previous?.points?.[x.id] ?? 0) + (updated ? penalty(h, x.id) : (h.places[x.id] ?? 0)),
    ]),
  )
  if (h.moto !== 3 || !complete(h)) return
  const points = h.points
  const active = updated ? continuing(h) : finishers(h)
  // Решения судьи в уже подтверждённых гонках 0.2 сохраняют прежнюю сетку.
  const manual = h.tieOrder
  const sorted = active.sort(
    (a, b) =>
      points[a.id] - points[b.id] ||
      (manual ? manual.indexOf(a.id) - manual.indexOf(b.id) : penalty(h, a.id) - penalty(h, b.id)),
  )
  h.tied = !unique(active.map((x) => points[x.id]))
  if (manual)
    check(
      Array.isArray(manual) &&
        manual.length === active.length &&
        sorted.every((x, i) => manual[i] === x.id),
      'Судья может менять порядок только при равных очках.',
    )
  h.ranking = sorted
}

type Node = { h: Heat; capacity: number }
export function motoGrid(r: Race): Heat[] {
  check(
    r.size >= (!r.updated && r.format === 'BMX Race 64' ? 8 : 1) &&
      r.judge?.trim() &&
      r.judge.length <= 100 &&
      r.eventId &&
      /^[\w-]{1,64}$/.test(r.eventId),
    'Укажите судью и допустимое количество участников.',
  )
  check(
    JSON.stringify(r.rules.pairs) === JSON.stringify(standard.pairs) && r.rules.early,
    'Для этой гонки действуют фиксированные пары и допуск по готовности.',
  )
  if (!r.started) {
    check(!Object.keys(r.results).length && !r.groups && !r.exitOrder, 'Есть результаты до посева.')
    return []
  }
  const all: Heat[] = []
  if (hasChrono(r)) {
    const chrono = chronoHeat(r)
    all.push(chrono)
    if (r.format === 'chrono' || !chrono.confirmed) {
      check(
        Object.keys(r.results).every((k) => k === chrono.id),
        'Лишние заезды в хроно.',
      )
      return all
    }
  }
  const classic = r.format === 'classic'
  const groups = lineups(r)
  const counters = [0, 0, 0, 0]
  function add(
    stage: number,
    range: [number, number],
    capacity: number,
    riders: Rider[],
    parents: Node[] = [],
    moto?: number,
    group?: number,
  ): Node {
    const index = group ?? counters[stage]++
    const id = moto ? 'М' + moto + '.' + (index + 1) : codes[stage] + (index + 1)
    const raw = r.results[id]
    const ready = parents.every((p) => finished(p.h))
    const h: Heat = {
      id,
      stage,
      index,
      range,
      moto,
      sources: parents.map((p) => p.h.id),
      riders: ready ? riders : [],
      ready,
      allowed: ready && !!riders.length,
      skipped: ready && !riders.length,
      places: raw?.places ?? {},
      confirmed: raw?.confirmed ?? false,
      exits: raw?.exits ?? {},
      tieOrder: raw?.tieOrder,
    }
    check(riders.length <= capacity && capacity <= 8, 'Переполнение заезда ' + id)
    if (id in r.results) validateResult(h, raw)
    if (moto) score(h, r.updated, parents[0]?.h)
    all.push(h)
    return { h, capacity }
  }
  // Каждый раунд мото зависит только от предыдущего старта той же группы.
  const initial = classic || (r.updated && groups.length === 1) ? 0 : 3 - Math.log2(groups.length)
  let roots = groups.map((g, i) =>
    add(initial, [1, r.size], g.length, g, [], initial === 0 ? 1 : undefined, i),
  )
  if (initial === 0)
    for (const m of [2, 3]) {
      roots = roots.map((p, i) =>
        add(0, [1, r.size], p.capacity, r.updated ? continuing(p.h) : finishers(p.h), [p], m, i),
      )
    }
  function advance(nodes: Node[], first: number) {
    if (nodes.length < 2) return
    const half = nodes.length / 2
    for (const low of [false, true]) {
      if (low && classic && nodes === roots) break
      const available = (p: Node) => (low ? Math.max(0, p.capacity - 4) : Math.min(4, p.capacity))
      const width = nodes.reduce((n, p) => n + available(p), 0)
      if (!width) continue
      const band: [number, number] = [first, first + width - 1]
      function combine(sources: Node[]) {
        if (!sources.every((p) => finished(p.h))) return []
        const lists = sources.map((p) => orderByHeat(p.h).slice(low ? 4 : 0, low ? 8 : 4))
        return [0, 1, 2, 3].flatMap((i) => lists.flatMap((list) => (list[i] ? [list[i]] : [])))
      }
      // В частности, при 37 стартах все пятые идут в один финал.
      if (width <= 8) add(3, band, width, combine(nodes), nodes)
      else {
        const pairs = nodes.slice(0, half).map((a, i) => [a, nodes[i + half]])
        const children = pairs.map((pair) =>
          add(
            4 - Math.log2(nodes.length),
            band,
            available(pair[0]) + available(pair[1]),
            combine(pair),
            pair,
          ),
        )
        advance(children, first)
      }
      first += width
    }
  }
  advance(roots, 1)
  check(
    Object.keys(r.results).every((id) => all.some((h) => h.id === id)),
    'Неизвестный заезд.',
  )
  const seen = new Set<string>()
  for (const h of all)
    for (const x of h.riders) {
      const key = round(h) + '/' + x.id
      check(!seen.has(key), 'Спортсмен включён в раунд дважды.')
      seen.add(key)
    }
  // Нумерация сетки сохраняется, в очереди нижняя ветка раньше верхней.
  all.sort(
    (a, b) =>
      a.stage - b.stage ||
      (a.moto ?? 0) - (b.moto ?? 0) ||
      b.range[0] - a.range[0] ||
      a.index - b.index,
  )
  if (r.updated)
    for (const h of all) {
      if (h.stage <= 0) continue
      if (
        all.some(
          (p) =>
            !finished(p) && (p.stage < h.stage || (p.stage === h.stage && p.range[0] > h.range[0])),
        )
      ) {
        h.allowed = false
        check(!r.results[h.id], 'Сначала завершите предыдущий этап и нижнюю ветку.')
      }
    }
  return all
}

export function dropped(r: Race, heats: Heat[]) {
  const codes = new Map<string, Exit>()
  const finals = new Map<string, number>()
  for (const h of heats)
    if (h.confirmed)
      for (const [id, v] of Object.entries(h.exits ?? {})) {
        if (r.updated && h.moto && v !== 'DSQ') continue
        if (r.updated && h.stage === 3) finals.set(id, h.range[0])
        codes.set(id, v)
      }
  const list = r.riders.filter((x) => codes.has(x.id))
  const priority = { DNF: 0, DNS: 1, DSQ: 2, REL: 3 }
  const compare = (a: Rider, b: Rider) => {
    const x = codes.get(a.id)!,
      y = codes.get(b.id)!
    if (r.updated) {
      const band = (finals.get(a.id) ?? 100) - (finals.get(b.id) ?? 100)
      if (band) return band
      if (x !== y) return priority[x] - priority[y]
      if (x === 'DNF' && finals.has(a.id)) return 0
      return compareSeed(a, b) || a.name.localeCompare(b.name, 'ru') || a.bib.localeCompare(b.bib, 'ru')
    }
    return x === y ? compareSeed(a, b) || 0 : priority[x] - priority[y]
  }
  list.sort(compare)
  const mixed =
    list.some((x) => codes.get(x.id) === 'DSQ') && list.some((x) => codes.get(x.id) !== 'DSQ')
  const unresolved = (!r.updated && mixed) || list.some((x, i) => i > 0 && !compare(x, list[i - 1]))
  if (r.exitOrder) {
    const ids = r.exitOrder
    check(
      heats.every(finished) &&
        Array.isArray(ids) &&
        ids.length === list.length &&
        unique(ids) &&
        ids.every((id) => codes.has(id)),
      'Неверный список выбывших.',
    )
    list.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id))
    for (const [i, x] of list.entries())
      for (const y of list.slice(i + 1)) {
        const a = codes.get(x.id),
          b = codes.get(y.id)
        if (r.updated) check(compare(x, y) <= 0, 'Сохраните границы финалов и порядок статусов.')
        else if (a === b || (a !== 'DSQ' && b !== 'DSQ'))
          check(compare(x, y) <= 0, 'Сохраните порядок по рейтингу и DNF перед DNS.')
      }
  }
  return {
    list,
    codes,
    pending: unresolved && !r.exitOrder,
    canSwap: (a: Rider, b: Rider) =>
      !compare(a, b) || (!r.updated && (codes.get(a.id) === 'DSQ') !== (codes.get(b.id) === 'DSQ')),
  }
}
