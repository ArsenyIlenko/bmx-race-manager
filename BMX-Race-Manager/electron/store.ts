import { standings } from '../src/core/report'
import type { Rider } from '../src/core/model'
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
  list(): (Summary & { created: number; revision: number })[] {
    return this.db
      .prepare(
        `SELECT info,revision, (SELECT min(revision) FROM versions WHERE id = races.id) AS created
        FROM races ORDER BY revision DESC`,
      )
      .all()
      .map((row) => ({
        ...JSON.parse(String(row.info)),
        created: Number(row.created),
        revision: Number(row.revision),
      }))
  }
  remove(id: string, revision: number) {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const deleted = this.db.prepare('DELETE FROM races WHERE id=? AND revision=?').run(id, revision)
      check(deleted.changes === 1, 'Гонка изменилась или уже удалена. Откройте архив заново.')
      this.db.prepare('DELETE FROM versions WHERE id=?').run(id)
      this.db.exec('COMMIT')
    } catch (e) {
      this.db.exec('ROLLBACK')
      throw e
    }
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
  // Источник справочника — актуальные версии гонок без демонстрационных данных.
  directory(id: string) {
    const current = this.load(id).race
    const entries = new Map<string, Rider>()
    for (const s of this.list()
      .filter((x) => x.id !== id && x.date <= current.date)
      .sort((a, b) => b.date.localeCompare(a.date))) {
      const race = this.load(s.id).race
      if (race.demo || race.riders.some((x) => x.id.startsWith('demo-'))) continue
      const same = race.category.trim().toLowerCase() === current.category.trim().toLowerCase()
      const rows = same && s.started && s.done === s.total ? standings(race) : []
      const ranks = new Map(rows.length === race.size ? rows.map((x) => [x.rider.id, x.place]) : [])
      for (const x of race.riders) {
        const key = x.name.trim().toLowerCase() + '|' + x.bib.toUpperCase()
        const previous = ranks.get(x.id)
        const found = entries.get(key)
        if (!found) entries.set(key, { ...x, rating: previous ?? null, previous })
        else if (!current.updated && !found.previous && previous) {
          found.previous = previous
          found.rating = previous
        }
      }
    }
    return [...entries.values()]
  }
  create(race: Race) {
    if (race.version === 2) {
      const peers = this.list().filter((x) => x.eventId === race.eventId)
      check(
        !peers.some((x) => x.category.trim().toLowerCase() === race.category.trim().toLowerCase()),
        'Такая категория уже есть.',
      )
    }
    return this.commit(race.id, 0, () => [race, 'Создание соревнования'])
  }
  change(id: string, revision: number, a: Action) {
    return this.commit(id, revision, () => {
      const current = this.load(id).race
      const [next, label] = change(current, a)
      return [next, (current.judge ? current.judge + ' · ' : '') + label]
    })
  }
  restore(id: string, revision: number, target: number) {
    return this.commit(id, revision, () => {
      const current = this.load(id).race
      const previous = this.load(id, target).race
      if (current.version) {
        check(
          !current.exitOrder &&
            Object.entries(current.results).every(
              ([key, v]) => !v.confirmed || JSON.stringify(previous.results[key]) === JSON.stringify(v),
            ),
          'Подтверждённые результаты защищены от отмены.',
        )
      }
      return [previous, (current.judge ? current.judge + ' · ' : '') + 'Восстановлена версия ' + target]
    })
  }
  close() {
    this.db.close()
  }
}
