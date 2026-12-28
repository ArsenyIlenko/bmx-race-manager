import { Changes, Directory } from './Tools'
import { hasChrono } from '../core/chrono'
import { provisional } from '../core/rules'
import { useRef, useState } from 'react'
import { ArrowRight, FileSpreadsheet, Pencil, Plus, Search, Trash2, X } from 'lucide-react'
import type { Controls } from './types'
import type { Rider } from '../core/model'
import { guess, preview, readSheets, type Sheet } from '../io/import'
const empty = (): Rider => ({ id: crypto.randomUUID(), name: '', bib: '', rating: null })

export function Registration({ race: r, save, go, notify }: Controls) {
  const [directory] = useState(() =>
    r.version && !r.demo && !r.started ? window.bmx.directory(r.id) : [],
  )
  const [edit, setEdit] = useState(empty)
  const [q, query] = useState('')
  const [sort, setSort] = useState<keyof Rider>('rating')
  const [ascending, asc] = useState(true)
  const [sheets, setSheets] = useState<Sheet[]>([])
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const list = r.riders
    .filter((x) => (x.name + ' ' + x.bib).toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => {
      const d =
        sort === 'rating'
          ? (a.rating ?? Infinity) - (b.rating ?? Infinity)
          : String(a[sort]).localeCompare(String(b[sort]), 'ru', { numeric: true })
      return ascending ? d : -d
    })
  const editing = r.riders.some((x) => x.id === edit.id)
  function update(riders: Rider[]) {
    const seeded = riders.map((x) => {
      if (r.riders.some((y) => y.id === x.id)) return x
      const found = directory.find(
        (y) =>
          y.bib.toUpperCase() === x.bib.toUpperCase() && y.name.toLowerCase() === x.name.toLowerCase(),
      )
      return found
        ? { ...x, id: found.id, previous: found.previous, rating: x.rating ?? found.previous ?? null }
        : x
    })
    if (!save({ type: 'list', riders: seeded })) return false
    setEdit(empty())
    query('')
    return true
  }
  async function read(f: File) {
    setBusy(true)
    try {
      if (f.size > 10485760) throw new Error('Файл больше 10 МБ.')
      setSheets(await readSheets(await f.arrayBuffer()))
    } catch (err) {
      notify('Не удалось прочитать книгу. ' + (err as Error).message, true)
    } finally {
      setBusy(false)
    }
  }
  if (sheets.length)
    return (
      <Importer
        sheets={sheets}
        limit={r.size}
        existing={r.riders}
        close={() => setSheets([])}
        add={(more) => {
          if (update([...r.riders, ...more])) setSheets([])
        }}
      />
    )
  return (
    <>
      <div className="row section">
        <h1>
          Участники{' '}
          <small>
            {r.riders.length} / {r.size}
          </small>
        </h1>
        <div className="spacer" />
        {!r.started ? (
          <>
            <input
              hidden
              type="file"
              accept=".xlsx"
              ref={file}
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void read(f)
                e.target.value = ''
              }}
            />
            <label className="inline">
              Всего
              <select value={r.size} onChange={(e) => save({ type: 'size', size: +e.target.value })}>
                {Array.from({ length: 64 }, (_, i) => (
                  <option
                    key={i}
                    disabled={
                      i + 1 < r.riders.length ||
                      (!r.updated && !!r.version && r.format === 'BMX Race 64' && i < 7)
                    }
                  >
                    {i + 1}
                  </option>
                ))}
              </select>
            </label>
            {r.version && !r.demo && (
              <Directory
                list={directory.filter(
                  (x) =>
                    !r.riders.some((y) => x.id === y.id || x.bib.toUpperCase() === y.bib.toUpperCase()),
                )}
                room={r.size - r.riders.length}
                add={(more) => update([...r.riders, ...more])}
              />
            )}
            <button disabled={busy || editing} onClick={() => file.current?.click()}>
              <FileSpreadsheet />
              {busy ? 'Чтение…' : 'Импорт Excel'}
            </button>
            <button
              className="primary"
              disabled={editing || r.riders.length !== r.size}
              onClick={() => {
                if (
                  confirm(
                    hasChrono(r)
                      ? 'Начать хроно? Список участников будет закрыт.'
                      : r.version
                        ? 'Сформировать сетку? Обмен и дозаявка в свободные места доступны до первого ввода.'
                        : 'Сформировать сетку? Список участников будет закрыт для изменений.',
                  ) &&
                  save({ type: 'start' })
                )
                  go('Заезды')
              }}
            >
              {hasChrono(r) ? 'Начать хроно' : 'Сформировать сетку'}
              <ArrowRight />
            </button>
          </>
        ) : (
          <>
            {r.version && !hasChrono(r) && !Object.keys(r.results).length && (
              <Changes race={r} save={save} />
            )}
            <button onClick={() => go('Заезды')}>
              Открыть заезды
              <ArrowRight />
            </button>
          </>
        )}
      </div>
      {!r.started && (
        <form
          className="panel registrationForm"
          onSubmit={(e) => {
            e.preventDefault()
            const rider = { ...edit, name: edit.name.trim(), bib: edit.bib.trim() }
            if (
              update(
                editing ? r.riders.map((x) => (x.id === edit.id ? rider : x)) : [...r.riders, rider],
              )
            )
              input.current?.focus()
          }}
        >
          <div className="editor">
            <label>
              ФИО
              <input
                ref={input}
                value={edit.name}
                onChange={(e) => setEdit({ ...edit, name: e.target.value })}
                required
                maxLength={150}
              />
            </label>
            <label>
              Номер
              <input
                value={edit.bib}
                onChange={(e) => setEdit({ ...edit, bib: e.target.value })}
                required
                maxLength={16}
              />
            </label>
            <label>
              Рейтинг
              <input
                type="number"
                min="1"
                placeholder="Без рейтинга"
                value={edit.rating ?? ''}
                onChange={(e) => setEdit({ ...edit, rating: e.target.value ? +e.target.value : null })}
              />
            </label>
            <button disabled={!editing && r.riders.length === r.size}>
              <Plus />
              {editing ? 'Сохранить' : 'Добавить'}
            </button>
            {editing && (
              <button type="button" onClick={() => setEdit(empty())}>
                <X />
                Отмена
              </button>
            )}
          </div>
          <details className="riderExtras">
            <summary>Данные для протокола</summary>
            <div className="formgrid">
              {(
                [
                  ['uci', 'Код UCI'],
                  ['birth', 'Дата рождения'],
                  ['rank', 'Разряд'],
                  ['region', 'Субъект, город'],
                  ['club', 'Спортивная организация'],
                ] as const
              ).map(([field, label]) => (
                <label key={field}>
                  {label}
                  <input
                    maxLength={200}
                    value={edit[field] ?? ''}
                    onChange={(e) => setEdit({ ...edit, [field]: e.target.value })}
                  />
                </label>
              ))}
            </div>
          </details>
        </form>
      )}
      {r.version && r.format === 'BMX Race 64' && provisional(r.size) && (
        <p className="warn">
          Для этого состава нижняя сетка предварительная. Проверьте порядок до начала гонки.
        </p>
      )}
      {!r.version && r.size < 64 && (
        <p className="warn">
          {r.size > 8
            ? 'Доступен только стартовый этап. Продвижение при неполном составе пока не согласовано.'
            : 'Будет сформирован один экспериментальный финал.'}
        </p>
      )}
      <div className="row section">
        <label className="search">
          <Search />
          <input
            placeholder="ФИО или номер"
            type="search"
            value={q}
            onChange={(e) => query(e.target.value)}
          />
        </label>
        <div className="spacer" />
        <span className="muted">
          {hasChrono(r)
            ? 'Порядок старта хроно соответствует порядку регистрации.'
            : r.started
              ? 'Посев сформирован'
              : 'Без рейтинга участник попадёт в конец списка посева.'}
        </span>
      </div>
      <div className="panel">
        <table>
          <thead>
            <tr>
              {(
                [
                  ['rating', 'Рейтинг'],
                  ['bib', 'Номер'],
                  ['name', 'ФИО'],
                ] as const
              ).map(([field, label]) => (
                <th key={field}>
                  <button
                    className="bare"
                    onClick={() => {
                      asc(field === sort ? !ascending : true)
                      setSort(field)
                    }}
                  >
                    {label}
                    {sort === field ? (ascending ? ' ↑' : ' ↓') : ''}
                  </button>
                </th>
              ))}
              <th />
            </tr>
          </thead>
          <tbody>
            {list.map((x) => (
              <tr key={x.id}>
                <td>{x.rating ?? '—'}</td>
                <td>
                  <strong>{x.bib}</strong>
                </td>
                <td>{x.name}</td>
                <td>
                  {!r.started && (
                    <div className="end">
                      <button
                        title="Редактировать"
                        className="bare"
                        onClick={() => {
                          setEdit(x)
                          input.current?.focus()
                        }}
                      >
                        <Pencil />
                      </button>
                      <button
                        className="bare"
                        title="Удалить"
                        onClick={() => {
                          if (confirm('Удалить участника № ' + x.bib + ' — ' + x.name + '?'))
                            update(r.riders.filter((y) => y !== x))
                        }}
                      >
                        <Trash2 />
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!list.length && (
          <div className="empty">
            {q ? 'Участники не найдены' : 'Добавьте участника вручную или выберите книгу Excel.'}
          </div>
        )}
      </div>
    </>
  )
}
function Importer({
  sheets,
  existing,
  limit,
  close,
  add,
}: {
  sheets: Sheet[]
  existing: Rider[]
  limit: number
  close: () => void
  add: (x: Rider[]) => void
}) {
  const green = sheets.findIndex((s) => s.green && guess(s.rows).name >= 0)
  const initial =
    green >= 0
      ? green
      : Math.max(
          0,
          sheets.findIndex(
            (s) => guess(s.rows).name >= 0 && guess(s.rows).rating >= 0 && s.rows.length <= 70,
          ),
        )
  const [index, choose] = useState(initial)
  const sh = sheets[index]
  const [m, map] = useState(() => guess(sh.rows))
  let rows: Rider[] = [],
    errors: string[] = [],
    skipped = 0
  try {
    const p = preview(sh, m, existing, limit)
    rows = p.riders
    errors = p.errors
    skipped = p.skipped
  } catch (e) {
    errors = [(e as Error).message]
  }
  const cols = sh.rows[m.header - 1] ?? sh.rows[0] ?? []
  return (
    <>
      <div className="row section">
        <h1>Импорт Excel</h1>
        <div className="spacer" />
        <button onClick={close}>Отмена</button>
        <button
          disabled={!!errors.length || !rows.length}
          className="primary"
          onClick={() => add(rows)}
        >
          Добавить участников ({rows.length})
        </button>
      </div>
      <div className="panel editor">
        {
          <label>
            Лист
            <select
              value={index}
              onChange={(e) => {
                choose(+e.target.value)
                map(guess(sheets[+e.target.value].rows))
              }}
            >
              {sheets.map((s, i) => (
                <option key={i} value={i}>
                  {s.green ? 'Зелёный · ' : ''}
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        }
        <label>
          Строка заголовков
          <input
            type="number"
            min={0}
            value={m.header}
            onChange={(e) => map({ ...m, header: +e.target.value })}
          />
        </label>
        {(
          [
            ['name', 'ФИО'],
            ['bib', 'Номер'],
            ['rating', 'Рейтинг'],
          ] as const
        ).map(([k, label]) => (
          <label key={k}>
            {label}
            <select value={m[k]} onChange={(e) => map({ ...m, [k]: +e.target.value })}>
              <option value={-1}>{k === 'rating' ? 'Без рейтинга' : 'Выберите'}</option>
              {cols.map((c, i) => (
                <option value={i} key={i}>
                  {i + 1} · {c.slice(0, 27)}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <p>Если заголовков нет, укажите 0. Импорт добавляет строки к текущему списку.</p>
      {skipped > 0 && <p>Пропущено строк только с рейтингом — {skipped}.</p>}
      {errors.length > 0 && (
        <div className="warnings">
          <strong>Ошибок в списке — {errors.length}</strong>
          {errors.slice(0, 15).map((t) => (
            <div key={t}>{t}</div>
          ))}
        </div>
      )}
      <div className="panel">
        <table>
          <thead>
            <tr>
              <th>ФИО</th>
              <th>Номер</th>
              <th>Рейтинг</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((x) => (
              <tr key={x.id}>
                <td>{x.name}</td>
                <td>{x.bib}</td>
                <td>{x.rating ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
