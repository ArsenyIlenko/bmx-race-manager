import { it, expect } from 'vitest'
import { newDemo } from '../src/core/demo'
import { grid, reopen } from '../src/core/engine'
import { standings } from '../src/core/report'
import { dropped } from '../src/core/moto'
import { documentData, eventBook } from '../electron/documents'
import { signedRace } from '../electron/forms'
import type { Race, Exit } from '../src/core/model'

function race(size: number, format: Race['format'] = 'BMX Race 64'): Race {
  const base = newDemo()
  return {
    ...base,
    updated: true,
    size,
    format,
    qualification: false,
    riders: base.riders.slice(0, size),
  }
}
function close(r: Race, id: string, codes: Exit[] = []) {
  const h = grid(r).find((x) => x.id === id)!
  expect(h.allowed).toBe(true)
  const exits = Object.fromEntries(codes.map((code, i) => [h.riders[i].id, code]))
  const places = Object.fromEntries(h.riders.slice(codes.length).map((x, i) => [x.id, i + 1]))
  r.results[id] = { places, exits, confirmed: true }
}
it('Участники остаются после DNF и DNS в мото, исправление закрывается с вводом следующего раунда', () => {
  const r = race(7)
  const id = r.riders[0].id
  expect(grid(r)[0].points![id]).toBe(0)
  close(r, 'М1.1', ['DNF', 'DNS'])
  expect(grid(r)[0].points![id]).toBe(9)
  expect(grid(r)[1].riders).toHaveLength(7)
  expect(grid(reopen(r, 'М1.1'))[0].confirmed).toBe(false)
  close(r, 'М2.1')
  expect(() => reopen(r, 'М1.1')).toThrow()
  close(r, 'М3.1')
  expect(grid(r)[2].points![id]).toBe(11)
  expect(standings(r)).toHaveLength(7)
  expect(documentData(r, 'start').rows[0].slice(3, 7)).toEqual(['DNF', 1, 1, 11])
})
it('Верхний финал ждёт нижнего, порядок сходов остаётся внутри финала', () => {
  const r = race(16)
  close(r, 'П1')
  close(r, 'П2')
  expect(grid(r).find((h) => h.id === 'Ф1')?.allowed).toBe(false)
  close(r, 'Ф2')
  close(r, 'Ф1', ['DNF', 'DNF', 'DNS', 'REL'])
  const out = dropped(r, grid(r))
  expect(out.pending).toBe(true)
  expect(() => documentData(r, 'final')).toThrow()
  expect(() => eventBook([r])).toThrow()
  const [a, b, c, d] = out.list.map((x) => x.id)
  r.exitOrder = [b, a, c, d]
  expect(
    standings(r)
      .slice(4, 8)
      .map((x) => x.rider.id),
  ).toEqual(r.exitOrder)
  expect(reopen(r, 'Ф1').exitOrder).toBeUndefined()
  expect(() => reopen(r, 'Ф2')).toThrow()
})
it('Группы после хроно при переходе 33 → 32, равенство по порядку старта', () => {
  const r = race(33, 'classic')
  r.qualification = true
  const ids = r.riders.map((x) => x.id)
  r.results['Х'] = {
    confirmed: true,
    places: {},
    exits: { [ids[32]]: 'DNS' },
    times: Object.fromEntries(ids.slice(0, 32).map((id) => [id, 42000])),
    tieOrder: ids.slice(0, 32),
  }
  const first = grid(r).filter((x) => x.moto === 1)
  expect(first).toHaveLength(4)
  expect(first.map((h) => h.riders[0].id)).toEqual(ids.slice(0, 4))
  expect(first.flatMap((h) => h.riders)).toHaveLength(32)
})
it('Полная классификация и печать для всех размеров обеих гонок', () => {
  for (const format of ['classic', 'BMX Race 64'] as const)
    for (let size = 1; size <= 64; size++) {
      const r = race(size, format)
      let count = 0
      while (true) {
        const next = grid(r).find((h) => h.allowed && !h.confirmed)
        if (!next) break
        close(r, next.id)
        if (++count > 48) throw Error('Слишком много заездов')
      }
      if (size <= 8) expect(count).toBe(3)
      expect(new Set(standings(r).map((x) => x.rider.id)).size).toBe(size)
      if (size === 8) expect(documentData(r, 'start').form!.pages[0][19].cells[13].value).toBe(1)
    }
}, 30000)
it('Книга стартов доступна до финиша, перепутанные подписи блокируются', () => {
  const r = race(8)
  expect(eventBook([r], undefined, true).worksheets.length).toBe(1)
  expect(() => eventBook([r])).toThrow()
  r.heading = { chief: 'Судья А' }
  expect(() => signedRace(r, Array(3).fill({ name: 'Судья Б', png: 'iVBORw0KGgoAAA' }))).toThrow(
    /не совпадают/,
  )
})
