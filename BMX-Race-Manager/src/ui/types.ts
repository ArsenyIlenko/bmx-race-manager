import type { Race, Heat } from '../core/model'
import type { Action } from '../core/commands'
export type Page =
  | 'Соревнования'
  | 'Новое соревнование'
  | 'Архив'
  | 'Настройки'
  | 'Участники'
  | 'Заезды'
  | 'Сетка'
  | 'Итоги'
  | 'Журнал'
export type Controls = {
  race: Race
  heats: Heat[]
  heat: Heat
  go: (page: Page) => void
  select: (id: string) => void
  save: (a: Action) => boolean
  notify: (message: string, error?: boolean) => void
  undo: () => void
}
export const pad = (n: number) => String(n).padStart(2, '0')
export const dateText = (iso: string) => iso.split('-').reverse().join('.')
