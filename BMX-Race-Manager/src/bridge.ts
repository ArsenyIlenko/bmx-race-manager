import type { Race, Snapshot, Entry, Summary } from './core/model'
import type { Action } from './core/commands'
export interface Bridge {
  list: () => Summary[]
  load: (id: string) => Snapshot
  create: (race: Race) => Snapshot
  change: (id: string, revision: number, a: Action) => Snapshot
  log: (id: string) => Entry[]
  restore: (id: string, revision: number, target: number) => Snapshot
  backup: (id: string) => Promise<boolean>
  recover: () => Promise<Snapshot | null>
  exportExcel: (id: string, revision: number) => Promise<boolean>
}
declare global {
  interface Window {
    bmx: Bridge
  }
}
