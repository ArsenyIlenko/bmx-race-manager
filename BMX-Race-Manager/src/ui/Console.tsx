import { useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Flag,
  Hash,
  Keyboard,
  LockKeyhole,
  MousePointer2,
  Pencil,
  Undo2,
} from 'lucide-react'
import { canCorrect, grid, dependents, status } from '../core/engine'
import type { Rider, Heat } from '../core/model'
import { round, classicLanes } from '../core/rules'
import { finished, complete as validFinish, finishers, slots } from '../core/moto'
import { confirmHeat } from '../core/engine'
import type { Exit } from '../core/model'
import { pad, type Controls } from './types'

const modes = [
  ['По местам', Keyboard],
  ['По номерам', Hash],
  ['Нажатием', MousePointer2],
] as const
export function Console({ race, heat: h, heats, save, select, go, notify, undo }: Controls) {
  const [mode, setMode] = useState(0)
  const [bib, setBib] = useState('')
  const refs = useRef<(HTMLInputElement | null)[]>([])
  const correction = useRef<HTMLDialogElement>(null)
  const [pending, setPending] = useState<{
    rider: Rider
    place: number | null
  }>()
  const field = useRef<HTMLInputElement>(null)
  const pos = heats.indexOf(h)
  const origin =
    race.format === 'classic' && h.moto
      ? heats.find((m) => m.moto === 1 && m.index === h.index)
      : undefined
  const same = heats.filter((x) => round(x) === round(h))
  const rounds = Array.from(new Set(heats.map(round)))
  const done = heats.filter(finished).length
  const busy = Object.values(h.places)
  const available = finishers(h)
    .map((_, i) => i + 1)
    .filter((n) => !busy.includes(n))
  const writable = h.allowed && !h.confirmed
  const next =
    heats.slice(pos + 1).find((x) => x.allowed && !x.confirmed) ??
    heats.find((x) => x.allowed && !x.confirmed && x !== h)
  const complete = writable && validFinish(h)
  function focusEmpty() {
    if (mode === 0)
      refs.current[h.riders.findIndex((x) => !h.places[x.id] && !h.exits?.[x.id])]?.focus()
    if (mode === 1) field.current?.focus()
  }
  const last = useRef({ heat: '', mode: -1, index: -1 })
  useLayoutEffect(() => {
    if (last.current.heat !== h.id || last.current.mode !== mode) {
      last.current = { heat: h.id, mode, index: -1 }
      setBib('')
    }
    const previous = refs.current[last.current.index]
    if (mode === 0 && previous) previous.focus()
    else focusEmpty()
  }, [h.id, mode, writable])
  function enter(x: Rider, place: number | null) {
    if (place !== null && busy.includes(place) && h.places[x.id] !== place) {
      const owner = h.riders.find((t) => h.places[t.id] === place)
      notify('Место ' + place + ' уже у № ' + owner?.bib + '. Сначала очистите его поле.', true)
      return false
    }
    if (place !== null && (!Number.isInteger(place) || place < 1 || place > h.riders.length)) {
      notify('Введите место от 1 до ' + h.riders.length + '.', true)
      return false
    }
    if (race.version && h.places[x.id] && h.places[x.id] !== place) {
      setPending({ rider: x, place })
      correction.current?.showModal()
      return false
    }
    return save({ type: 'enter', heat: h.id, rider: x.id, place })
  }
  function pick(x: Rider) {
    if (h.exits?.[x.id] || !available.length) return false
    if (h.places[x.id]) {
      notify('Номер ' + x.bib + ' уже отмечен. Для снятия места откройте «По местам».', true)
      return false
    }
    return enter(x, available[0])
  }
  function confirmResult() {
    if (!complete) {
      if (writable) notify('Заполните все места подряд с первого, без пропусков.', true)
      return
    }
    if (!save({ type: 'confirm', heat: h.id })) return
    const list = grid(confirmHeat(race, h.id)).filter((x) => !x.times)
    const target = [...list.slice(pos + 1), ...list.slice(0, pos)].find(
      (x) => x.allowed && !x.confirmed,
    )
    if (target) select(target.id)
    else if (race.version || list.some((x) => x.stage === 3)) go('Итоги')
    else notify('Стартовый этап завершён.')
  }
  function fix() {
    const deps = dependents(heats, h.id)
    const filled = deps.filter((d) => race.results[d.id])
    const text = [
      'Открыть ' + h.id + ' для исправления? Его места останутся в черновике.',
      deps.length
        ? 'Зависимые заезды будут пересчитаны: ' + deps.map((d) => d.id).join(', ') + '.'
        : '',
      filled.length
        ? 'ВНИМАНИЕ! Будут сняты результаты и черновики: ' +
          filled.map((d) => d.id).join(', ') +
          '. Копия останется в журнале.'
        : '',
    ]
      .filter(Boolean)
      .join('\n\n')
    if (confirm(text)) save({ type: 'reopen', heat: h.id, approved: true })
  }
  useLayoutEffect(() => {
    function keys(e: KeyboardEvent) {
      if (e.repeat || document.querySelector('dialog[open]')) return
      if (e.ctrlKey && e.key === 'Enter') {
        e.preventDefault()
        confirmResult()
      } else if (e.altKey && e.key === 'ArrowRight' && heats[pos + 1]) select(heats[pos + 1].id)
      else if (e.altKey && e.key === 'ArrowLeft' && pos > 0) select(heats[pos - 1].id)
      else if (e.ctrlKey && e.code === 'KeyZ') {
        e.preventDefault()
        undo()
      } else if (e.key === 'Escape') focusEmpty()
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  })
  const description =
    h.stage === 0
      ? h.moto
        ? (race.format === 'classic' ? 'Классик · Мото ' : '1/8 финала · Мото ') + h.moto + ' из 3'
        : 'Стартовый этап'
      : (h.stage === 3 ? 'Финал' : h.stage === 2 ? 'Полуфинал' : 'Четвертьфинал') +
        ' • места ' +
        h.range.join('–')
  return (
    <div className="console">
      <dialog ref={correction} onClose={() => setPending(undefined)}>
        {pending && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const reason = String(new FormData(e.currentTarget).get('reason') ?? '').trim()
              if (!reason) return
              if (
                save({
                  type: 'enter',
                  heat: h.id,
                  rider: pending.rider.id,
                  place: pending.place,
                  reason,
                })
              ) {
                correction.current?.close()
                refs.current[h.riders.indexOf(pending.rider)]?.focus()
              }
            }}
          >
            <h2>Исправление результата</h2>
            <p>
              № {pending.rider.bib} · {pending.rider.name} · место {h.places[pending.rider.id]} →{' '}
              {pending.place ?? 'снять'}
            </p>
            <label>
              Причина исправления
              <input name="reason" required autoFocus maxLength={150} pattern=".*\S.*" />
            </label>
            <div className="row">
              <button type="button" onClick={() => correction.current?.close()}>
                Отмена
              </button>
              <button className="primary">Применить исправление</button>
            </div>
          </form>
        )}
      </dialog>
      <section className="live">
        <div className="heading row">
          <h1>Заезд {pad(h.index + 1)}</h1>
          <div>
            <h3>{description}</h3>
            <span className={h.confirmed ? 'ok' : 'muted'}>
              {status(h)}
              {h.tied ? (h.tieOrder ? ' · решение судьи' : ' · при равенстве решает мото 3') : ''}
              {h.sources.length && h.sources.length <= 2 ? '  /  ' + h.sources.join(' + ') : ''}
            </span>
          </div>
          <div className="spacer" />
          {race.qualification && <button onClick={() => select('Х')}>Хроно</button>}
          <button
            title="Предыдущий заезд (Alt + ←)"
            disabled={!pos}
            onClick={() => select(heats[pos - 1].id)}
          >
            <ChevronLeft />
          </button>
          <button
            title="Следующий заезд (Alt + →)"
            disabled={!heats[pos + 1]}
            onClick={() => select(heats[pos + 1].id)}
          >
            <ChevronRight />
          </button>
        </div>
        <div className="row modebar">
          <div className="switch">
            {modes.map(([text, Icon], i) => (
              <button key={i} className={mode === i ? 'chosen' : ''} onClick={() => setMode(i)}>
                <Icon />
                {text}
              </button>
            ))}
          </div>
          <div className="spacer" />
          {mode === 1 && writable ? (
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault()
                const x = h.riders.find((t) => t.bib.toUpperCase() === bib.trim().toUpperCase())
                if (!x) notify('Такого номера в заезде нет.', true)
                else if (pick(x)) setBib('')
                field.current?.select()
              }}
            >
              <input
                ref={field}
                aria-label="Финишный номер"
                placeholder="Номер + Enter"
                value={bib}
                onChange={(e) => setBib(e.target.value)}
              />
              <button disabled={!bib.trim()}>Внести</button>
            </form>
          ) : (
            <strong>
              {busy.length + Object.keys(h.exits ?? {}).length} из {h.riders.length} результатов
            </strong>
          )}
        </div>
        {h.skipped ? (
          <div className="empty panel">Все места пусты. Заезд не проводится.</div>
        ) : h.ready ? (
          <div className={race.version ? 'races panel v2' : 'races panel'}>
            <div className="lane captions">
              <span>{origin ? 'Дорожка' : 'Выбор'}</span>
              <span>Номер</span>
              <span>Спортсмен</span>
              <span>{h.moto === 3 ? 'Очки / итог' : h.moto ? 'Σ очков' : 'Рейтинг'}</span>
              {race.version && <span>Статус</span>}
              <span>{h.moto ? 'Финиш' : 'Место'}</span>
            </div>
            {(race.version ? slots(h) : h.riders).map((x, i) => {
              if (!x)
                return (
                  <div key={'empty-' + i} className="lane vacancy">
                    <span>{origin ? '—' : pad(i + 1)}</span>
                    <span>—</span>
                    <span>Свободно</span>
                  </div>
                )
              const place = h.places[x.id]
              const clickable = mode === 2 && writable && !h.exits?.[x.id]
              return (
                <div
                  key={x.id}
                  className={'lane racer ' + (place ? 'filled ' : '') + (clickable ? 'clickable' : '')}
                  role={clickable ? 'button' : undefined}
                  tabIndex={clickable ? 0 : undefined}
                  onClick={() => clickable && pick(x)}
                  onKeyDown={(e) => {
                    if (clickable && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault()
                      pick(x)
                    }
                  }}
                >
                  <span>
                    {origin ? classicLanes[origin.riders.indexOf(x)][h.moto! - 1] : pad(i + 1)}
                  </span>
                  <b className={'number ' + (x.bib.length > 6 ? 'long' : '')}>{x.bib}</b>
                  <strong title={x.name}>{x.name}</strong>
                  <span>
                    {h.moto ? (h.points?.[x.id] ?? '—') : (x.rating ?? '—')}
                    {h.moto === 3 && !h.exits?.[x.id] && h.ranking && (
                      <b>{' / ' + (h.ranking.indexOf(x) + 1)}</b>
                    )}
                  </span>
                  {race.version && (
                    <select
                      aria-label={'Статус № ' + x.bib}
                      disabled={!writable}
                      value={h.exits?.[x.id] ?? ''}
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => e.stopPropagation()}
                      onChange={(e) => {
                        const value = (e.target.value || null) as Exit | null
                        if (place) {
                          notify('Сначала очистите место у № ' + x.bib + '.', true)
                          return
                        }
                        if (
                          confirm(
                            value
                              ? '№ ' +
                                  x.bib +
                                  ' · ' +
                                  value +
                                  (race.updated && h.moto && value !== 'DSQ'
                                    ? '. Штраф за мото — ' +
                                      (h.riders.length + 2) +
                                      ' очков. Продолжить?'
                                    : '. После подтверждения спортсмен завершит заезд. Продолжить?')
                              : 'Снять статус?',
                          )
                        )
                          save({
                            type: 'exit',
                            heat: h.id,
                            rider: x.id,
                            value,
                            reason:
                              value === 'DNF'
                                ? 'Сход или травма'
                                : value === 'DNS'
                                  ? 'Невыход на старт'
                                  : value === 'REL'
                                    ? 'Понижение места'
                                    : value === 'DSQ'
                                      ? 'Дисквалификация'
                                      : 'Исправление до подтверждения',
                          })
                      }}
                    >
                      <option value="">В гонке</option>
                      <option>DNS</option>
                      <option>DNF</option>
                      <option>DSQ</option>
                      {race.updated && h.stage === 3 && <option>REL</option>}
                    </select>
                  )}
                  {mode === 0 && writable && !h.exits?.[x.id] ? (
                    <input
                      ref={(el) => {
                        refs.current[i] = el
                      }}
                      value={place ?? ''}
                      aria-label={'Место № ' + x.bib}
                      placeholder="–"
                      inputMode="numeric"
                      autoComplete="off"
                      onFocus={(e) => {
                        last.current.index = i
                        e.target.select()
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'Enter') {
                          e.preventDefault()
                          refs.current[i + (e.key === 'ArrowUp' ? -1 : 1)]?.focus()
                        }
                      }}
                      onChange={(e) => {
                        const v = e.target.value
                        if (!v) {
                          enter(x, null)
                          return
                        }
                        if (!/^[1-8]$/.test(v)) {
                          notify('Введите одну цифру места.', true)
                          e.target.select()
                          return
                        }
                        if (enter(x, +v)) {
                          const order = h.riders.map((_, j) => (i + 1 + j) % h.riders.length)
                          const j = order.find(
                            (k) => k !== i && !h.places[h.riders[k].id] && !h.exits?.[h.riders[k].id],
                          )
                          if (j !== undefined) refs.current[j]?.focus()
                          else e.target.select()
                        } else e.target.select()
                      }}
                    />
                  ) : (
                    <b className="place">{place ?? '–'}</b>
                  )}
                </div>
              )
            })}
          </div>
        ) : (
          <div className="empty panel">
            <Clock3 />
            Нужны результаты заездов {h.sources.join(' и ')}.
          </div>
        )}
        <div className="row controls">
          <button className="bare" onClick={undo} title="Ctrl + Z">
            <Undo2 />
            Отменить действие
          </button>
          <div className="spacer" />
          {h.confirmed ? (
            <>
              {(!race.version || canCorrect(race, h, heats)) && (
                <button onClick={fix}>
                  <Pencil />
                  Исправить
                </button>
              )}
              {next ? (
                <button className="primary" onClick={() => select(next.id)}>
                  К заезду {next.id}
                  <ArrowRight />
                </button>
              ) : (
                (race.version || h.stage === 3) && <button onClick={() => go('Итоги')}>Итоги</button>
              )}
            </>
          ) : writable ? (
            <button
              className="primary"
              title={
                race.updated
                  ? 'Правки доступны до начала следующего этапа.'
                  : race.version
                    ? 'После подтверждения результат закрывается для правок.'
                    : ''
              }
              disabled={!complete}
              onClick={() => confirmResult()}
            >
              <Check />
              Подтвердить результат <kbd>Ctrl ↵</kbd>
            </button>
          ) : (
            <span className="inline">
              <LockKeyhole />
              Дождитесь завершения предыдущего этапа
            </span>
          )}
        </div>
      </section>
      <aside className="panel queue">
        <div className="row">
          <h2>Ход гонки</h2>
          <div className="spacer" />
          <b>
            {done} / {heats.length}
          </b>
        </div>
        <div className="progress">
          {heats.map((x) => (
            <i key={x.id} className={x.confirmed ? 'done' : x === h ? 'now' : ''} />
          ))}
        </div>
        <select
          aria-label="Этап"
          value={round(h)}
          onChange={(e) => select(heats.find((x) => round(x) === e.target.value)!.id)}
        >
          {rounds.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <div className="queueList">
          {same.map((x) => (
            <button
              key={x.id}
              className={'queueItem ' + (h === x ? 'selected' : '')}
              onClick={() => select(x.id)}
            >
              <b>{pad(x.index + 1)}</b>
              <span>
                {x.stage === 0 || !x.sources.length
                  ? 'Заезд ' + (x.index + 1)
                  : 'Места ' + x.range.join('–')}
                <small>{status(x)}</small>
              </span>
              <div className="spacer" />
              <State h={x} />
            </button>
          ))}
        </div>
        <button className="bare" onClick={() => go('Сетка')}>
          Открыть всю сетку
          <ArrowRight />
        </button>
      </aside>
    </div>
  )
}
export function State({ h }: { h: Heat }) {
  return h.confirmed ? (
    <CheckCircle2 className="ok" />
  ) : !h.ready ? (
    <Clock3 />
  ) : h.allowed ? (
    <Flag />
  ) : (
    <LockKeyhole />
  )
}
