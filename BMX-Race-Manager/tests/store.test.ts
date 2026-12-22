import { it, expect } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Store } from '../electron/store'
import { demo } from '../src/core/demo'
it('Повторное открытие, откат транзакции, конфликт и восстановление', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bmx-test-'))
  const file = join(dir, 'test.sqlite')
  let db = new Store(file)
  try {
    const r = demo()
    const v = db.create(r)
    const updated = db.change(r.id, v.revision, { type: 'enter', heat: 'С1', rider: 'demo-0', place: 1 })
    expect(() => db.change(r.id, v.revision, { type: 'start' })).toThrow()
    expect(() =>
      db.change(r.id, updated.revision, { type: 'enter', heat: 'С1', rider: 'demo-8', place: 1 }),
    ).toThrow()
    db.close()
    db = new Store(file)
    expect(db.load(r.id)).toEqual(updated)
    expect(db.log(r.id)).toHaveLength(2)
    expect(db.restore(r.id, updated.revision, v.revision).race).toEqual(r)
    expect(db.load(r.id, updated.revision)).toEqual(updated)
  } finally {
    db.close()
    rmSync(dir, { recursive: true })
  }
})
