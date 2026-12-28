export type Exit = 'DNS' | 'DNF' | 'DSQ' | 'REL'
export interface Rider {
  uci?: string
  birth?: string
  rank?: string
  region?: string
  club?: string
  previous?: number
  id: string
  name: string
  bib: string
  rating: number | null
}
export interface Rules {
  pairs: [number, number][]
  early: boolean
}
export const formats = {
  'BMX Race 64': 'Гонка 64',
  classic: 'Гонка «Классик»',
  chrono: 'Хроно-гонка',
}
export interface Result {
  times?: Record<string, number>
  exits?: Record<string, Exit>
  tieOrder?: string[]
  places: Record<string, number>
  confirmed: boolean
}
export const headingFields = {
  federation: 'Федерация',
  agency: 'Департамент',
  association: 'Региональная организация',
  subtitle: 'Подзаголовок соревнования',
  delegate: 'Технический делегат ФВСР',
  chief: 'Главный судья',
  secretary: 'Главный секретарь',
  finish: 'Судья на финише',
  track: 'Название трассы / рег. номер',
  drop: 'Максимальный перепад (HD)',
  climb: 'Сумма перепадов (ТС)',
  distance: 'Длина круга / кругов',
}
export type Heading = Partial<Record<keyof typeof headingFields, string>> & { logos?: boolean }
export interface Race {
  updated?: boolean
  heading?: Heading
  version?: 2
  eventId?: string
  judge?: string
  demo?: boolean
  groups?: string[][]
  exitOrder?: string[]
  id: string
  name: string
  date: string
  venue: string
  organizer: string
  category: string
  format: keyof typeof formats
  qualification?: boolean
  size: number
  rules: Rules
  riders: Rider[]
  started: boolean
  results: Record<string, Result>
}
export interface Heat extends Result {
  moto?: number
  skipped?: boolean
  points?: Record<string, number>
  ranking?: Rider[]
  tied?: boolean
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
  eventId?: string
  format?: Race['format']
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
  for (const rider of riders) {
    const { id, name, bib, rating, previous } = rider
    check(
      [rider.uci, rider.birth, rider.rank, rider.region, rider.club].every(
        (x) => x === undefined || (typeof x === 'string' && x.length <= 200),
      ),
      'Проверьте данные для протокола.',
    )
    check(
      previous === undefined || (Number.isSafeInteger(previous) && previous > 0),
      'Проверьте место в прошлой гонке.',
    )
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
