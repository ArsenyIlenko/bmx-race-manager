import { Activity, memo, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Archive,
  Trash2,
  ArrowRight,
  CalendarDays,
  Check,
  ChevronRight,
  CloudOff,
  DatabaseBackup,
  Flag,
  FolderOpen,
  GitFork,
  History,
  House,
  Medal,
  Moon,
  Play,
  Plus,
  Settings2,
  Sun,
  Undo2,
  Users,
  X,
} from 'lucide-react'
import { newDemo as demo, newRace as blank } from './core/demo'
import { formats } from './core/model'
import { hasChrono } from './core/chrono'
import { Chrono } from './ui/Chrono'
import { Categories, Documents, RaceType } from './ui/Tools'
import { provisional } from './core/rules'
import { grid } from './core/engine'
import type { Snapshot, Race } from './core/model'
import type { Action } from './core/commands'
import type { Controls, Page } from './ui/types'
import { dateText } from './ui/types'
import { Registration } from './ui/Registration'
import { Console } from './ui/Console'
import { Bracket, Results } from './ui/Bracket'
import '@fontsource-variable/manrope'
import '@fontsource/oswald/600.css'
import './style.css'

const api = window.bmx
const tabs = [
  ['Участники', Users],
  ['Заезды', Flag],
  ['Сетка', GitFork],
  ['Итоги', Medal],
  ['Журнал', History],
] as const
type View = { snap: Snapshot; current: string; page: Page }
function App() {
  const [parked, setParked] = useState<Record<string, View>>({})
  const [page, setPage] = useState<Page>('Соревнования')
  const [snap, setSnap] = useState<Snapshot>()
  const [current, setCurrent] = useState('')
  const [dark, setDark] = useState(localStorage.theme === 'dark')
  const [notice, setNotice] = useState<{ text: string; error: boolean }>()
  const [failed, setFailed] = useState(false)
  const r = snap?.race
  const heats = r ? grid(r) : []
  const heat =
    heats.find((h) => h.id === current) ?? heats.find((h) => !h.confirmed && h.allowed) ?? heats.at(-1)!
  const notify = (text: string, error = false) => setNotice({ text, error })
  useEffect(() => {
    if (!notice || notice.error) return
    const token = setTimeout(() => setNotice(undefined), 3000)
    return () => clearTimeout(token)
  }, [notice])
  function toggle() {
    localStorage.theme = dark ? 'light' : 'dark'
    setDark(!dark)
  }
  function go(p: Page) {
    setNotice(undefined)
    setPage(p)
  }
  function select(id: string) {
    setCurrent(id)
    go('Заезды')
  }
  function open(s: Snapshot, switching = false) {
    setSnap(s)
    setFailed(false)
    if (switching && snap && s.race.eventId && s.race.eventId === snap.race.eventId) {
      const previous = parked[s.race.id]
      const rest = { ...parked, [snap.race.id]: { snap, current, page } }
      delete rest[s.race.id]
      setParked(rest)
      if (previous && previous.snap.revision === s.revision) {
        setCurrent(previous.current)
        go(previous.page)
        return
      }
    } else if (!inRace || snap?.race.id !== s.race.id) setParked({})
    const list = grid(s.race)
    const next =
      list.find(
        (h) =>
          h.allowed &&
          !h.confirmed &&
          (Object.keys(h.places).length || Object.keys(h.exits ?? {}).length),
      ) ?? list.find((h) => h.allowed && !h.confirmed)
    setCurrent(next?.id ?? '')
    go(
      !s.race.started
        ? 'Участники'
        : !next && (s.race.version || list.some((h) => h.stage === 3))
          ? 'Итоги'
          : 'Заезды',
    )
  }
  function problem(e: unknown) {
    notify((e as Error).message || String(e), true)
  }
  function create(race: Race) {
    try {
      open(api.create(race), inRace)
    } catch (e) {
      problem(e)
    }
  }
  function startDemo() {
    try {
      const first = api.create(demo())
      for (const [category, size] of [
        ['Юниоры', 37],
        ['Юниорки', 42],
      ] as const) {
        const d = demo()
        api.create({
          ...d,
          eventId: first.race.eventId,
          category,
          size,
          riders: d.riders.slice(0, size),
        })
      }
      open(first)
    } catch (e) {
      problem(e)
    }
  }
  function save(a: Action) {
    if (!snap) return false
    try {
      setSnap(api.change(snap.race.id, snap.revision, a))
      setFailed(false)
      setNotice(undefined)
      return true
    } catch (e) {
      setFailed(true)
      problem(e)
      return false
    }
  }
  function restore(target: number) {
    if (
      !snap ||
      !confirm(
        'Вернуться к версии № ' +
          target +
          '? Более поздние изменения останутся в журнале. Изменятся также зависимые заезды.',
      )
    )
      return
    try {
      open(api.restore(snap.race.id, snap.revision, target))
      notify('Версия восстановлена')
    } catch (e) {
      problem(e)
    }
  }
  function undo() {
    if (!r) return
    const prev = api.log(r.id)[1]
    if (prev) restore(prev.revision)
    else notify('Вы уже на первой версии.')
  }
  const inRace = tabs.some(([p]) => p === page)
  const list = page === 'Архив' || page === 'Соревнования' ? api.list() : []
  const latest = list[0]
  const load = (id: string) => {
    try {
      if (inRace && r?.id === id) return
      open(api.load(id), inRace)
    } catch (e) {
      problem(e)
    }
  }
  const backup = async () => {
    try {
      if (r && (await api.backup(r.id))) notify('Резервная копия сохранена.')
    } catch (e) {
      problem(e)
    }
  }
  const recover = async () => {
    try {
      const copy = await api.recover()
      if (copy) open(copy)
    } catch (e) {
      problem(e)
    }
  }
  return (
    <div className={dark ? 'app dark' : 'app'}>
      <header>
        <button className="brand" onClick={() => go('Соревнования')} title="На главную">
          <svg width="35" height="31" viewBox="0 0 36 30">
            <path fill="currentColor" d="M0 27 12 3h7L7 27zm11 0L23 3h13l-3.5 7h-6L24 15h6l-6 12z" />
          </svg>
          <strong>BMX</strong> Race Manager
        </button>
        <nav>
          {inRace ? (
            <>
              {tabs.map(([p, Icon]) => (
                <button
                  key={p}
                  disabled={
                    (!r?.started && ['Заезды', 'Сетка', 'Итоги'].includes(p)) ||
                    (p === 'Сетка' && !!heats[0]?.times && heats.length === 1)
                  }
                  className={p === page ? 'active' : ''}
                  onClick={() => {
                    if (p === 'Заезды' && heat?.times && heat.confirmed && heats.length > 1)
                      setCurrent('')
                    go(p)
                  }}
                >
                  <Icon />
                  {p === 'Заезды' && heats[0]?.times && heats.length === 1 ? 'Хроно' : p}
                </button>
              ))}
            </>
          ) : (
            <>
              <button
                className={page === 'Соревнования' ? 'active' : ''}
                onClick={() => go('Соревнования')}
              >
                <House />
                Главная
              </button>
              <button className={page === 'Архив' ? 'active' : ''} onClick={() => go('Архив')}>
                <Archive />
                Архив
              </button>
              <button className={page === 'Настройки' ? 'active' : ''} onClick={() => go('Настройки')}>
                <Settings2 />
                Настройки
              </button>
            </>
          )}
        </nav>
        <div className="spacer" />
        {inRace ? (
          <button title="Сохранить резервную копию" onClick={backup}>
            <DatabaseBackup />
            Копия
          </button>
        ) : (
          <span className="inline muted">
            <CloudOff />
            Локальный режим
          </span>
        )}
        <button title={dark ? 'Светлая тема' : 'Тёмная тема'} onClick={toggle}>
          {dark ? <Sun /> : <Moon />}
        </button>
      </header>
      {inRace && r && (
        <section className="crumb">
          <button className="bare" aria-label="Главная" onClick={() => go('Соревнования')}>
            <House />
          </button>
          <ChevronRight />
          <strong title={r.name + ' · ' + r.venue + ' · ' + r.organizer}>{r.name}</strong>
          {!r.version && <span>{r.category} · 0.1</span>}
          <span>{dateText(r.date)}</span>
          <span>
            {formats[r.format]}
            {r.qualification ? ' · с хроно' : ''}
          </span>
          {r.format === 'BMX Race 64' && (r.version ? provisional(r.size) : r.size < 64) && (
            <b className="warn">Предварительно · {r.size}</b>
          )}
          <Documents
            save={save}
            key={r.id}
            race={r}
            heats={heats}
            heat={heat}
            revision={snap!.revision}
            notify={notify}
          />
          <div className="spacer" />
          <span className={'inline ' + (failed ? 'warn' : 'ok')}>
            {failed ? (
              <>
                <X />
                Изменение отклонено
              </>
            ) : (
              <>
                <Check />
                Сохранено
              </>
            )}
          </span>
        </section>
      )}
      {inRace && r?.version && <Categories race={r} load={load} create={create} />}
      {!inRace && (
        <main key={page} className="home">
          {(page === 'Соревнования' || page === 'Архив') && (
            <>
              {page !== 'Архив' && (
                <section className="hero">
                  <svg viewBox="0 0 600 305" aria-hidden="true" preserveAspectRatio="xMaxYMid slice">
                    {Array.from({ length: 9 }, (_, i) => (
                      <path
                        key={i}
                        d={`M${100 + i * 24} 350 l170 -196 Q${335 + i * 24} 80 ${250 + i * 24} 25 l-125 -90`}
                        fill="none"
                        stroke={i === 5 ? '#b9fa41' : '#41546a'}
                        strokeWidth={i === 5 ? 9 : 2}
                      />
                    ))}
                  </svg>
                  <div>
                    <h1>{latest ? 'Продолжить гонку' : 'Соревнования'}</h1>
                    <p>
                      {latest
                        ? latest.name + '  ·  ' + latest.category + '  ·  ' + dateText(latest.date)
                        : 'Создайте гонку или попробуйте судейский пульт с тремя демокатегориями.'}
                    </p>
                    <div className="row">
                      {latest && (
                        <button className="primary" onClick={() => load(latest.id)}>
                          Продолжить
                          <ArrowRight />
                        </button>
                      )}
                      <button
                        className={latest ? 'ghost' : 'primary'}
                        onClick={() => go('Новое соревнование')}
                      >
                        <Plus />
                        Новое соревнование
                      </button>
                      <button className="ghost" onClick={startDemo}>
                        <Play />
                        Запустить демо
                      </button>
                    </div>
                  </div>
                </section>
              )}
              <div className="row section">
                <h2>{page === 'Архив' ? 'Архив соревнований' : 'Последние соревнования'}</h2>
                <div className="spacer" />
                <button onClick={recover}>
                  <FolderOpen />
                  Открыть копию
                </button>
                {page !== 'Архив' && (
                  <button onClick={() => go('Архив')}>
                    Весь архив
                    <ArrowRight />
                  </button>
                )}
              </div>
              {list.length ? (
                <div className="panel">
                  {list.slice(0, page === 'Архив' ? undefined : 5).map((x) => (
                    <div className="archiveRow" key={x.id}>
                      <button className="event" onClick={() => load(x.id)}>
                        <span className="inline">
                          <CalendarDays />
                          {dateText(x.date)}
                        </span>
                        <strong>
                          {x.name} <small> · {formats[x.format ?? 'BMX Race 64']}</small>
                        </strong>
                        <span>{x.category}</span>
                        <span>
                          {x.started
                            ? x.done + ' из ' + x.total + ' заездов'
                            : x.count + ' из ' + x.size + ' участников'}
                        </span>
                        <ChevronRight />
                      </button>
                      {page === 'Архив' && (
                        <button
                          className="bare warn"
                          title={'Удалить гонку · ' + x.category}
                          onClick={() => {
                            if (
                              !confirm(
                                'Удалить «' +
                                  x.name +
                                  '» · ' +
                                  x.category +
                                  ' · ' +
                                  dateText(x.date) +
                                  '?\nБудут удалены результаты и журнал только этой категории. Другие категории и файлы копий сохранятся. Отменить удаление нельзя.',
                              )
                            )
                              return
                            try {
                              api.remove(x.id, x.revision)
                              setParked({})
                              setSnap(undefined)
                              notify('Гонка удалена · ' + x.category)
                            } catch (e) {
                              problem(e)
                            }
                          }}
                        >
                          <Trash2 />
                          Удалить
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="empty">
                  <Archive size={34} />
                  Здесь появятся сохранённые соревнования.
                </div>
              )}
            </>
          )}
          {page === 'Новое соревнование' && <Create create={create} back={() => go('Соревнования')} />}
          {page === 'Настройки' && (
            <section className="narrow">
              <h1>Настройки</h1>
              <article className="panel padded">
                <h2>Оформление</h2>
                <p>Для работы на солнце рекомендуем светлую тему.</p>
                <button onClick={toggle}>
                  {dark ? <Sun /> : <Moon />}Включить {dark ? 'светлую' : 'тёмную'} тему
                </button>
                <hr />
                <h2>Данные на этом компьютере</h2>
                <p>
                  Изменения гонки сохраняются автоматически. Для переноса откройте гонку и нажмите
                  «Копия». При восстановлении создаётся отдельное соревнование.
                </p>
                <button onClick={recover}>
                  <FolderOpen />
                  Открыть копию
                </button>
                <hr />
                <h2>Правила</h2>
                <p>
                  В «Классике» после трёх мото в следующий этап проходят первые четыре из каждой группы.
                  В хроно побеждает участник с наименьшим временем круга. В гонке 64 в 1/8 финала группы
                  проводят три мото в одном составе. При равной сумме решает третье мото. Пара может
                  стартовать по готовности. Финалы идут от последних мест к первым. Подтверждённые места
                  защищены. Соревнования версии 0.1 открываются по прежним правилам.
                </p>
              </article>
            </section>
          )}
        </main>
      )}
      {/* В скрытой вкладке React сохраняет форму и отключает обработчики клавиатуры. */}
      {inRace &&
        snap &&
        [...Object.values(parked), { snap, current, page }].map((view) => {
          const active = view.snap.race.id === snap.race.id
          const id = view.snap.race.id
          return (
            <Activity key={id} mode={active ? 'visible' : 'hidden'}>
              <main
                key={view.page}
                id={'panel-' + id}
                className="workspace"
                role={view.snap.race.version ? 'tabpanel' : undefined}
                aria-labelledby={view.snap.race.version ? 'tab-' + id : undefined}
              >
                <RaceView view={view} handlers={{ go, select, save, notify, undo, restore }} />
              </main>
            </Activity>
          )
        })}
      {notice && (
        <div role="alert" className={'toast ' + (notice.error ? 'error' : '')}>
          {notice.text}
          <button className="bare" onClick={() => setNotice(undefined)}>
            <X />
          </button>
        </div>
      )}
    </div>
  )
}
const RaceView = memo(
  function RaceView({
    view,
    handlers,
  }: {
    view: View
    handlers: Omit<Controls, 'race' | 'heats' | 'heat'> & { restore: (target: number) => void }
  }) {
    const { snap, current, page } = view
    const r = snap.race
    const heats = grid(r)
    const heat =
      heats.find((h) => h.id === current) ??
      heats.find((h) => !h.confirmed && h.allowed) ??
      heats.at(-1)!
    const controls: Controls = { ...handlers, race: r, heats, heat }
    if (page === 'Участники') return <Registration {...controls} />
    if (page === 'Заезды' && heat.times) return <Chrono {...controls} />
    const races = heats.filter((h) => !h.times)
    if (page === 'Заезды') return <Console {...controls} heats={races} />
    if (page === 'Сетка')
      return <Bracket {...controls} heat={heat.times ? races[0] : heat} heats={races} />
    if (page === 'Итоги') return <Results {...controls} revision={snap.revision} />
    return (
      <>
        <div className="row section">
          <h1>Журнал изменений</h1>
          <div className="spacer" />
          <button onClick={handlers.undo}>
            <Undo2 />
            Отменить действие
          </button>
        </div>
        <div className="panel">
          {api.log(r.id).map((e, i) => (
            <div className="row log" key={e.revision}>
              <b>№ {e.revision}</b>
              <span>{new Date(e.time).toLocaleString('ru')}</span>
              <strong>{e.label}</strong>
              <div className="spacer" />
              {i ? (
                <button onClick={() => handlers.restore(e.revision)}>Восстановить</button>
              ) : (
                <b className="ok">Текущая версия</b>
              )}
            </div>
          ))}
        </div>
      </>
    )
  },
  (prev, next) => prev.view === next.view,
)
function Create({ create, back }: { create: (r: Race) => void; back: () => void }) {
  const [r, set] = useState(blank)
  return (
    <form
      className="narrow"
      onSubmit={(e) => {
        e.preventDefault()
        create(r)
      }}
    >
      <h1>Новое соревнование</h1>
      <section className="panel padded">
        <div className="formgrid">
          {(
            [
              ['name', 'Название'],
              ['date', 'Дата'],
              ['venue', 'Место проведения'],
              ['organizer', 'Организатор'],
              ['judge', 'Судья'],
              ['category', 'Категория'],
              ['size', 'Количество участников'],
            ] as const
          ).map(([field, label]) => (
            <label key={field}>
              {label}
              <input
                required
                maxLength={150}
                type={field === 'date' ? 'date' : field === 'size' ? 'number' : 'text'}
                min={field === 'size' ? (r.format === 'BMX Race 64' ? 8 : 1) : undefined}
                max={field === 'size' ? 64 : undefined}
                value={r[field] || ''}
                onChange={(e) =>
                  set({
                    ...r,
                    [field]: field === 'size' ? +e.target.value : e.target.value,
                  })
                }
              />
            </label>
          ))}
          <RaceType value={r} onChange={(choice) => set({ ...r, ...choice })} />
        </div>
        <p>
          От {r.format === 'BMX Race 64' ? 8 : 1} до 64 гонщиков. Тип гонки задаётся отдельно для каждой
          категории.
        </p>
        {hasChrono(r) && (
          <p>
            Один круг на время.{' '}
            {r.qualification
              ? 'По результатам программа распределит гонщиков по заездам.'
              : 'Побеждает гонщик с наименьшим временем.'}
          </p>
        )}
        {r.format === 'classic' && (
          <p>
            Три мото в одном составе.{' '}
            {r.size <= 8
              ? 'Места по сумме очков.'
              : 'Первые четыре из каждой группы проходят дальше. Остальные получают места без дополнительных стартов.'}
          </p>
        )}
        {r.format === 'BMX Race 64' && r.size >= 33 && (
          <p>В каждой группе 1/8 финала пройдут три мото. При равной сумме мест решает третье мото.</p>
        )}
        {r.format === 'BMX Race 64' && provisional(r.size) && (
          <p className="warn">
            Схема неполной нижней сетки предварительная. Проверьте её перед стартом.
          </p>
        )}
        <hr />
        <div className="row">
          <button type="button" onClick={back}>
            Отмена
          </button>
          <div className="spacer" />
          <button className="primary">
            Перейти к регистрации
            <ArrowRight />
          </button>
        </div>
      </section>
    </form>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
