import { tr, language } from './i18n'
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronRight,
  Clock3,
  FilePlus2,
  FolderOpen,
  HardDrive,
  History,
  Search,
  Trash2,
  Workflow,
} from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Preview } from './art'
import { blank, type Project } from './model'
import { forget, recent, type Recent } from './persistence'
import { templates } from './templates'
import './start.css'

export function Brand() {
  return (
    <span className="brand">
      <svg width="33" height="34" viewBox="0 0 34 34" aria-hidden="true">
        <path fill="#008879" d="M2 9 17 1 32 9 17 17Z" />
        <path fill="#29c1aa" d="m2 13 15 8 15-8v6l-15 8-15-8Z" />
        <path fill="#006c66" d="M2 22l15 8V34L2 26Z" />
      </svg>
      Figloom
    </span>
  )
}

type Props = {
  languageButton: ReactNode
  create: (doc: Project) => void
  pick: () => void
  read: (file: File) => void
  resume: (item: Recent) => void
  back?: () => void
  active?: string
}

function dateLabel(time: number) {
  if (!time) return tr('旧版草稿')
  const date = new Date(time),
    now = new Date()
  const today = date.toDateString() === now.toDateString()
  return (
    (today ? tr('今天') : date.toLocaleDateString(language)) +
    ' ' +
    date.toLocaleTimeString(language, { hour: '2-digit', minute: '2-digit', hour12: false })
  )
}

export function Start({ create, pick, read, resume, back, active, languageButton }: Props) {
  const [entries, set] = useState<Recent[]>([])
  const [loading, load] = useState(true)
  const [error, report] = useState('')
  const [expanded, expand] = useState(false)
  const [query, filter] = useState('')
  const [drag, hover] = useState(false)
  const samples = useMemo(() => templates.slice(0, 3).map((make) => make()), [])
  useEffect(() => {
    function refresh() {
      recent()
        .then(set)
        .catch(() => report(tr('无法读取本机草稿。仍可打开文件或开始绘图，请用 Ctrl + S 保存工程。')))
        .finally(() => load(false))
    }
    refresh()
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [])
  const matches = entries.filter((item) =>
    `${item.name} ${item.file ?? ''}`.toLowerCase().includes(query.trim().toLowerCase()),
  )
  function empty() {
    const doc = blank()
    const names = new Set(entries.map((item) => item.name))
    const base = doc.name
    for (let i = 2; names.has(doc.name); i++) doc.name = `${base} ${i}`
    create(doc)
  }
  function remove(entry: Recent) {
    if (
      window.confirm(tr('删除「{0}」的本机草稿？未另存的修改将丢失。磁盘上的原文件不受影响。', entry.name))
    ) {
      forget(entry.id)
        .then(set)
        .catch(() => report(tr('无法删除本机草稿')))
    }
  }
  return (
    <section
      aria-label={tr('绘图首页')}
      className="start"
      onDragOver={(e) => {
        e.preventDefault()
        hover(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) hover(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        hover(false)
        const file = e.dataTransfer.files[0]
        if (file) read(file)
      }}
    >
      <div className="start-bar">
        <div>
          <Brand />
          <span className="divider" />
          {tr('开始')}
        </div>
        <div className="start-controls">
          {back ? (
            <button type="button" className="start-back" onClick={back}>
              <ArrowLeft />
              {tr('返回画布')}
            </button>
          ) : (
            <span className="local-workspace">
              <HardDrive />
              {tr('本机工作区')}
            </span>
          )}
          {languageButton}
        </div>
      </div>
      <div className="start-content">
        <h1>{tr('开始绘图')}</h1>
        <div className="start-actions">
          <button type="button" onClick={empty} aria-label={tr('新建空白画布')}>
            <span className="start-icon">
              <FilePlus2 />
            </span>
            <span>
              <strong>{tr('新建空白画布')}</strong>
              <small>{tr('从空白开始，自动扩展页面')}</small>
            </span>
            <ChevronRight />
          </button>
          <button type="button" onClick={pick} aria-label={tr('打开文件')}>
            <span className="start-icon">
              <FolderOpen />
            </span>
            <span>
              <strong>{tr('打开文件')}</strong>
              <small>{tr('选择或拖入 .figloom、.vsdx')}</small>
            </span>
            <kbd>Ctrl + O</kbd>
          </button>
          {entries.length > 0 && !back && (
            <button
              type="button"
              className="resume-project"
              aria-label={tr('继续上次编辑')}
              onClick={() => resume(entries[0])}
            >
              <span className="start-icon">
                <History />
              </span>
              <span>
                <strong>{tr('继续上次编辑')}</strong>
                <small title={entries[0].name}>{entries[0].name || tr('未命名工程')}</small>
              </span>
              <ChevronRight />
            </button>
          )}
        </div>
        <div className="start-section">
          <h2>{tr('最近使用')}</h2>
          {entries.length > 0 && (
            <label>
              <Search />
              <input
                type="search"
                aria-label={tr('搜索最近使用')}
                placeholder={tr('搜索工程')}
                value={query}
                onChange={(e) => filter(e.target.value)}
              />
            </label>
          )}
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {matches.length > 0 ? (
          <div className="recent-list">
            {matches.slice(0, expanded ? undefined : 4).map((item) => (
              <div className="recent-row" key={item.id}>
                <button
                  type="button"
                  className="recent-open"
                  aria-label={tr('打开 {0}', item.name)}
                  onClick={() => resume(item)}
                >
                  <span className={item.file?.toLowerCase().endsWith('.vsdx') ? 'visio-file' : ''}>
                    <Workflow />
                  </span>
                  <span>
                    <strong>
                      {item.name || tr('未命名工程')}
                      {active === item.id && <em>{tr('当前')}</em>}
                    </strong>
                    <small>{item.file ? tr('{0} · 本机副本', item.file) : tr('本机草稿')}</small>
                  </span>
                  <span>
                    {item.count} {language === 'en' && item.count === 1 ? 'object' : tr('个对象')}
                  </span>
                  <span className="recent-time">
                    <Clock3 />
                    {dateLabel(item.time)}
                  </span>
                </button>
                <button
                  className="tiny"
                  type="button"
                  title={active === item.id ? tr('当前工程正在编辑') : tr('删除本机草稿 · {0}', item.name)}
                  disabled={active === item.id}
                  onClick={() => remove(item)}
                >
                  <Trash2 />
                </button>
              </div>
            ))}
          </div>
        ) : (
          !error && (
            <div className="no-recent">
              <History />
              {loading
                ? tr('正在读取本机草稿…')
                : entries.length
                  ? tr('没有匹配的工程')
                  : tr('还没有最近使用的工程。新建或打开后，会在这里自动保存本机副本。')}
            </div>
          )
        )}
        {matches.length > 4 && (
          <button
            type="button"
            className="show-recent"
            aria-expanded={expanded}
            onClick={() => expand(!expanded)}
          >
            {expanded ? tr('收起列表') : tr('查看全部 {0} 个工程', matches.length)}
          </button>
        )}
        <div className="start-section">
          <h2>{tr('从模板开始')}</h2>
        </div>
        <div className="start-samples">
          {samples.map((doc) => (
            <button
              type="button"
              className="start-template"
              aria-label={doc.name}
              key={doc.name}
              onClick={() => create(doc)}
            >
              <span>
                <Preview doc={doc} />
              </span>
              <strong>
                {doc.name}
                <ArrowUpRight />
              </strong>
            </button>
          ))}
        </div>
      </div>
      {drag && (
        <div className="start-drop">
          <FolderOpen />
          {tr('松开以打开文件')}
        </div>
      )}
    </section>
  )
}
