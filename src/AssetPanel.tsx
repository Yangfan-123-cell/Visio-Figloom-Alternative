import { useEffect, useRef, useState } from 'react'
import {
  BookMarked,
  Download,
  FileScan,
  Plus,
  Search,
  Sparkles,
  Upload,
  X,
  Pencil,
  Trash2,
} from 'lucide-react'
import { Preview } from './art'
import { Modal } from './Dialogs'
import { PaperClip } from './PaperClip'
import { deleteAsset, localAssets, saveAssets } from './persistence'
import { clipAsset, exportAssets, libraryLimit, readAssets, type Asset } from './assets'
import { download } from './export'
import { tr } from './i18n'
import type { Project } from './model'
import './assets.css'

type Props = {
  canCollect: boolean
  collect: () => void
  draft?: Asset
  edit: (item?: Asset) => void
  place: (doc: Project) => void
  drag: (item?: Asset) => void
  redraw: (src: string) => void
  notify: (message: string) => void
}

export function Assets({ canCollect, collect, draft, edit, place, drag, redraw, notify }: Props) {
  const [items, setItems] = useState<Asset[]>([])
  const [query, search] = useState('')
  const [clip, showClip] = useState(false)
  const [busy, wait] = useState(false)
  const [problem, setProblem] = useState('')
  const upload = useRef<HTMLInputElement>(null)
  useEffect(() => {
    let canceled = false
    localAssets()
      .then((list) => {
        if (!canceled) setItems(list)
      })
      .catch(() => setProblem(tr('无法读取本机素材库')))
    return () => {
      canceled = true
    }
  }, [])
  const q = query.trim().toLowerCase()
  const matches = items.filter((item) => `${item.name} ${item.source}`.toLowerCase().includes(q))
  async function save(additions: Asset[]) {
    try {
      await saveAssets(additions)
    } catch {
      throw new Error(tr('素材保存失败，请检查本机存储空间'))
    }
    const added = new Set(additions.map((a) => a.id))
    setItems((list) => [...additions, ...list.filter((item) => !added.has(item.id))])
    search('')
    setProblem('')
  }
  async function update(item: Asset, remove = false) {
    wait(true)
    try {
      if (remove) {
        await deleteAsset(item.id)
        setItems((list) => list.filter((a) => a.id !== item.id))
      } else await save([item])
      edit()
    } catch {
      throw new Error(tr('素材库更新失败，请检查本机存储空间'))
    } finally {
      wait(false)
    }
  }
  async function read(file: File) {
    wait(true)
    try {
      if (file.size > libraryLimit) throw new Error(tr('素材包无效或超出限制'))
      const imported = readAssets(await file.text())
      await save(imported)
      notify(tr('已导入 {0} 项素材', imported.length))
    } catch (e) {
      setProblem(e instanceof Error ? e.message : tr('素材包无效或超出限制'))
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <div className="asset-tools">
        <button type="button" className="secondary" onClick={() => showClip(true)}>
          <FileScan />
          {tr('提取素材')}
        </button>
        <button
          type="button"
          className="secondary"
          disabled={!canCollect}
          title={tr('收藏选区')}
          onClick={collect}
        >
          <Plus />
          {tr('收藏选区')}
        </button>
      </div>
      <label className="search">
        <Search />
        <input placeholder={tr('搜索素材或来源')} value={query} onChange={(e) => search(e.target.value)} />
        {query && (
          <button type="button" aria-label={tr('清空搜索')} onClick={() => search('')}>
            <X />
          </button>
        )}
      </label>
      <div className="scroll asset-list">
        {problem && (
          <p className="asset-problem" role="alert">
            {problem}
          </p>
        )}
        {matches.map((item) => {
          const first = item.doc.nodes[0]
          const image =
            first?.kind === 'image' && item.doc.nodes.length === 1 && !item.doc.edges.length && first.src
          return (
            <div key={item.id} className="asset-card">
              <button
                type="button"
                className="asset-insert"
                aria-label={item.name}
                title={tr('点击插入或拖到画布')}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = 'copy'
                  e.dataTransfer.setData('application/figloom-asset', item.id)
                  drag(item)
                }}
                onDragEnd={() => drag()}
                onClick={() => place(item.doc)}
              >
                <Preview doc={item.doc} />
              </button>
              <div className="asset-detail">
                <div>
                  <b className="ellipsis" title={item.name}>
                    {item.name}
                  </b>
                  <small className="ellipsis" title={item.source}>
                    {item.source || tr('本机素材')}
                  </small>
                </div>
                {image && (
                  <button
                    type="button"
                    className="tiny"
                    title={tr('用 Codex 重绘')}
                    aria-label={tr('用 Codex 重绘')}
                    onClick={() => redraw(image)}
                  >
                    <Sparkles />
                  </button>
                )}
                <button
                  type="button"
                  className="tiny"
                  title={tr('管理素材')}
                  aria-label={tr('管理素材')}
                  onClick={() => edit(item)}
                >
                  <Pencil />
                </button>
              </div>
            </div>
          )
        })}
        {!items.length && !problem && (
          <div className="asset-empty">
            <BookMarked />
            <b>{tr('跨工程复用素材')}</b>
            <p>{tr('从 PDF 或图片中框选局部，或在画布上选中图形和连线后收藏。')}</p>
          </div>
        )}
        {!!items.length && !matches.length && <div className="quiet">{tr('没有匹配的素材')}</div>}
      </div>
      <div className="asset-bar">
        <input
          ref={upload}
          type="file"
          hidden
          accept=".figlib"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void read(f)
            e.target.value = ''
          }}
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => upload.current?.click()}
          title={tr('导入素材包')}
        >
          <Upload />
          {tr('导入素材包')}
        </button>
        <button
          type="button"
          disabled={busy || !matches.length}
          title={tr('导出当前列表为 .figlib')}
          onClick={() => {
            try {
              download(exportAssets(matches), 'Figloom.figlib')
            } catch (e) {
              if (e instanceof Error) notify(e.message)
            }
          }}
        >
          <Download />
          {q ? tr('导出结果') : tr('导出素材包')}
        </button>
      </div>
      {clip && (
        <PaperClip onClose={() => showClip(false)} onSave={async (input) => save([clipAsset(input)])} />
      )}
      {draft && (
        <AssetEditor
          key={draft.id}
          item={draft}
          existing={items.some((a) => a.id === draft.id)}
          busy={busy}
          close={() => edit()}
          update={update}
        />
      )}
    </>
  )
}

function AssetEditor({
  item,
  existing,
  busy,
  close,
  update,
}: {
  item: Asset
  existing: boolean
  busy: boolean
  close: () => void
  update: (item: Asset, remove?: boolean) => Promise<void>
}) {
  const [name, setName] = useState(item.name)
  const [source, setSource] = useState(item.source)
  const [confirm, setConfirm] = useState(false)
  const [error, fail] = useState('')
  const save = (remove = false) =>
    update({ ...item, name: name.trim(), source: source.trim() }, remove).catch((e) => fail(e.message))
  return (
    <Modal title={existing ? tr('管理素材') : tr('收藏选区')} close={close} busy={busy}>
      <form
        className="asset-edit"
        onSubmit={(e) => {
          e.preventDefault()
          if (!busy && !confirm && name.trim()) void save()
        }}
      >
        {error && (
          <p className="asset-problem" role="alert">
            {error}
          </p>
        )}
        <div className="asset-preview">
          <Preview doc={item.doc} />
        </div>
        <label>
          {tr('素材名')}
          <input data-focus maxLength={120} required value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          {tr('素材来源')}
          <input maxLength={300} value={source} onChange={(e) => setSource(e.target.value)} />
        </label>
        {confirm ? (
          <div className="spread">
            <button type="button" className="secondary" onClick={() => setConfirm(false)}>
              {tr('取消')}
            </button>
            <button
              type="button"
              className="secondary asset-danger"
              disabled={busy}
              onClick={() => save(true)}
            >
              {tr('确认从素材库删除')}
            </button>
          </div>
        ) : (
          <div className="spread">
            {existing ? (
              <button
                type="button"
                className="tiny asset-danger"
                title={tr('删除素材')}
                aria-label={tr('删除素材')}
                onClick={() => setConfirm(true)}
              >
                <Trash2 />
              </button>
            ) : (
              <small>{tr('仅保存在本机浏览器')}</small>
            )}
            <button type="submit" className="primary" disabled={busy || !name.trim()}>
              {tr('保存')}
            </button>
          </div>
        )}
      </form>
    </Modal>
  )
}
