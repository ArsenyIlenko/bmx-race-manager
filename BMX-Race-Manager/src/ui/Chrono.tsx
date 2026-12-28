import { useState } from 'react'
import { canCorrect } from '../core/engine'
import { formatTime, parseTime } from '../core/chrono'
import type { Exit } from '../core/model'
import { Resolution } from './Tools'
import type { Controls } from './types'

export function Chrono({ race, heat: h, heats, save, select, go }: Controls) {
  const [draft, setDraft] = useState<Record<string, string>>({})
  const times = h.times!
  const ranking = h.ranking!
  const done = ranking.length + Object.keys(h.exits ?? {}).length
  const tied = new Set(Object.values(times)).size < ranking.length
  const invalidDraft = Object.values(draft).some((value) => value.trim() && !parseTime(value))
  const title = race.qualification ? 'Хроно-квалификация' : 'Хроно-гонка'
  const finish = (order: string[], reason = '') => {
    if (!confirm('Подтвердить время и порядок?')) return false
    if (!save({ type: 'finishChrono', order, reason })) return false
    if (race.qualification && ranking.length) select('М1.1')
    else go('Итоги')
    return true
  }
  function record(id: string, status?: Exit) {
    const value = draft[id]?.trim()
    const ms = !status && value ? parseTime(value) : null
    if (!status && ((value === undefined && !h.exits?.[id]) || (value && !ms))) return
    if (
      (ms !== (times[id] ?? null) || status !== h.exits?.[id]) &&
      !save({ type: 'time', rider: id, ms, status })
    )
      return
    setDraft((old) => {
      const next = { ...old }
      delete next[id]
      return next
    })
  }
  const next = heats.find((x) => !x.times && x.allowed && !x.confirmed)
  return (
    <>
      <div className="row section chronoBar">
        <h1>
          {title}{' '}
          <small>
            {done} / {race.size}
          </small>
        </h1>
        <div className="spacer" />
        {invalidDraft && <span className="warn">Исправьте время в отмеченных строках</span>}
        {canCorrect(race, h, heats) && (
          <button
            onClick={() => {
              if (confirm('Открыть время для исправления?'))
                save({ type: 'reopen', heat: h.id, approved: true })
            }}
          >
            Исправить
          </button>
        )}
        {h.confirmed ? (
          <button className="primary" onClick={() => (next ? select(next.id) : go('Итоги'))}>
            {next ? 'К заездам' : 'Итоги'}
          </button>
        ) : done === race.size && tied && !Object.keys(draft).length ? (
          <Resolution
            key={JSON.stringify(times)}
            list={ranking}
            description="При равном времени выше стартовавший раньше. Судья может изменить порядок при полном совпадении времени."
            canSwap={(a, b) => times[a.id] === times[b.id]}
            badge={(x) => formatTime(times[x.id])}
            apply={finish}
          />
        ) : (
          <button
            className="primary"
            disabled={done !== race.size || !!Object.keys(draft).length}
            onClick={() => finish(ranking.map((x) => x.id))}
          >
            {race.qualification ? 'Подтвердить и сформировать сетку' : 'Подтвердить время'}
          </button>
        )}
      </div>
      {!h.confirmed && (
        <p>
          Один круг. Введите секунды (42,315) или минуты и секунды (1:02,315). Enter сохраняет время и
          переводит к следующему гонщику.
          {tied && (
            <strong className="warn">
              {' '}
              Есть равное время. После ввода всех результатов уточните порядок.
            </strong>
          )}
        </p>
      )}
      <div className="panel chrono">
        <table>
          <thead>
            <tr>
              <th>Старт</th>
              <th>Номер</th>
              <th>Спортсмен</th>
              <th>Время круга</th>
              <th>Статус</th>
              <th>Место</th>
            </tr>
          </thead>
          <tbody>
            {h.riders.map((x, i) => {
              const status = h.exits?.[x.id]
              const value = draft[x.id] ?? formatTime(times[x.id])
              const invalid = !!value.trim() && !parseTime(value)
              return (
                <tr key={x.id}>
                  <td>{i + 1}</td>
                  <td>
                    <strong>{x.bib}</strong>
                  </td>
                  <td>{x.name}</td>
                  <td>
                    {h.confirmed ? (
                      value || '—'
                    ) : (
                      <>
                        <input
                          aria-label={'Время № ' + x.bib}
                          placeholder="0:00,000"
                          disabled={!!status}
                          value={value}
                          maxLength={12}
                          aria-invalid={invalid}
                          onChange={(e) => setDraft({ ...draft, [x.id]: e.target.value })}
                          onBlur={() => record(x.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault()
                              if (invalid) return
                              const el = e.currentTarget
                              const inputs = Array.from(
                                el
                                  .closest('table')!
                                  .querySelectorAll<HTMLInputElement>('input:enabled'),
                              )
                              const next = inputs[inputs.indexOf(el) + 1]
                              if (next) next.focus()
                              else el.blur()
                            }
                          }}
                        />
                        {invalid && <small className="warn"> Проверьте время</small>}
                      </>
                    )}
                  </td>
                  <td>
                    {h.confirmed ? (
                      (status ?? 'Финиш')
                    ) : (
                      <select
                        value={status ?? ''}
                        aria-label={'Статус № ' + x.bib}
                        onChange={(e) => {
                          const code = e.target.value as Exit
                          if (code && !confirm('№ ' + x.bib + ' · ' + code + '? Время будет снято.'))
                            return
                          record(x.id, code || undefined)
                        }}
                      >
                        <option value="">В гонке</option>
                        <option>DNS</option>
                        <option>DNF</option>
                        <option>DSQ</option>
                      </select>
                    )}
                  </td>
                  <td>
                    <b>{h.places[x.id] ?? '—'}</b>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </>
  )
}
