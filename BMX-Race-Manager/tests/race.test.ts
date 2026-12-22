import { it, expect } from 'vitest'
import { demo, demoRiders } from '../src/core/demo'
import { grid, seed, confirmHeat, enter, reopen, dependents } from '../src/core/engine'
import { standings, protocol } from '../src/core/report'
import type { Race } from '../src/core/model'

for (const n of [1, 7, 8, 9, 15, 16, 17, 24, 31, 32, 33, 37, 48, 52, 60, 63, 64]) {
  it('Посев ' + n, () => {
    const rows = demoRiders().slice(0, n).reverse()
    const groups = seed(rows)
    expect(groups.length).toBe(n <= 8 ? 1 : n <= 16 ? 2 : n <= 32 ? 4 : 8)
    groups.forEach((g, i) => g.forEach((r, j) => expect(r.rating).toBe(i + 1 + j * groups.length)))
    expect(groups.flat()).toHaveLength(n)
    const r: Race = { ...demo(), size: n, riders: rows }
    if (n < 64) expect(grid(r)).toHaveLength(groups.length)
    if (n > 8 && n < 64) expect(() => protocol(r)).toThrow()
  })
}
it('Пустой рейтинг в конце, равные стабильны', () => {
  const rows = demoRiders().slice(0, 3)
  rows[0].rating = null
  rows[1].rating = 3
  expect(seed(rows)[0]).toEqual([rows[1], rows[2], rows[0]])
})
function run(seed: number, verify = false) {
  let state = seed
  const rand = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
  let r = demo()
  const reference: string[][] = []
  for (let i = 0; i < 32; i++) {
    const h = grid(r)[i]
    const ids = h.riders.map((x) => x.id)
    if (verify) {
      const j = i % 8
      if (i < 8) expect(ids).toEqual(Array.from({ length: 8 }, (_, k) => 'demo-' + (j + 8 * k)))
      else {
        const left = [
          0, 1, 2, 3, 0, 1, 2, 3, 8, 9, 8, 9, 12, 13, 12, 13, 16, 16, 18, 18, 20, 20, 22, 22,
        ][i - 8]
        const step = i < 16 ? 4 : i < 24 ? 2 : 1
        const first = j & step ? 4 : 0
        expect(ids).toEqual(
          [0, 1, 2, 3].flatMap((k) => [reference[left][first + k], reference[left + step][first + k]]),
        )
      }
      expect(h.allowed).toBe(true)
    }
    for (let k = 7; k > 0; k--) {
      const pos = Math.floor(rand() * (k + 1))
      ;[ids[k], ids[pos]] = [ids[pos], ids[k]]
    }
    reference.push(ids)
    r.results[h.id] = { places: Object.fromEntries(ids.map((id, k) => [id, k + 1])), confirmed: false }
    r = confirmHeat(r, h.id)
  }
  const heats = grid(r)
  expect(heats.length).toBe(32)
  for (let stage = 0; stage < 4; stage++) {
    const list = heats.filter((h) => h.stage === stage).flatMap((h) => h.riders.map((x) => x.id))
    expect(list.length).toBe(64)
    expect(new Set(list)).toEqual(new Set(r.riders.map((x) => x.id)))
  }
  const rows = protocol(r).rows
  expect(rows.map((x) => x.place)).toEqual(Array.from({ length: 64 }, (_, i) => i + 1))
  expect(rows.map((x) => x.rider.id)).toEqual(reference.slice(24).flat())
  expect(rows.every((x) => x.history.length === 4)).toBe(true)
  return r
}
it('100 полных гонок с независимой проверкой всех переходов', () => {
  for (let i = 1; i <= 100; i++) run(i, true)
}, 60000)
it('Готовность и допуск различаются', () => {
  let r = demo()
  for (const i of [0, 4]) {
    const h = grid(r)[i]
    h.riders.forEach((x, j) => (r = enter(r, h.id, x.id, j + 1)))
    r = confirmHeat(r, h.id)
  }
  expect(grid(r)[8]).toMatchObject({ ready: true, allowed: false })
  expect(() => enter(r, 'Ч1', 'demo-0', 1)).toThrow()
  r.rules.early = true
  expect(grid(r)[8].allowed).toBe(true)
  expect(() => confirmHeat(r, 'С1')).toThrow()
})
it('Исправление не затрагивает независимых соседей', () => {
  const r = run(2026)
  expect(dependents(grid(r), 'С1')).toHaveLength(14)
  expect(() => reopen(r, 'С1')).toThrow()
  const next = reopen(r, 'С1', true)
  expect(next.results['Ч2']).toEqual(r.results['Ч2'])
  expect(next.results['Ч1']).toBeUndefined()
  expect(standings(next)).toEqual([])
  expect(() => protocol(next)).toThrow()
  expect(grid(confirmHeat(next, 'С1'))[8].allowed).toBe(true)
  const one = reopen(r, 'Ф1')
  expect(standings(one)[0].place).toBe(9)
  expect(() => protocol(one)).toThrow()
})
it('Ошибки ввода и неполный экспорт', () => {
  const r = enter(demo(), 'С1', 'demo-0', 1)
  for (const x of [1, 0, 9, 1.2, NaN]) expect(() => enter(r, 'С1', 'demo-8', x)).toThrow()
  expect(r.results['С1'].places).toEqual({ 'demo-0': 1 })
  expect(() => confirmHeat(r, 'С1')).toThrow()
  expect(() => protocol(r)).toThrow()
  r.riders[1].bib = '007'
  expect(() => grid(r)).toThrow()
})
it('Настраиваемая пара и запрет повторного источника', () => {
  const r = demo()
  r.rules.pairs = [
    [1, 4],
    [2, 6],
    [3, 7],
    [5, 8],
  ]
  expect(grid(r)[8].sources).toEqual(['С1', 'С4'])
  r.rules.pairs[3] = [4, 8]
  expect(() => grid(r)).toThrow()
})
it('Исправление меняет обе ветки и сохраняет независимый черновик', () => {
  let r = run(74)
  const before = grid(r)[8].riders[0]
  const other = grid(r)[12].riders[0]
  r = reopen(r, 'Ч2', true)
  const draft = r.results['Ч2']
  r = reopen(r, 'С1', true)
  r = enter(r, 'С1', before.id, null)
  r = enter(r, 'С1', other.id, 1)
  r = enter(r, 'С1', before.id, 5)
  r = confirmHeat(r, 'С1')
  expect(grid(r)[8].riders[0]).toEqual(other)
  expect(grid(r)[12].riders[0]).toEqual(before)
  expect(r.results['Ч2']).toEqual(draft)
})
it('Повреждённые составы и записи из чужого заезда не принимаются', () => {
  const r = demo()
  r.results['Ч1'] = { confirmed: true, places: {} }
  expect(() => grid(r)).toThrow()
  r.results = { С1: { confirmed: false, places: { 'demo-1': 1 } } }
  expect(() => grid(r)).toThrow()
  r.results = {}
  r.riders[0].id = r.riders[1].id
  expect(() => grid(r)).toThrow()
})
