import { contextBridge, ipcRenderer } from 'electron'
import type { Bridge } from '../src/bridge'
// Короткая транзакция завершается до следующего нажатия клавиши или закрытия окна.
function sync(channel: string, ...args: unknown[]) {
  const result = ipcRenderer.sendSync(channel, ...args)
  if (result.error) throw new Error(result.error)
  return result.value
}
const bridge: Bridge = {
  list: () => sync('list'),
  remove: (id, revision) => sync('remove', id, revision),
  directory: (id) => sync('directory', id),
  document: (id, revision, kind, format, heat, panel) =>
    ipcRenderer.invoke('document', id, revision, kind, format, heat, panel),
  load: (id) => sync('load', id),
  create: (r) => sync('create', r),
  change: (id, v, a) => sync('change', id, v, a),
  log: (id) => sync('log', id),
  restore: (id, v, t) => sync('restore', id, v, t),
  backup: (id) => ipcRenderer.invoke('backup', id),
  recover: () => ipcRenderer.invoke('recover'),
  exportExcel: (id, v, panel) => ipcRenderer.invoke('excel', id, v, panel),
}
contextBridge.exposeInMainWorld('bmx', bridge)
