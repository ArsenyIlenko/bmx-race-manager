import type { Race, Rider } from './model'
import { standard } from './rules'
export function blank(): Race {
  const now = new Date()
  return {
    id: crypto.randomUUID(),
    date: new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10),
    name: '',
    venue: '',
    organizer: '',
    category: '',
    format: 'BMX Race 64',
    size: 64,
    started: false,
    riders: [],
    rules: structuredClone(standard),
    results: {},
  }
}
export function demoRiders(): Rider[] {
  const names = 'Марк Данил Ярослав Тимур Лев Артём Роман Матвей'.split(' ')
  const last = 'Ветров Громов Стрелов Быстров Лучин Орлов Вершинин Яров'.split(' ')
  return Array.from({ length: 64 }, (_, i) => ({
    id: 'demo-' + i,
    name: last[(i + 3 * Math.floor(i / 8)) % 8] + ' ' + names[(2 * Math.floor(i / 8) + i) % 8],
    bib: i === 0 ? '007' : i === 8 ? '15А' : String(101 + ((i * 37) % 89)),
    rating: i + 1,
  }))
}
export function demo(): Race {
  return {
    ...blank(),
    name: 'Кубок трека • Демо',
    venue: 'Велодром «Вираж»',
    organizer: 'Клуб «Спринт»',
    category: 'Открытая',
    started: true,
    riders: demoRiders(),
  }
}
export function newRace(): Race {
  const base = blank()
  return {
    ...base,
    updated: true,
    version: 2,
    eventId: base.id,
    judge: 'Судья',
    rules: { ...base.rules, early: true },
  }
}
export function newDemo(): Race {
  const base = newRace()
  return {
    ...demo(),
    id: base.id,
    version: 2,
    eventId: base.id,
    judge: 'Демо',
    demo: true,
    rules: base.rules,
  }
}
