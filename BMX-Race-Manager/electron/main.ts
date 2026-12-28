import { sign, signedRace } from './forms'
import { eventBook, documentData, documentExcel, documentHtml } from './documents'
import { app, BrowserWindow, dialog, ipcMain, Menu } from 'electron'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readFile, writeFile, rename, stat } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { Store } from './store'
import { workbook } from './export'
import { check } from '../src/core/model'

const page = join(__dirname, '../dist/index.html')
let store: Store
if (!app.requestSingleInstanceLock()) app.quit()
else
  app
    .whenReady()
    .then(async () => {
      Menu.setApplicationMenu(null)
      store = new Store(join(app.getPath('userData'), 'races.sqlite'))
      const win = new BrowserWindow({
        width: 1440,
        height: 910,
        minWidth: 1060,
        minHeight: 640,
        show: false,
        backgroundColor: '#101928',
        icon: join(__dirname, '../dist/icon.png'),
        webPreferences: {
          preload: join(__dirname, 'preload.cjs'),
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
          webSecurity: true,
        },
      })
      const web = win.webContents
      web.setWindowOpenHandler(() => ({ action: 'deny' }))
      web.on('will-navigate', (e) => e.preventDefault())
      web.session.setPermissionRequestHandler((_wc, _permission, callback) => callback(false))
      function trusted(e: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent) {
        check(
          e.sender === web &&
            e.senderFrame === web.mainFrame &&
            e.senderFrame.url === pathToFileURL(page).href,
          'Запрос отклонён.',
        )
      }
      for (const channel of [
        'list',
        'remove',
        'directory',
        'load',
        'create',
        'change',
        'log',
        'restore',
      ] as const) {
        ipcMain.on(channel, (e, ...args) => {
          try {
            trusted(e)
            e.returnValue = { value: Reflect.apply(store[channel], store, args) }
          } catch (err) {
            e.returnValue = { error: (err as Error).message }
          }
        })
      }
      async function save(ext: string, bytes: Uint8Array) {
        const { filePath } = await dialog.showSaveDialog(win, {
          defaultPath: 'BMX-' + Date.now() + '.' + ext,
          filters: [
            {
              name: ext === 'xlsx' ? 'Excel' : ext === 'pdf' ? 'PDF' : 'Копия гонки',
              extensions: [ext],
            },
          ],
        })
        if (!filePath) return false
        check(filePath.toLowerCase().endsWith('.' + ext), 'Неверное расширение файла.')
        const temp = filePath + '.' + randomUUID() + '.tmp'
        await writeFile(temp, bytes, { flag: 'wx', flush: true })
        await rename(temp, filePath)
        return true
      }
      ipcMain.handle('backup', (e, id) => {
        trusted(e)
        return save(
          'bmx',
          Buffer.from(
            JSON.stringify({ version: store.load(id).race.version ?? 1, race: store.load(id).race }),
          ),
        )
      })
      ipcMain.handle('recover', async (e) => {
        trusted(e)
        const { filePaths } = await dialog.showOpenDialog(win, {
          properties: ['openFile'],
          filters: [{ name: 'Копия гонки', extensions: ['bmx'] }],
        })
        if (!filePaths.length) return null
        const path = filePaths[0]
        check((await stat(path)).size < 1000000, 'Слишком большой файл.')
        const copy = JSON.parse(await readFile(path, 'utf8'))
        check(copy.race && copy.version === (copy.race.version ?? 1), 'Неизвестный формат копии.')
        return store.create({
          ...copy.race,
          id: randomUUID(),
          eventId: copy.version === 2 ? randomUUID() : undefined,
          name: copy.race.name.slice(0, 136) + ' (копия)',
        })
      })
      ipcMain.handle('document', async (e, id, revision, kind, format, heat, panel) => {
        trusted(e)
        const s = store.load(id)
        check(s.revision === revision, 'Откройте актуальную версию.')
        if (kind === 'book' || kind === 'starts') {
          const races = s.race.eventId
            ? store
                .list()
                .filter((x) => x.eventId === s.race.eventId)
                .sort((a, b) => a.created - b.created)
                .map((x) => store.load(x.id).race)
            : [s.race]
          return save(
            'xlsx',
            Buffer.from(
              await eventBook(
                races,
                kind === 'book' ? panel : undefined,
                kind === 'starts',
              ).xlsx.writeBuffer(),
            ),
          )
        }
        const doc = documentData(kind === 'final' ? signedRace(s.race, panel) : s.race, kind, heat)
        if (kind === 'final') sign(doc.form!, panel)
        if (format === 'xlsx')
          return save('xlsx', Buffer.from(await documentExcel(doc).xlsx.writeBuffer()))
        check(format === 'pdf' || format === 'print', 'Выберите формат.')
        const preview = new BrowserWindow({
          show: false,
          parent: win,
          webPreferences: {
            sandbox: true,
            contextIsolation: true,
            nodeIntegration: false,
            javascript: false,
          },
        })
        try {
          await preview.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(documentHtml(doc)))
          if (format === 'pdf') {
            const data = await preview.webContents.printToPDF({
              pageSize: 'A4',
              printBackground: true,
              preferCSSPageSize: true,
            })
            return await save('pdf', data)
          }
          return await new Promise<boolean>((resolve, reject) =>
            preview.webContents.print({ silent: false, printBackground: true }, (ok, error) =>
              ok
                ? resolve(true)
                : error?.toLowerCase().includes('cancel')
                  ? resolve(false)
                  : reject(new Error(error)),
            ),
          )
        } finally {
          preview.destroy()
        }
      })
      ipcMain.handle('excel', async (e, id, revision, panel) => {
        trusted(e)
        const snapshot = store.load(id)
        check(snapshot.revision === revision, 'Откройте актуальную версию.')
        return save(
          'xlsx',
          Buffer.from(await workbook(signedRace(snapshot.race, panel), panel).xlsx.writeBuffer()),
        )
      })
      app.on('second-instance', () => {
        if (win.isMinimized()) win.restore()
        win.focus()
      })
      await win.loadFile(page)
      win.maximize()
      win.show()
    })
    .catch((err) => {
      dialog.showErrorBox('Не удалось открыть приложение', String(err))
      app.quit()
    })
app.on('window-all-closed', () => app.quit())
app.on('will-quit', () => store?.close())
