export interface Rider {
  id: string
  name: string
  bib: string
  rating: number | null
}
export interface Rules {
  pairs: [number, number][]
  early: boolean
}
export interface Result {
  places: Record<string, number>
  confirmed: boolean
}
export interface Race {
  id: string
  name: string
  date: string
  venue: string
  organizer: string
  category: string
  format: 'BMX Race 64'
  size: number
  rules: Rules
  riders: Rider[]
  started: boolean
  results: Record<string, Result>
}
export interface Heat extends Result {
  id: string
  stage: number
  index: number
  sources: string[]
  range: [number, number]
  riders: Rider[]
  ready: boolean
  allowed: boolean
}
export type Snapshot = { race: Race; revision: number }
export type Summary = Pick<Race, 'id' | 'name' | 'date' | 'category' | 'size' | 'started'> & {
  count: number
  done: number
  total: number
}
export type Entry = { revision: number; time: string; label: string }
export function check(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message)
}
export const unique = (values: unknown[]) => new Set(values).size === values.length
export function validateRiders(riders: Rider[], limit: number) {
  check(riders.length <= limit, 'В списке больше участников, чем указано при создании.')
  check(unique(riders.map((r) => r.id)), 'Повтор внутреннего кода участника.')
  const seen = new Set<string>()
  for (const { id, name, bib, rating } of riders) {
    check(
      typeof id === 'string' && /^[\w-]{1,64}$/.test(id) && !(id in Object.prototype),
      'Недопустимый код участника.',
    )
    check(
      typeof name === 'string' && name.trim() && name.length <= 150,
      'Укажите ФИО (до 150 символов).',
    )
    check(
      typeof bib === 'string' && bib.trim() === bib && /^[\p{L}\p{N}._/-]{1,16}$/u.test(bib),
      'Укажите номер до 16 знаков без пробелов.',
    )
    check(!seen.has(bib.toUpperCase()), 'Повтор номера ' + bib + '.')
    seen.add(bib.toUpperCase())
    check(
      rating === null || (Number.isSafeInteger(rating) && rating > 0),
      'Рейтинг — целое положительное число или пустое поле.',
    )
  }
}
