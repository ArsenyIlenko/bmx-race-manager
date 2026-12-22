import { useEffect, useRef, useState } from 'react'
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
import { dependents, status } from '../core/engine'
import type { Rider, Heat } from '../core/model'
import { stages } from '../core/rules'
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
  const field = useRef<HTMLInputElement>(null)
  const pos = heats.indexOf(h)
  const same = heats.filter((x) => x.stage === h.stage)
  const done = heats.filter((x) => x.confirmed).length
  const busy = Object.values(h.places)
  const available = h.riders.map((_, i) => i + 1).filter((n) => !busy.includes(n))
  const writable = h.allowed && !h.confirmed
  const next =
    heats.slice(pos + 1).find((x) => x.allowed && !x.confirmed) ??
    heats.find((x) => x.allowed && !x.confirmed && x !== h)
  const complete = writable && !available.length
  function focusEmpty() {
    if (mode === 0) refs.current[h.riders.findIndex((x) => !h.places[x.id])]?.focus()
    if (mode === 1) field.current?.focus()
  }
  useEffect(() => {
    setBib('')
    focusEmpty()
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
    return save({ type: 'enter', heat: h.id, rider: x.id, place })
  }
  function pick(x: Rider) {
    if (h.places[x.id]) {
      notify('Номер ' + x.bib + ' уже отмечен. Для снятия места откройте «По местам».', true)
      return false
    }
    return enter(x, available[0])
  }
  function confirmResult() {
    if (!complete || !save({ type: 'confirm', heat: h.id })) return
    const remaining = heats.filter((x) => x !== h && !x.confirmed)
    if (next) select(next.id)
    else if (remaining.length) select(remaining[0].id)
    else if (heats.some((x) => x.stage === 3)) go('Итоги')
    else notify('Стартовый этап завершён. Дальнейшие правила для неполной сетки уточняются.')
  }
  function fix() {
    const deps = dependents(heats, h.id)
    const filled = deps.filter((d) => race.results[d.id])
    const text = [
      'Открыть ' + h.id + ' для исправления? Его места останутся в черновике.',
      deps.length ? 'Зависимые заезды будут пересчитаны: ' + deps.map((d) => d.id).join(', ') + '.' : '',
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
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (e.repeat) return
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
      ? 'Стартовый этап'
      : (h.stage === 3 ? 'Финал' : h.stage === 2 ? 'Полуфинал' : 'Четвертьфинал') +
        ' • места ' +
        h.range.join('–')
  return (
    <div className="console">
      <section className="live">
        <div className="heading row">
          <h1>Заезд {pad(h.index + 1)}</h1>
          <div>
            <h3>{description}</h3>
            <span className={h.confirmed ? 'ok' : 'muted'}>
              {status(h)}
              {h.sources.length ? '  /  ' + h.sources.join(' + ') : ''}
            </span>
          </div>
          <div className="spacer" />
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
              {busy.length} из {h.riders.length} мест
            </strong>
          )}
        </div>
        {h.ready ? (
          <div className="races panel">
            <div className="lane captions">
              <span title="Очерёдность выбора дорожки">Выбор</span>
              <span>Номер</span>
              <span>Спортсмен</span>
              <span>Рейтинг</span>
              <span>Место</span>
            </div>
            {h.riders.map((x, i) => {
              const place = h.places[x.id]
              const clickable = mode === 2 && writable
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
                  <span>{pad(i + 1)}</span>
                  <b className={'number ' + (x.bib.length > 6 ? 'long' : '')}>{x.bib}</b>
                  <strong title={x.name}>{x.name}</strong>
                  <span>{x.rating ?? '—'}</span>
                  {mode === 0 && writable ? (
                    <input
                      ref={(el) => {
                        refs.current[i] = el
                      }}
                      value={place ?? ''}
                      aria-label={'Место № ' + x.bib}
                      placeholder="–"
                      inputMode="numeric"
                      autoComplete="off"
                      onFocus={(e) => e.target.select()}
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
                          const j = order.find((k) => k !== i && !h.places[h.riders[k].id])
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
              <button onClick={fix}>
                <Pencil />
                Исправить
              </button>
              {next ? (
                <button className="primary" onClick={() => select(next.id)}>
                  К заезду {next.id}
                  <ArrowRight />
                </button>
              ) : (
                h.stage === 3 && <button onClick={() => go('Итоги')}>Итоги</button>
              )}
            </>
          ) : writable ? (
            <button className="primary" disabled={!complete} onClick={confirmResult}>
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
          value={h.stage}
          onChange={(e) => select(heats.find((x) => x.stage === +e.target.value)!.id)}
        >
          {stages.map(
            (s, i) =>
              heats.some((x) => x.stage === i) && (
                <option key={i} value={i}>
                  {s}
                </option>
              ),
          )}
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
                {x.stage === 0 ? 'Заезд ' + (x.index + 1) : 'Места ' + x.range.join('–')}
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
