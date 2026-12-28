import type { Rider } from './core/model'
export type Signature = { name: string; png: string }
export type DocumentKind = 'list' | 'chrono' | 'start' | 'heat' | 'final'
export type Output = 'pdf' | 'xlsx' | 'print'
import type { Race, Snapshot, Entry, Summary } from './core/model'
import type { Action } from './core/commands'
export interface Bridge {
  list: () => (Summary & { created: number; revision: number })[]
  remove: (id: string, revision: number) => void
  directory: (id: string) => Rider[]
  document: (
    id: string,
    revision: number,
    kind: DocumentKind | 'book' | 'starts',
    format: Output,
    heat?: string,
    panel?: Signature[],
  ) => Promise<boolean>
  load: (id: string) => Snapshot
  create: (race: Race) => Snapshot
  change: (id: string, revision: number, a: Action) => Snapshot
  log: (id: string) => Entry[]
  restore: (id: string, revision: number, target: number) => Snapshot
  backup: (id: string) => Promise<boolean>
  recover: () => Promise<Snapshot | null>
  exportExcel: (id: string, revision: number, panel?: Signature[]) => Promise<boolean>
}
declare global {
  interface Window {
    bmx: Bridge
  }
}
