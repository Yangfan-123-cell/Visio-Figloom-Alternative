import { tr } from './i18n'
import { uid, type Project } from './model'
import { parseProject } from './parse'
import type { Workspace, DiskFile } from './projectFile'
import type { Asset } from './assets'

export type Entry = { id: string; file?: string; source?: string; disk?: DiskFile }
export type Recent = Entry & { name: string; time: number; count: number }

const database = new Promise<IDBDatabase>((resolve, reject) => {
  const request = indexedDB.open('figloom-local', 1)
  request.onupgradeneeded = () => request.result.createObjectStore('drafts')
  request.onerror = () => reject(request.error)
  request.onsuccess = () => resolve(request.result)
})

// 保留原有库版本，升级时即使旧窗口仍在运行也能读取草稿。不同安装目录各自保存。
const key = location.pathname
const indexKey = `${key}#recent`
const storageKey = (id: string) => `${key}#doc:${id}`
const viewKey = (id: string) => `${key}#view:${id}`
const summary = (entry: Entry, doc: Project, time: number): Recent => ({
  ...entry,
  name: doc.name,
  time,
  count: doc.nodes.length + doc.edges.length,
})

async function transaction<T>(
  work: (store: IDBObjectStore, done: (value: T) => void) => void,
  mode: IDBTransactionMode = 'readonly',
) {
  const db = await database
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction('drafts', mode)
    let result: T
    tx.oncomplete = () => resolve(result)
    tx.onabort = () => reject(tx.error ?? new Error(tr('本地存储操作失败')))
    work(tx.objectStore('drafts'), (value) => {
      result = value
    })
  })
}

// 列表和快照在同一事务更新，避免快速切换、多个窗口同时保存时丢掉另一份工程。
function change(update: (list: Recent[], store: IDBObjectStore) => Recent[]) {
  return transaction<Recent[]>((store, done) => {
    const req = store.get(indexKey)
    req.onsuccess = () => {
      const save = (items: Recent[]) => {
        const next = update(items, store)
        if (next !== req.result) {
          try {
            store.put(next, indexKey)
          } catch (error) {
            // 某些浏览器能写文件但不能持久化文件句柄，仍需保留草稿。
            if (!(error instanceof DOMException && error.name === 'DataCloneError')) throw error
            store.put(
              next.map((item) => ({ ...item, disk: undefined })),
              indexKey,
            )
          }
        }
        done(next)
      }
      if (req.result) {
        save(req.result)
        return
      }
      const legacy = [store.get(key), store.get(`${key}#previous`)]
      legacy[1].onsuccess = () => {
        const migrated: Recent[] = []
        for (const old of legacy) {
          if (!old.result) continue
          try {
            const doc = parseProject(old.result)
            const entry = { id: uid() }
            migrated.push(summary(entry, doc, 0))
            store.put(old.result, storageKey(entry.id))
          } catch (error) {
            console.warn(tr('旧草稿读取失败，已保留原记录'), error)
          }
        }
        save(migrated)
      }
    }
  }, 'readwrite')
}

export const recent = () => change((list) => list)

// 素材和工程使用不同类型的键。逐项写入，导入时整个素材包共用一次事务。
const assetKey = (id: string) => [key, 'assets', id]
export function localAssets() {
  return transaction<Asset[]>((store, done) => {
    const req = store.getAll(IDBKeyRange.bound(assetKey(''), assetKey('\uffff')))
    req.onsuccess = () => done(req.result.sort((a, b) => b.time - a.time))
  })
}
export function saveAssets(items: Asset[]) {
  return transaction<void>((store, done) => {
    const time = Date.now()
    for (const item of items) store.put({ ...item, time }, assetKey(item.id))
    done()
  }, 'readwrite')
}
export function deleteAsset(id: string) {
  return transaction<void>((store, done) => {
    store.delete(assetKey(id))
    done()
  }, 'readwrite')
}

export const forget = (id: string) =>
  change((list, store) => {
    store.delete(storageKey(id))
    store.delete(viewKey(id))
    return list.filter((entry) => entry.id !== id)
  })

export async function restore(id: string) {
  const raw = await transaction<string | undefined>((store, done) => {
    const req = store.get(storageKey(id))
    req.onsuccess = () => done(req.result)
  })
  if (!raw) throw new Error(tr('找不到这份本机副本，请重新打开原文件'))
  return parseProject(raw)
}

// 单独写入视图，滚轮缩放和拖动画布时无需重复序列化图片。
export function rememberView(id: string, workspace: Workspace) {
  return transaction<void>((store, done) => {
    store.put(workspace, viewKey(id))
    done()
  }, 'readwrite')
}
export function restoreView(id: string) {
  return transaction<Workspace | undefined>((store, done) => {
    const req = store.get(viewKey(id))
    req.onsuccess = () => done(req.result)
  })
}

export function autosave(doc: Project, entry: Entry) {
  const raw = JSON.stringify(doc)
  return change((list, store) => {
    store.put(raw, storageKey(entry.id))
    return [summary(entry, doc, Date.now()), ...list.filter((item) => item.id !== entry.id)]
  })
}
