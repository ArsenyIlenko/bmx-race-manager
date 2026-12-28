import { useEffect, useState, useRef, type ReactNode } from 'react'
import { panels, panelFor, readPanel } from '../io/signatures'
import { FileText, Users, Plus, Printer, X, ArrowRightLeft } from 'lucide-react'
import type { DocumentKind, Output } from '../bridge'
import type { Race, Rider, Heat } from '../core/model'
import { formats, headingFields, type Heading } from '../core/model'
import { newRace } from '../core/demo'
import { lineups, dropped, finished } from '../core/moto'
import { standings } from '../core/report'
import type { Controls } from './types'
export function Popup({
  button,
  title,
  children,
}: {
  button: ReactNode
  title: string
  children: (close: () => void) => ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [visible, set] = useState(false)
  const close = () => ref.current?.close()
  return (
    <>
      <button
        type="button"
        onClick={() => {
          set(true)
          ref.current?.showModal()
        }}
      >
        {button}
      </button>
      <dialog ref={ref} onClose={() => set(false)}>
        <div className="row">
          <h2>{title}</h2>
          <div className="spacer" />
          <button className="bare" onClick={close} title="Закрыть">
            <X />
          </button>
        </div>
        {visible && children(close)}
      </dialog>
    </>
  )
}
type Choice = Pick<Race, 'format' | 'qualification'>
export function RaceType({ value, onChange }: { value: Choice; onChange: (choice: Choice) => void }) {
  return (
    <>
      <label>
        Тип гонки
        <select
          value={value.format}
          onChange={(e) =>
            onChange({ format: e.target.value as Race['format'], qualification: undefined })
          }
        >
          {Object.entries(formats).map(([v, label]) => (
            <option key={v} value={v}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {value.format === 'classic' && (
        <label>
          Нужна хроно-квалификация?
          <select
            required
            value={value.qualification === undefined ? '' : String(value.qualification)}
            onChange={(e) => onChange({ format: 'classic', qualification: e.target.value === 'true' })}
          >
            <option value="" disabled>
              Выберите способ посева
            </option>
            <option value="false">Нет, по рейтингу прошлой гонки</option>
            <option value="true">Да, по времени круга</option>
          </select>
        </label>
      )}
    </>
  )
}
export function Categories({
  race: r,
  load,
  create,
}: {
  race: Race
  load: (id: string) => void
  create: (r: Race) => void
}) {
  const [choice, choose] = useState<Choice>({ format: r.format })
  const [category, set] = useState('')
  const peers = window.bmx
    .list()
    .filter((x) => x.eventId === r.eventId)
    .sort((a, b) => a.created - b.created)
  const active = peers.findIndex((p) => p.id === r.id)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current
      ?.querySelector('[aria-selected=true]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [r.id])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (!e.ctrlKey || e.altKey || e.metaKey || document.querySelector('dialog[open]')) return
      const target =
        e.key === 'Tab'
          ? (active + (e.shiftKey ? -1 : 1) + peers.length) % peers.length
          : /^Digit[1-9]$/.test(e.code)
            ? Number(e.code.slice(-1)) - 1
            : -1
      if (!peers[target]) return
      e.preventDefault()
      load(peers[target].id)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  return (
    <section className="categoryBar">
      <div ref={ref} className="categoryTabs" role="tablist" aria-label="Возрастные категории">
        {peers.map((p, i) => (
          <button
            key={p.id}
            id={'tab-' + p.id}
            role="tab"
            aria-selected={r.id === p.id}
            aria-controls={r.id === p.id ? 'panel-' + p.id : undefined}
            tabIndex={p.id === r.id ? 0 : -1}
            title={p.category + (i < 9 ? ' · Ctrl+' + (i + 1) : '')}
            onClick={() => load(p.id)}
            onKeyDown={(e) => {
              if (e.ctrlKey || e.altKey) return
              const j =
                e.key === 'ArrowRight'
                  ? (i + 1) % peers.length
                  : e.key === 'ArrowLeft'
                    ? (i - 1 + peers.length) % peers.length
                    : e.key === 'Home'
                      ? 0
                      : e.key === 'End'
                        ? peers.length - 1
                        : -1
              if (j < 0) return
              e.preventDefault()
              load(peers[j].id)
              document.getElementById('tab-' + peers[j].id)?.focus()
            }}
          >
            <span className="tabIndex">{i + 1}</span>
            <strong>{p.category}</strong>
            <small>{p.started ? p.done + '/' + p.total : p.count + ' уч.'}</small>
          </button>
        ))}
      </div>
      <Popup
        title="Новая возрастная категория"
        button={
          <>
            <Plus />
            Категория
          </>
        }
      >
        {(close) => (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              close()
              create({
                ...newRace(),
                ...choice,
                eventId: r.eventId,
                judge: r.judge,
                heading: r.heading,
                date: r.date,
                name: r.name,
                venue: r.venue,
                organizer: r.organizer,
                category: category.trim(),
                demo: r.demo,
              })
              set('')
              choose({ format: r.format })
            }}
          >
            <p>Участники и результаты ведутся отдельно. Число участников задаётся при регистрации.</p>
            <label>
              Название категории
              <input required maxLength={150} value={category} onChange={(e) => set(e.target.value)} />
            </label>
            <RaceType value={choice} onChange={choose} />
            <button
              className="primary"
              disabled={
                !category.trim() ||
                peers.some((x) => x.category.toLowerCase() === category.trim().toLowerCase())
              }
            >
              Добавить категорию
            </button>
          </form>
        )}
      </Popup>
    </section>
  )
}
export function Documents({
  save,
  race,
  heats,
  heat,
  revision,
  notify,
}: {
  save: Controls['save']
  race: Race
  heats: Heat[]
  heat?: Heat
  revision: number
  notify: Controls['notify']
}) {
  const [heading, edit] = useState<Heading>(race.heading ?? {})
  useEffect(() => edit(race.heading ?? {}), [race.heading])
  const dirty = JSON.stringify(heading) !== JSON.stringify(race.heading ?? {})
  const [kind, set] = useState<DocumentKind | 'book' | 'starts'>('list')
  const [panel, showPanel] = useState(() => panelFor(race))
  const [active, enable] = useState(!!panel)
  const key = race.eventId ?? race.id
  const [id, choose] = useState('')
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const options = heats.filter((x) => x.ready && !x.skipped)
  const selected =
    options.find((x) => x.id === id) ?? options.find((x) => x.id === heat?.id) ?? options[0]
  const final = standings(race).length === race.size
  const valid =
    kind === 'list'
      ? race.riders.length > 0
      : kind === 'chrono'
        ? !!heats[0]?.times
        : kind === 'starts'
          ? race.started
          : kind === 'start'
            ? race.started && (!race.qualification || heats.length > 1)
            : kind === 'heat'
              ? !!selected
              : final
  async function output(format: Output, close: () => void) {
    try {
      wait(true)
      fail('')
      if (await window.bmx.document(race.id, revision, kind, format, selected?.id, panelFor(race))) {
        close()
        notify(format === 'print' ? 'Отправлено на печать' : 'Документ сохранён.')
      }
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <Popup
      title="Протоколы и печать"
      button={
        <>
          <FileText />
          Протоколы
        </>
      }
    >
      {(close) => (
        <div className="dialogBody">
          <label>
            Документ
            <select
              value={kind}
              onChange={(e) => {
                set(e.target.value as DocumentKind | 'book' | 'starts')
                choose('')
                fail('')
              }}
            >
              <option value="list">Список участников</option>
              {race.qualification && <option value="chrono">Стартовый протокол хроно</option>}
              <option value="start">
                {race.qualification ? 'Стартовый протокол «Классик»' : 'Стартовый протокол'}
              </option>
              <option value="heat">Протокол заезда</option>
              <option value="final">Итоговый протокол</option>
              <option value="starts">Все категории · стартовые листы в Excel</option>
              <option value="book">Все категории · старт и итоги в Excel</option>
            </select>
          </label>
          {kind === 'heat' && (
            <label>
              Заезд
              <select value={selected?.id ?? ''} onChange={(e) => choose(e.target.value)}>
                {options.map((x) => (
                  <option value={x.id} key={x.id}>
                    {x.times ? 'Хроно' : x.id} · {x.confirmed ? 'Подтверждён' : 'Черновик'}
                  </option>
                ))}
              </select>
            </label>
          )}
          {kind === 'book' && (
            <small>
              Одна книга для всех завершённых категорий соревнования. На каждую категорию отдельные
              листы.
            </small>
          )}
          {(kind === 'final' || kind === 'book' || panel) && (
            <details className="protocolEditor">
              <summary>Подписи судей · {active ? 'включены' : 'без подписей'}</summary>
              <p>
                Выберите доверенную книгу с листом «Итоговый». Проверьте имена и используйте изображения
                только с согласия судей. Подписи действуют для итогов всех категорий этого соревнования
                до закрытия приложения.
              </p>
              <label>
                Книга с подписями (.xlsx)
                <input
                  type="file"
                  accept=".xlsx"
                  disabled={busy}
                  onChange={async (e) => {
                    const file = e.target.files?.[0]
                    if (!file) return
                    e.target.value = ''
                    wait(true)
                    fail('')
                    panels.delete(key)
                    enable(false)
                    showPanel(undefined)
                    try {
                      showPanel(await readPanel(file))
                    } catch (e) {
                      fail((e as Error).message)
                    } finally {
                      wait(false)
                    }
                  }}
                />
              </label>
              {panel && (
                <>
                  {panel.map((s, i) => (
                    <div className="row" key={i}>
                      <img
                        width="112"
                        height="38"
                        style={{ objectFit: 'contain', background: 'white' }}
                        alt=""
                        src={'data:image/png;base64,' + s.png}
                      />
                      <span>
                        {['Главный судья', 'Главный секретарь', 'Судья на финише'][i]} · {s.name}
                      </span>
                    </div>
                  ))}
                  <label className="inline">
                    <input
                      type="checkbox"
                      checked={active}
                      onChange={(e) => {
                        if (e.target.checked) panels.set(key, panel)
                        else panels.delete(key)
                        enable(e.target.checked)
                      }}
                    />
                    Подставлять эти имена и подписи в итоговые протоколы
                  </label>
                </>
              )}
            </details>
          )}
          <details className="protocolEditor">
            <summary>Шапка, судьи и трасса{dirty ? ' · есть изменения' : ''}</summary>
            <p>
              Поля действуют для этой категории. Название, организатор, место и дата берутся из
              соревнования.
            </p>
            <label className="inline">
              <input
                type="checkbox"
                checked={heading.logos !== false}
                onChange={(e) => edit({ ...heading, logos: e.target.checked })}
              />
              Эмблемы и организации из локального образца
            </label>
            <div className="formgrid">
              {Object.entries(headingFields).map(([field, label]) => {
                const key = field as keyof typeof headingFields
                return (
                  <label key={field}>
                    {label}
                    <input
                      maxLength={150}
                      value={heading[key] ?? ''}
                      placeholder={
                        key === 'chief'
                          ? race.judge
                          : heading.logos !== false &&
                              ['federation', 'agency', 'association'].includes(field)
                            ? 'Из образца'
                            : 'Не заполнено'
                      }
                      onChange={(e) => edit({ ...heading, [key]: e.target.value })}
                    />
                  </label>
                )
              })}
            </div>
            <div className="row">
              <button disabled={!dirty || busy} onClick={() => edit(race.heading ?? {})}>
                Отменить правки
              </button>
              <button
                disabled={!dirty || busy}
                className="primary"
                onClick={(e) => {
                  if (save({ type: 'heading', heading })) {
                    fail('')
                    e.currentTarget.closest('details')!.open = false
                  } else fail('Не удалось сохранить реквизиты. Проверьте поля и повторите.')
                }}
              >
                Сохранить реквизиты
              </button>
            </div>
          </details>
          {dirty && (
            <small className="warn">Перед выгрузкой сохраните или отмените правки шапки.</small>
          )}
          {!valid && (
            <p>
              {kind === 'final'
                ? 'Сначала завершите гонку и определите все места.'
                : kind === 'start' && race.qualification
                  ? 'Сначала подтвердите хроно-квалификацию.'
                  : 'Сначала заполните список и сформируйте сетку.'}
            </p>
          )}
          {error && <p className="warn">{error}</p>}
          <div className="row">
            {(['xlsx', 'pdf', 'print'] as const)
              .filter((f) => (kind !== 'book' && kind !== 'starts') || f === 'xlsx')
              .map((f) => (
                <button
                  key={f}
                  type="button"
                  disabled={!valid || busy || dirty}
                  onClick={() => output(f, close)}
                >
                  {f === 'print' ? (
                    <>
                      <Printer />
                      Печать
                    </>
                  ) : f === 'xlsx' ? (
                    'Excel'
                  ) : (
                    'PDF'
                  )}
                </button>
              ))}
          </div>
        </div>
      )}
    </Popup>
  )
}
export function Directory({
  list,
  add,
  room,
}: {
  list: Rider[]
  add: (x: Rider[]) => boolean
  room: number
}) {
  const [q, set] = useState('')
  const [picked, pick] = useState<string[]>([])
  const filtered = list.filter((x) =>
    (x.name + ' ' + x.bib).toLowerCase().includes(q.toLowerCase().trim()),
  )
  return (
    <Popup
      title="Справочник спортсменов"
      button={
        <>
          <Users />
          Справочник
        </>
      }
    >
      {(close) => (
        <div className="dialogBody">
          <input
            placeholder="Найти по ФИО или номеру"
            value={q}
            onChange={(e) => set(e.target.value)}
          />
          <small>
            Рейтинг берётся из последнего завершённого старта в одноимённой категории. Проверьте номера
            перед добавлением.
          </small>
          <button onClick={() => pick(filtered.slice(0, room).map((x) => x.id))}>
            Выбрать найденных (до {room})
          </button>
          <div className="choices">
            {filtered.map((x) => (
              <label key={x.id} className="row">
                <input
                  type="checkbox"
                  checked={picked.includes(x.id)}
                  onChange={(e) =>
                    pick(e.target.checked ? [...picked, x.id] : picked.filter((id) => id !== x.id))
                  }
                />
                <b>{x.bib}</b>
                {x.name}
                <div className="spacer" />
                {x.rating ?? '—'}
              </label>
            ))}
            {!filtered.length && <p>Нет доступных записей из других гонок.</p>}
          </div>
          <button
            className="primary"
            disabled={!picked.length || picked.length > room}
            onClick={() => {
              const riders = list.filter((x) => picked.includes(x.id))
              close()
              if (add(riders)) pick([])
            }}
          >
            Внести в список ({picked.length})
          </button>
        </div>
      )}
    </Popup>
  )
}
export function Changes({ race: r, save }: Pick<Controls, 'race' | 'save'>) {
  const groups = lineups(r)
  const [chosen, select] = useState(-1)
  const group = groups[chosen]?.length < 8 ? chosen : groups.findIndex((g) => g.length < 8)
  const [a, first] = useState(r.riders[0].id),
    [b, second] = useState(r.riders[1]?.id ?? r.riders[0].id)
  const [reason, set] = useState('')
  const options = groups.flatMap((g, i) =>
    g.map((x) => (
      <option key={x.id} value={x.id}>
        Группа {i + 1} · № {x.bib} · {x.name}
      </option>
    )),
  )
  return (
    <>
      {r.size > 1 && (
        <Popup
          button={
            <>
              <ArrowRightLeft />
              Обмен
            </>
          }
          title="Обмен местами в посеве"
        >
          {(close) => (
            <div className="dialogBody">
              <select value={a} onChange={(e) => first(e.target.value)}>
                {options}
              </select>
              <select value={b} onChange={(e) => second(e.target.value)}>
                {options}
              </select>
              <input
                placeholder="Причина изменения"
                maxLength={120}
                value={reason}
                onChange={(e) => set(e.target.value)}
              />
              <button
                className="primary"
                disabled={a === b || !reason.trim()}
                onClick={() => {
                  close()
                  save({ type: 'swap', a, b, reason })
                  set('')
                }}
              >
                Обменять
              </button>
            </div>
          )}
        </Popup>
      )}
      {groups.some((g) => g.length < 8) && (
        <Popup
          title="Дозаявка без изменения сетки"
          button={
            <>
              <Plus />
              Дозаявка
            </>
          }
        >
          {(close) => (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const f = new FormData(e.currentTarget)
                close()
                save({
                  type: 'late',
                  group,
                  rider: {
                    id: crypto.randomUUID(),
                    name: String(f.get('name')).trim(),
                    bib: String(f.get('bib')).trim(),
                    rating: f.get('rating') ? Number(f.get('rating')) : null,
                  },
                })
              }}
            >
              <label>
                Группа
                <select value={group} onChange={(e) => select(+e.target.value)}>
                  {groups.map((g, i) => (
                    <option disabled={g.length === 8} value={i} key={i}>
                      {i + 1} · свободно {8 - g.length}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                ФИО
                <input name="name" required maxLength={150} />
              </label>
              <label>
                Номер
                <input name="bib" required maxLength={16} />
              </label>
              <label>
                Рейтинг
                <input type="number" min={1} name="rating" />
              </label>
              <button className="primary" disabled={!groups[group] || groups[group].length >= 8}>
                Занять свободное место
              </button>
            </form>
          )}
        </Popup>
      )}
    </>
  )
}
export function Resolution({
  list,
  description,
  badge,
  canSwap,
  apply,
}: {
  list: Rider[]
  description: string
  badge: (x: Rider) => string
  canSwap: (a: Rider, b: Rider) => boolean
  apply: (ids: string[], reason: string) => boolean
}) {
  const [ids, set] = useState(list.map((x) => x.id))
  const [reason, write] = useState('')
  function move(i: number) {
    const result = [...ids]
    ;[result[i - 1], result[i]] = [result[i], result[i - 1]]
    set(result)
  }
  return (
    <Popup title="Решение судьи" button="Уточнить порядок">
      {(close) => (
        <div className="dialogBody">
          <p>{description}</p>
          <div className="choices">
            {ids.map((id, i) => {
              const x = list.find((x) => x.id === id)!
              return (
                <div key={id} className="row">
                  {i + 1}. <b>{x.bib}</b> {x.name}
                  <div className="spacer" />
                  {badge(x)}
                  <button
                    disabled={
                      !i ||
                      !canSwap(
                        x,
                        list.find((y) => y.id === ids[i - 1])!,
                      )
                    }
                    onClick={() => move(i)}
                  >
                    Выше
                  </button>
                </div>
              )
            })}
          </div>
          <input
            placeholder="Основание решения (необязательно)"
            maxLength={150}
            value={reason}
            onChange={(e) => write(e.target.value)}
          />
          <button
            className="primary"
            onClick={() => {
              if (apply(ids, reason)) close()
            }}
          >
            Подтвердить порядок и результат
          </button>
        </div>
      )}
    </Popup>
  )
}
export function Tail({ race, heats, save }: Pick<Controls, 'race' | 'heats' | 'save'>) {
  const tail = dropped(race, heats)
  if (!heats.every(finished) || !tail.pending) return null
  return (
    <div className="row warnings">
      <span>Нужно решение о порядке выбывших. Итоговый протокол пока закрыт.</span>
      <Resolution
        list={tail.list}
        canSwap={tail.canSwap}
        description={
          race.updated
            ? 'Расположите DNF одного финала по моменту схода. Выше ставьте того, кто проехал дальше.'
            : 'Сохраните DNF перед DNS и порядок по исходному рейтингу внутри статуса. Для DSQ и равенства рейтингов укажите решение судьи.'
        }
        badge={(x) => tail.codes.get(x.id)! + ' · ' + (x.rating ?? '—')}
        apply={(order, reason) => save({ type: 'tail', order, reason })}
      />
    </div>
  )
}
