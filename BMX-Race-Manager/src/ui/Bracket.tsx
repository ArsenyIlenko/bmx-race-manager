import { formatTime } from '../core/chrono'
import { useState } from 'react'
import { ArrowRight, FileDown, Minus, Plus, Search } from 'lucide-react'
import { slots } from '../core/moto'
import { standings } from '../core/report'
import { status } from '../core/engine'
import { stages, round } from '../core/rules'
import { Tail } from './Tools'
import { State } from './Console'
import type { Controls } from './types'
export function Bracket({ race, heat, heats, select }: Controls) {
  const [zoom, scale] = useState(window.innerHeight < 810 ? 0.8 : 1)
  const [q, query] = useState('')
  const [chosen, choose] = useState(heat.id)
  const focus = heats.find((x) => x.id === chosen)!
  const search = q.trim().toLowerCase()
  const hits = search ? race.riders.filter((x) => x.bib.toLowerCase() === search) : []
  const found = hits.length
    ? hits
    : search
      ? race.riders.filter((x) => (x.name + ' ' + x.bib).toLowerCase().includes(search))
      : []
  const route = heats.filter((x) => x.riders.some((y) => found.includes(y)))
  const columns = [...new Set(heats.map(round))]
  return (
    <div className="bracket">
      <div className="row section">
        <h1>Турнирная сетка</h1>
        <div className="spacer" />
        {q && <span>Найдено участников · {found.length}</span>}
        <label className="search">
          <Search />
          <input
            placeholder="Путь по ФИО или номеру"
            type="search"
            value={q}
            onChange={(e) => query(e.target.value)}
          />
        </label>
        <button
          title="Уменьшить"
          disabled={zoom <= 0.7}
          onClick={() => scale(Math.round(zoom * 10 - 1) / 10)}
        >
          <Minus />
        </button>
        {Math.round(zoom * 100)}%
        <button
          title="Увеличить"
          disabled={zoom >= 1.5}
          onClick={() => scale(Math.round(zoom * 10 + 1) / 10)}
        >
          <Plus />
        </button>
      </div>
      <div className="mapLayout">
        <div className="scroll">
          <div
            className="map"
            style={{
              zoom,
              width: columns.length * 256 - 64,
              height: Math.max(...heats.map((h) => h.index + 1)) * 94 + 48,
            }}
          >
            {columns.map((s, i) => (
              <h3 key={s} style={{ left: i * 256 }}>
                {s}
              </h3>
            ))}
            <svg width="100%" height="100%">
              {heats.flatMap((h) =>
                h.sources.map((id) => {
                  const p = heats.find((x) => x.id === id)!
                  const x = columns.indexOf(round(h)) * 256,
                    left = columns.indexOf(round(p)) * 256 + 192,
                    y = h.index * 94 + 80,
                    source = p.index * 94 + 80
                  const hot =
                    route.includes(h) &&
                    route.includes(p) &&
                    h.riders.some((r) => found.includes(r) && p.riders.includes(r))
                  return (
                    <path
                      key={h.id + id}
                      d={`M${left} ${source} C${left + 39} ${source} ${x - 40} ${y} ${x} ${y}`}
                      fill="none"
                      stroke={
                        hot ? 'var(--ok)' : h === focus || p === focus ? 'var(--text)' : 'var(--edge)'
                      }
                      strokeWidth={hot ? 4 : 2}
                    />
                  )
                }),
              )}
            </svg>
            {heats.map((h) => (
              <button
                key={h.id}
                className={
                  'node ' + (route.includes(h) ? 'route ' : '') + (focus === h ? 'selected' : '')
                }
                style={{ left: columns.indexOf(round(h)) * 256, top: h.index * 94 + 42 }}
                onClick={() => choose(h.id)}
                onDoubleClick={() => select(h.id)}
              >
                <div className="row">
                  <b>{h.id}</b>
                  <span>{h.stage === 0 ? 'Старт' : h.range.join('–')}</span>
                  <div className="spacer" />
                  <State h={h} />
                </div>
                <small>
                  {h.sources.length && h.sources.length <= 2 ? h.sources.join(' + ') + ' · ' : ''}
                  {status(h)}
                </small>
              </button>
            ))}
          </div>
        </div>
        <aside className="panel detail">
          <h2>
            {focus.id} · {focus.range.join('–')}
          </h2>
          <p>
            {focus.stage && race.size === 64
              ? (focus.range[0] <= 32 ? 'Верхняя' : 'Нижняя') + ' сетка · '
              : ''}
            {status(focus)}
          </p>
          {focus.riders.length ? (
            <>
              {(race.version ? slots(focus) : focus.riders).map((x, i) =>
                !x ? (
                  <div className="row rider muted" key={'empty-' + i}>
                    — Свободно
                  </div>
                ) : (
                  <div key={x.id} className={'row rider ' + (found.includes(x) ? 'ok' : '')}>
                    <b>{x.bib}</b>
                    <span>{x.name}</span>
                    <div className="spacer" />
                    <strong>
                      {focus.exits?.[x.id] ?? focus.places[x.id] ?? '–'}
                      {focus.moto ? ' / Σ ' + focus.points?.[x.id] : ''}
                    </strong>
                  </div>
                ),
              )}
              <p>{focus.moto ? 'Место и сумма очков за мото.' : 'Справа указано место в заезде.'}</p>
            </>
          ) : (
            <p>
              {focus.skipped
                ? 'Нет участников. Заезд пропущен.'
                : 'Ожидаются ' + focus.sources.join(' и ') + '.'}
            </p>
          )}
          <button onClick={() => select(focus.id)}>
            Открыть заезд
            <ArrowRight />
          </button>
        </aside>
      </div>
    </div>
  )
}
export function Results({
  race,
  select,
  heats,
  notify,
  revision,
  save,
}: Controls & { revision: number }) {
  const rows = standings(race)
  const ready = rows.length === race.size
  const classic =
    race.format === 'classic' || (race.updated && race.format === 'BMX Race 64' && race.size <= 8)
  const rounds = [...new Set(heats.map(round))]
  async function download() {
    try {
      if (await window.bmx.exportExcel(race.id, revision, panelFor(race))) notify('Протокол сохранён.')
    } catch (e) {
      notify('Не удалось записать Excel. ' + (e as Error).message, true)
    }
  }
  return (
    <>
      <div className="row section">
        <h1>
          Итоговые места{' '}
          <small>
            {rows.length} / {race.size}
          </small>
        </h1>
        <div className="spacer" />
        <button className="primary" disabled={!ready} onClick={download}>
          <FileDown />
          Экспорт в Excel
        </button>
      </div>
      {race.version && <Tail race={race} heats={heats} save={save} />}
      {!ready && (
        <p>
          {race.version
            ? 'Для выгрузки нужно завершить все заезды и подтвердить спорные места.'
            : 'В таблице только подтверждённые финалы.'}
        </p>
      )}
      <div className="panel">
        <table>
          <thead>
            <tr>
              <th>Место</th>
              <th>Номер</th>
              <th>ФИО</th>
              {classic && <th>Сумма мото</th>}
              {rounds.map((s) => (
                <th key={s}>{s}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ rider, place, history }) => (
              <tr key={rider.id}>
                <td>
                  <b>{place}</b>
                </td>
                <td>{rider.bib}</td>
                <td>{rider.name}</td>
                {classic && (
                  <td>
                    {heats.find((h) => h.moto === 3 && h.points?.[rider.id])?.points?.[rider.id] ?? '—'}
                  </td>
                )}
                {rounds.map((s) => {
                  const h = history.find((x) => round(heats.find((y) => y.id === x.heat)!) === s)
                  return (
                    <td key={s}>
                      {h ? (
                        <button className="bare" onClick={() => select(h.heat)}>
                          {h.stage === -1
                            ? formatTime(heats[0].times?.[rider.id]) || h.place
                            : h.heat + ' · ' + h.place}
                        </button>
                      ) : (
                        '—'
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <div className="empty">Подтверждённых мест пока нет.</div>}
      </div>
    </>
  )
}

import { panelFor } from '../io/signatures'
