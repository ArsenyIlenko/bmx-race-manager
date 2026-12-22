import { DatabaseSync } from 'node:sqlite'
import { grid } from '../src/core/engine'
import { change, summary, type Action } from '../src/core/commands'
import { check, type Race, type Snapshot, type Entry, type Summary } from '../src/core/model'

export class Store {
  db: DatabaseSync
  constructor(path: string) {
    this.db = new DatabaseSync(path)
    this.db.exec(`PRAGMA journal_mode=WAL;
 PRAGMA synchronous=FULL;
 CREATE TABLE IF NOT EXISTS versions (
 revision INTEGER PRIMARY KEY, id TEXT NOT NULL, time TEXT NOT NULL,
 label TEXT NOT NULL, data TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS by_race ON versions(id,revision);
 CREATE TABLE IF NOT EXISTS races (id TEXT PRIMARY KEY,revision INTEGER NOT NULL, info TEXT NOT NULL);`)
  }
  list(): Summary[] {
    return this.db
      .prepare('SELECT info FROM races ORDER BY revision DESC')
      .all()
      .map((row) => JSON.parse(String(row.info)))
  }
  load(id: string, revision?: number): Snapshot {
    const row =
      revision === undefined
        ? this.db
            .prepare('SELECT revision,data FROM versions WHERE id=? ORDER BY revision DESC LIMIT 1')
            .get(id)
        : this.db
            .prepare('SELECT revision,data FROM versions WHERE id=? AND revision=?')
            .get(id, revision)
    check(row, 'Нет такой версии гонки.')
    const race = JSON.parse(String(row.data)) as Race
    grid(race)
    return { race, revision: Number(row.revision) }
  }
  log(id: string) {
    return this.db
      .prepare('SELECT revision,time,label FROM versions WHERE id=? ORDER BY revision DESC')
      .all(id) as unknown as Entry[]
  }
  private commit(id: string, expected: number, make: () => [Race, string]) {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const current = this.db.prepare('SELECT revision FROM races WHERE id=?').get(id)
      check((current?.revision ?? 0) === expected, 'Данные уже изменились. Откройте гонку заново.')
      const [race, label] = make()
      const info = summary(race)
      const data = JSON.stringify(race)
      check(data.length < 250000, 'Слишком большой объём данных.')
      const revision = Number(
        this.db
          .prepare('INSERT INTO versions(id,time,label,data) VALUES(?,?,?,?)')
          .run(id, new Date().toISOString(), label, data).lastInsertRowid,
      )
      this.db
        .prepare('INSERT OR REPLACE INTO races VALUES(?,?,?)')
        .run(id, revision, JSON.stringify(info))
      this.db.exec('COMMIT')
      return { race, revision }
    } catch (e) {
      this.db.exec('ROLLBACK')
      throw e
    }
  }
  create(race: Race) {
    return this.commit(race.id, 0, () => [race, 'Создание соревнования'])
  }
  change(id: string, revision: number, a: Action) {
    return this.commit(id, revision, () => change(this.load(id).race, a))
  }
  restore(id: string, revision: number, target: number) {
    return this.commit(id, revision, () => [
      this.load(id, target).race,
      'Восстановлена версия ' + target,
    ])
  }
  close() {
    this.db.close()
  }
}
