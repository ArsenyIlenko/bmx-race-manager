import { it, expect } from 'vitest'
import { newDemo } from '../src/core/demo'
import { grid, enter, confirmHeat, reopen } from '../src/core/engine'
import { change } from '../src/core/commands'
import { dropped, finished, finishers, lineups, slots } from '../src/core/moto'
import { protocol, standings } from '../src/core/report'
import type { Race } from '../src/core/model'
function category(size = 64) {
  const r = newDemo()
  return { ...r, size, riders: r.riders.slice(0, size) }
}
function run(r: Race, seed = 1, random = false) {
  const next = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  for (let i = 0; i < 48; i++) {
    const h = grid(r).find((h) => h.allowed && !h.confirmed)
    if (!h) break
    const list = finishers(h)
    if (random)
      for (let k = list.length - 1; k > 0; k--) {
        const p = Math.floor(next() * (k + 1))
        ;[list[k], list[p]] = [list[p], list[k]]
      }
    r.results[h.id] = {
      confirmed: false,
      exits: h.exits,
      places: Object.fromEntries(list.map((x, j) => [x.id, j + 1])),
    }
    r = confirmHeat(r, h.id)
  }
  expect(grid(r).every(finished)).toBe(true)
  return r
}
it('Полная сетка 0.3.0, сто воспроизводимых гонок', () => {
  for (let seed = 1; seed <= 100; seed++) {
    const r = run(category(), seed, true)
    const heats = grid(r)
    expect(heats).toHaveLength(48)
    expect(heats.slice(40).map((x) => x.range[0])).toEqual([57, 49, 41, 33, 25, 17, 9, 1])
    expect(heats[24].sources).toEqual(['М3.1', 'М3.5'])
    expect(heats[32].sources).toEqual(['Ч5', 'Ч7'])
    for (const h of heats.slice(24)) {
      const sources = h.sources.map((id) => heats.find((x) => x.id === id)!)
      const lower = h.range[0] > sources[0].range[0]
      const expected = sources.map((p) =>
        [...p.riders].sort((a, b) =>
          p.points
            ? p.points[a.id] - p.points[b.id] || p.places[a.id] - p.places[b.id]
            : p.places[a.id] - p.places[b.id],
        ),
      )
      expect(h.riders.map((x) => x.id)).toEqual(
        (lower ? [4, 5, 6, 7] : [0, 1, 2, 3]).flatMap((i) => expected.map((list) => list[i].id)),
      )
    }
    const rows = protocol(r).rows
    expect(rows.every((x) => x.history.length === 6)).toBe(true)
    expect(rows.map((x) => x.place)).toEqual(Array.from({ length: 64 }, (_, i) => i + 1))
  }
}, 90000)
it('Все размеры 8–64 без потерь, включая отдельный финал для пятерых', () => {
  for (let n = 8; n <= 64; n++) {
    const r = run(category(n))
    const rows = protocol(r).rows
    expect(new Set(rows.map((x) => x.rider.id)).size).toBe(n)
    if (n === 37) {
      const h = grid(r).find((h) => h.stage === 3 && h.range[0] === 33)!
      expect(h.range).toEqual([33, 37])
      expect(h.riders.map((x) => x.rating)).toEqual([33, 34, 35, 36, 37])
    }
  }
  expect(() => grid(category(7))).toThrow()
})
it('Три суммы, равенство и допуск по паре', () => {
  let r = category()
  for (const n of [1, 5])
    for (let m = 1; m <= 3; m++) {
      const id = 'М' + m + '.' + n
      const h = grid(r).find((x) => x.id === id)!
      h.riders.forEach(
        (x, j) =>
          (r = enter(r, id, x.id, (m === 3 ? [3, 1, 2, 4, 5, 6, 7, 8] : [1, 2, 3, 4, 5, 6, 7, 8])[j])),
      )
      const ready = grid(r).find((x) => x.id === id)!
      if (m === 3) {
        expect(ready.points![h.riders[0].id]).toEqual(5)
        expect(ready.ranking!.slice(0, 2).map((x) => ready.places[x.id])).toEqual([1, 3])
      }
      r = confirmHeat(r, id)
    }
  const q = grid(r).find((x) => x.id === 'Ч1')!
  expect(q.allowed).toBe(true)
  expect(q.riders.slice(0, 4).map((x) => x.rating)).toEqual([9, 13, 1, 5])
  expect(() => reopen(r, 'М1.1', true)).toThrow()
  const legacy = structuredClone(r)
  const old = grid(r)
    .find((h) => h.id === 'М3.1')!
    .ranking!.map((x) => x.id)
  ;[old[0], old[1]] = [old[1], old[0]]
  legacy.results['М3.1'].tieOrder = old
  expect(grid(legacy).find((h) => h.id === 'Ч1')!.riders[0].rating).toBe(1)
})
it('Дозаявка и обмен местами без повторов и смены числа групп', () => {
  const full = category(32)
  const rider = full.riders[31]
  const base = category(31)
  const r = change(base, { type: 'late', group: 3, rider })[0]
  expect(lineups(r)[3][7]).toEqual(rider)
  expect(() => change(full, { type: 'late', group: 2, rider })).toThrow()
  const swapped = change(r, {
    type: 'swap',
    a: 'demo-0',
    b: 'demo-1',
    reason: 'Посев',
  })[0]
  expect(lineups(swapped)[1][0].rating).toBe(1)
  expect(() => grid({ ...r, groups: [['demo-0'], ['demo-0'], [], []] })).toThrow()
})
it('Травма, невыход, дисквалификация, рейтинг и отсутствие замены', () => {
  let r = category()
  for (const [i, value] of (['DNS', 'DNF', 'DNF', 'DSQ'] as const).entries()) {
    r = change(r, {
      type: 'exit',
      heat: 'М1.1',
      rider: 'demo-' + 8 * i,
      value,
      reason: 'Решение',
    })[0]
  }
  r = run(r)
  const heats = grid(r)
  expect(heats.find((h) => h.id === 'М2.1')!.riders.length).toBe(4)
  const tail = dropped(r, heats)
  expect(tail.pending).toBe(true)
  expect(() => protocol(r)).toThrow()
  r = change(r, {
    type: 'tail',
    order: tail.list.map((x) => x.id),
    reason: 'Решение',
  })[0]
  expect(
    standings(r)
      .slice(-4)
      .map((x) => x.rider.rating),
  ).toEqual([9, 17, 1, 25])
  expect(protocol(r).rows).toHaveLength(64)
})
it('Изменение места в черновике требует основания', () => {
  const race = enter(category(), 'М1.1', 'demo-0', 1)
  const edit = {
    type: 'enter',
    heat: 'М1.1',
    rider: 'demo-0',
    place: null,
  } as const
  expect(() => change(race, edit)).toThrow('причину')
  const [fixed, label] = change(race, { ...edit, reason: 'Проверка' })
  expect(label).toContain('было 1 · Проверка')
  expect(fixed.results['М1.1'].places).toEqual({})
})
it('Три равные суммы на границе прохода определяет последнее мото', () => {
  let race = category()
  for (const n of [1, 5]) {
    const group = lineups(race)[n - 1]
    for (const [m, places] of ['12345678', '12453678', '12534678'].entries()) {
      const id = 'М' + (m + 1) + '.' + n
      expect(grid(race).find((x) => x.id === id)!.riders).toEqual(group)
      group.forEach((x, i) => (race = enter(race, id, x.id, Number(places[i]))))
      race = change(race, { type: 'confirm', heat: id })[0]
    }
  }
  const last = grid(race).find((x) => x.id === 'М3.1')!
  expect(last.ranking!.slice(2, 5).map((x) => last.points![x.id])).toEqual([12, 12, 12])
  expect(last.ranking!.slice(2, 5).map((x) => last.places[x.id])).toEqual([3, 4, 5])
  expect(grid(race).find((h) => h.id === 'Ч1')!.riders[6]).toEqual(last.riders[4])
  expect(grid(race).find((h) => h.id === 'Ч5')!.riders[0]).toEqual(last.riders[2])
})
it('В неполных заездах 33–42 свободные места остаются пустыми', () => {
  for (let n = 33; n <= 42; n++) {
    const heats = grid(run(category(n)))
    for (const h of heats) {
      expect(slots(h)).toHaveLength(8)
      expect(slots(h).filter(Boolean)).toEqual(h.riders)
      expect(Object.keys(h.exits ?? {})).toHaveLength(0)
    }
    const finals = heats.filter((x) => x.stage === 3 && x.range[0] >= 33)
    expect(finals.flatMap((h) => h.riders)).toHaveLength(n - 32)
    if (n === 42) expect(finals.map((h) => h.riders.length)).toEqual([2, 8])
  }
})

function classic(n: number, qualification = false): Race {
  return { ...category(n), format: 'classic', qualification }
}
it('Классик от 1 до 64. В каждом составе три мото, после отсечения нет нижних стартов', () => {
  for (let n = 1; n <= 64; n++) {
    const r = run(classic(n))
    const heats = grid(r)
    const groups = lineups(r).length
    expect(heats.filter((h) => h.moto)).toHaveLength(groups * 3)
    const rows = protocol(r).rows
    expect(new Set(rows.map((x) => x.rider.id)).size).toBe(n)
    if (groups === 1) expect(rows.map((x) => x.rider.rating)).toEqual(r.riders.map((x) => x.rating))
    else {
      const lower = rows.slice(groups * 4)
      expect(lower.every((x) => x.history.length === 3)).toBe(true)
      expect(lower.map((x) => x.rider.rating)).toEqual(r.riders.slice(groups * 4).map((x) => x.rating))
    }
    if (n === 64) expect(heats).toHaveLength(36)
  }
})
it('Классик. Сначала все пятые, потом шестые, при равных очках раньше стартовавший выше', () => {
  const r = classic(64)
  for (const h of grid(r).filter((h) => h.moto === 1)) {
    // В первой и второй группе пятые набирают по 16, а в третьей 15.
    const places =
      h.index < 2
        ? [1, 2, 3, 4, 6, 5, 7, 8]
        : h.index === 3
          ? [1, 2, 3, 4, 8, 7, 5, 6]
          : [1, 2, 3, 4, 5, 6, 7, 8]
    r.results[h.id] = {
      places: Object.fromEntries(h.riders.map((x, i) => [x.id, places[i]])),
      confirmed: true,
    }
  }
  const done = run(r)
  const rows = protocol(done).rows
  expect(rows.slice(32, 40).map((x) => x.rider.rating)).toEqual([35, 37, 38, 39, 40, 33, 34, 36])
  expect(rows[40].rider.rating).toBe(41)
  expect(rows[39].history).toHaveLength(3)
})
it('Хроно квалификация. Посев по кругу, выбывший не попадает в мото, время сохраняется', () => {
  let r = classic(17, true)
  expect(grid(r).map((x) => x.id)).toEqual(['Х'])
  for (const [i, x] of r.riders.entries())
    r = change(
      r,
      i === 0
        ? { type: 'time', ms: null, rider: x.id, status: 'DNF' }
        : { type: 'time', ms: 40000 - i, rider: x.id },
    )[0]
  r = change(r, {
    type: 'finishChrono',
    order: r.riders
      .slice(1)
      .reverse()
      .map((x) => x.id),
  })[0]
  expect(lineups(r).map((g) => g.map((x) => x.rating))).toEqual([
    [17, 13, 9, 5],
    [16, 12, 8, 4],
    [15, 11, 7, 3],
    [14, 10, 6, 2],
  ])
  expect(() => change(r, { type: 'time', rider: r.riders[1].id, ms: 60000 })).toThrow()
  const rows = protocol(run(r)).rows
  expect(rows[16].rider.rating).toBe(1)
  expect(rows[16].history).toHaveLength(1)
})
it('Выбывшие. Пять решений, пустой комментарий, проверка и выгрузка 64 мест', () => {
  let r = category()
  for (const [i, value] of (['DNF', 'DNF', 'DNF', 'DNS', 'DSQ'] as const).entries()) {
    r = change(r, { type: 'exit', heat: 'М1.1', rider: r.riders[i * 8].id, value, reason: 'Судья' })[0]
  }
  r = run(r)
  expect(standings(r)).toHaveLength(59)
  const tail = dropped(r, grid(r))
  const order = tail.list.map((x) => x.id)
  expect(() => change(r, { type: 'tail', order: [...order].reverse(), reason: '' })).toThrow()
  const [next, label] = change(r, { type: 'tail', order, reason: '' })
  expect(label).toContain('007')
  expect(protocol(next).rows).toHaveLength(64)
})
