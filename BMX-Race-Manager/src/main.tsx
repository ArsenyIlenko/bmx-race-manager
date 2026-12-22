import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Archive,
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
import { demo, blank } from './core/demo'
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
function App() {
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
  function open(s: Snapshot) {
    setSnap(s)
    setFailed(false)
    const list = grid(s.race)
    const next =
      list.find((h) => h.allowed && !h.confirmed && Object.keys(h.places).length) ??
      list.find((h) => h.allowed && !h.confirmed)
    setCurrent(next?.id ?? '')
    go(!s.race.started ? 'Участники' : !next && list.some((h) => h.stage === 3) ? 'Итоги' : 'Заезды')
  }
  function problem(e: unknown) {
    notify((e as Error).message || String(e), true)
  }
  function create(race: Race) {
    try {
      open(api.create(race))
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
  const controls: Controls = { race: r!, heats, heat, go, select, save, notify, undo }
  const inRace = tabs.some(([p]) => p === page)
  const list = page === 'Архив' || page === 'Соревнования' ? api.list() : []
  const latest = list[0]
  const load = (id: string) => {
    try {
      open(api.load(id))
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
                  disabled={!r?.started && ['Заезды', 'Сетка', 'Итоги'].includes(p)}
                  className={p === page ? 'active' : ''}
                  onClick={() => go(p)}
                >
                  <Icon />
                  {p}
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
          <span>{r.category}</span>
          <span>{dateText(r.date)}</span>
          {r.size < 64 && <b className="warn">Экспериментальный формат • {r.size}</b>}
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
      <main key={page} className={inRace ? 'workspace' : 'home'}>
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
                      : 'Создайте гонку или попробуйте судейский пульт на 64 вымышленных участниках.'}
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
                    <button className="ghost" onClick={() => create(demo())}>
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
                  <button key={x.id} className="event" onClick={() => load(x.id)}>
                    <span className="inline">
                      <CalendarDays />
                      {dateText(x.date)}
                    </span>
                    <strong>{x.name}</strong>
                    <span>{x.category}</span>
                    <span>
                      {x.started
                        ? x.done + ' из ' + x.total + ' заездов'
                        : x.count + ' из ' + x.size + ' участников'}
                    </span>
                    <ChevronRight />
                  </button>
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
                Изменения гонки сохраняются автоматически. Для переноса откройте гонку и нажмите «Копия».
                При восстановлении создаётся отдельное соревнование.
              </p>
              <button onClick={recover}>
                <FolderOpen />
                Открыть копию
              </button>
              <hr />
              <h2>Правила</h2>
              <p>
                Пары и допуск следующего этапа задаются при создании гонки. Для 9–63 участников доступны
                только стартовые заезды.
              </p>
            </article>
          </section>
        )}
        {page === 'Участники' && <Registration {...controls} />}
        {page === 'Заезды' && <Console {...controls} />}
        {page === 'Сетка' && <Bracket {...controls} />}
        {page === 'Итоги' && <Results {...controls} revision={snap!.revision} />}
        {page === 'Журнал' && r && (
          <>
            <div className="row section">
              <h1>Журнал изменений</h1>
              <div className="spacer" />
              <button onClick={undo}>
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
                    <button onClick={() => restore(e.revision)}>Восстановить</button>
                  ) : (
                    <b className="ok">Текущая версия</b>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
      </main>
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
                min={field === 'size' ? 1 : undefined}
                max={field === 'size' ? 64 : undefined}
                value={r[field] || ''}
                onChange={(e) =>
                  set({ ...r, [field]: field === 'size' ? +e.target.value : e.target.value })
                }
              />
            </label>
          ))}
          <label>
            Формат гонки
            <select>
              <option>BMX Race 64</option>
            </select>
          </label>
        </div>
        {r.size !== 64 ? (
          <p className="warn">
            Экспериментальный режим.{' '}
            {r.size > 8 ? 'Только стартовые заезды без продвижения.' : 'Один финал.'}
          </p>
        ) : (
          <details>
            <summary>Предварительные правила перехода</summary>
            <p>Пары стартовых заездов. Схема 1 + 5 требует подтверждения.</p>
            <div className="row">
              {r.rules.pairs.map((pair, i) => (
                <div className="pair" key={i}>
                  {pair.map((v, j) => (
                    <select
                      aria-label={'Пара ' + (i + 1) + ', заезд ' + (j + 1)}
                      key={j}
                      value={v}
                      onChange={(e) => {
                        const rules = structuredClone(r.rules)
                        rules.pairs[i][j] = +e.target.value
                        set({ ...r, rules })
                      }}
                    >
                      {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                        <option key={n}>{n}</option>
                      ))}
                    </select>
                  ))}
                </div>
              ))}
            </div>
            <label className="inline">
              <input
                type="checkbox"
                checked={r.rules.early}
                onChange={(e) => set({ ...r, rules: { ...r.rules, early: e.target.checked } })}
              />
              Разрешать старт сразу после готовности пары
            </label>
          </details>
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
