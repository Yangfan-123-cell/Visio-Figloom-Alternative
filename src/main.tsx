import { tr, type Message, changeLanguage, language } from './i18n'
import { useCallback, useState, useRef, useLayoutEffect, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ChevronDown,
  Download,
  Undo2,
  Redo2,
  HardDrive,
  CloudOff,
  Loader,
  PanelLeft,
  PanelRight,
  Pencil,
  Plus,
  Minus,
  Scan,
  LayoutTemplate,
  Keyboard,
  Sparkles,
  Globe,
  FilePlus2,
  FolderOpen,
  Save,
  Check,
  Menu,
  House,
  FileText,
} from 'lucide-react'
import {
  blank,
  duplicate,
  labels,
  move,
  node,
  remove,
  uid,
  type Kind,
  type Project,
  type Shape,
} from './model'
import { Brand, Start } from './Start'
import { readVisio, type VisioFile } from './visioFile'
import { Board } from './Board'
import { Properties } from './Properties'
import { Library } from './Library'
import { Assets } from './AssetPanel'
import { Assistant } from './Assistant'
import { collectAsset, diagramCenter, insertFragment, type Asset } from './assets'
import { Dialogs, Modal } from './Dialogs'
import { readProject } from './parse'
import { desktopRequest } from './desktop'
import { desktopAI, resumeAI, type AIState } from './aiSession'
import {
  canceled,
  diskFile,
  downloadProject,
  saveProject,
  selectFile,
  type DiskFile,
  type Workspace,
} from './projectFile'
import { recent, restore, autosave, rememberView, restoreView, type Entry, type Recent } from './persistence'
import { defaultSettings, fit, loadImage, scaleOf, toWorld, zoomAt, type Mode, type Tool } from './editor'
import type { Point } from './routing'
import './style.css'

import { Ribbon, tabs, type Tab } from './Ribbon'
import { formatNode, type Format } from './format'
import { paperBounds, expandPaper } from './expand'
const commands: Record<string, [Message, string?, ReactNode?]> = {
  home: ['首页与最近使用', '', <House key="home" />],
  new: ['新建画布', '', <FilePlus2 key="FilePlus2" />],
  templates: ['模板库', '', <LayoutTemplate key="LayoutTemplate" />],
  open: ['打开工程', 'Ctrl O', <FolderOpen key="FolderOpen" />],
  save: ['保存工程', 'Ctrl S', <Save key="Save" />],
  saveAs: ['另存为…', 'Ctrl Shift S', <FileText key="saveAs" />],
  copyFile: ['下载工程副本', '', <Download key="backup" />],
  export: ['导出图形', 'Ctrl E', <Download key="Download" />],
  undo: ['撤销', 'Ctrl Z'],
  redo: ['重做', 'Ctrl Y'],
  cut: ['剪切', 'Ctrl X'],
  copy: ['复制', 'Ctrl C'],
  paste: ['粘贴', 'Ctrl V'],
  duplicate: ['创建副本', 'Ctrl D'],
  delete: ['删除', 'Del'],
  all: ['全选', 'Ctrl A'],
  group: ['组合', 'Ctrl G'],
  ungroup: ['取消组合', 'Ctrl Shift G'],
  front: ['置于顶层'],
  back: ['置于底层'],
  restore: ['恢复上个草稿'],
  fit: ['适应画布', 'Ctrl 0'],
  left: ['图形库'],
  right: ['属性面板'],
  grid: ['画布网格'],
  snap: ['智能吸附'],
  help: ['快捷键', '?'],
  rename: ['重命名'],
  collect: ['收藏选区'],
}
const menus: Record<string, string[]> = {
  文件: [
    'home',
    'new',
    'templates',
    'open',
    '-',
    'save',
    'saveAs',
    'copyFile',
    '-',
    'restore',
    'rename',
    'export',
  ],
  编辑: ['undo', 'redo', '-', 'cut', 'copy', 'paste', 'duplicate', 'delete', '-', 'all', 'group', 'ungroup'],
  视图: ['fit', 'left', 'right', '-', 'grid', 'snap', '-', 'help'],
  context: [
    'cut',
    'copy',
    'paste',
    'duplicate',
    'collect',
    '-',
    'group',
    'ungroup',
    'front',
    'back',
    'delete',
  ],
}
const keyMap: Record<string, string> = {
  a: 'all',
  x: 'cut',
  c: 'copy',
  v: 'paste',
  d: 'duplicate',
  o: 'open',
  s: 'save',
  e: 'export',
  z: 'undo',
  y: 'redo',
  g: 'group',
  '0': 'fit',
}
const toolMap: Record<string, Tool> = {
  v: 'select',
  h: 'hand',
  r: 'rect',
  o: 'ellipse',
  d: 'diamond',
  l: 'link',
  t: 'text',
  f: 'math',
}
function App() {
  const [initial] = useState(blank)
  const [home, setHome] = useState(true)
  const [entry, setEntry] = useState<Entry>()
  const [reading, setReading] = useState(false)
  const [choice, setChoice] = useState<{ file: File; drawing: VisioFile }>()
  const [warning, warn] = useState<Message[]>([])
  const [locale, setLocale] = useState(language)
  const [timeline, setTimeline] = useState<{ past: Project[]; now: Project; next: Project[] }>({
    past: [],
    now: initial,
    next: [],
  })
  const doc = timeline.now
  const [ids, select] = useState<string[]>([])
  const [mode, setMode] = useState<Mode>({ tool: 'select', line: 'elbow' })
  const [tab, setTab] = useState<Tab>('开始')
  const [defaults, setDefaults] = useState<Format>({})
  const [settings, setSettings] = useState(defaultSettings)
  const [view, setView] = useState(fit)
  const [stage, resize] = useState({ w: 1080, h: 800 })
  const [space, hold] = useState(false)
  const [menu, show] = useState('')
  const [dialog, open] = useState('')
  const [pending, stageNode] = useState<Shape>()
  const generation = useRef(0)
  const latest = useRef({ insert, replace, read })
  useLayoutEffect(() => {
    latest.current = { insert, replace, read }
  })
  const [toast, tell] = useState('')
  const [left, toggleLeft] = useState(window.innerWidth > 870)
  const [right, toggleRight] = useState(window.innerWidth > 1070)
  const [assistant, showAssistant] = useState(false)
  const [ai, setAI] = useState<AIState>({ mode: 'browser' })
  const [reference, setReference] = useState<{ src: string }>()
  const [libraryTab, changeLibraryTab] = useState(0)
  const [asset, editAsset] = useState<Asset>()
  const draggedAsset = useRef<Asset | undefined>(undefined)
  const [writing, setWriting] = useState(false)
  const [saved, status] = useState('saved')
  const [context, at] = useState({ x: 0, y: 0 })
  const [epoch, resetDrag] = useState(0)
  const timeout = useRef<number>(0)
  const clipboard = useRef<{ doc: Project; ids: string[]; offset: number } | null>(null)
  const canvas = useRef<HTMLDivElement>(null)
  const svg = useRef<SVGSVGElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const image = useRef<HTMLInputElement>(null)
  const scale = scaleOf(doc, stage) * view.zoom
  const notify = useCallback((s: string) => {
    tell(s)
    window.clearTimeout(timeout.current)
    timeout.current = window.setTimeout(() => tell(''), 3300)
  }, [])
  useLayoutEffect(() => {
    if (home) return
    const target = canvas.current
    if (!target) return
    // 首帧即使用实际工作区，避免首次点击和首次 ResizeObserver 通知之间的坐标偏移。
    resize({ w: target.clientWidth, h: target.clientHeight })
    const narrow = window.matchMedia('(max-width: 870px)')
    function hidePanels() {
      if (narrow.matches && !document.querySelector('dialog[open]')) {
        toggleLeft(false)
        toggleRight(false)
        showAssistant(false)
      }
    }
    narrow.addEventListener('change', hidePanels)
    const observer = new ResizeObserver(([entry]) =>
      resize({ w: entry.contentRect.width, h: entry.contentRect.height }),
    )
    observer.observe(target)
    function prevent(e: WheelEvent) {
      if (e.ctrlKey) e.preventDefault()
    }
    target.addEventListener('wheel', prevent, { passive: false })
    return () => {
      observer.disconnect()
      narrow.removeEventListener('change', hidePanels)
      target.removeEventListener('wheel', prevent)
    }
  }, [home])
  useLayoutEffect(() => {
    if (!entry || home) return
    rememberView(entry.id, { view, settings }).catch(() => notify(tr('未能记住视图位置，请手动保存工程')))
  }, [entry, home, view, settings, notify])
  const lastSaved = useRef<Project | undefined>(undefined)
  useLayoutEffect(() => {
    document.title =
      home || !entry ? (locale === 'en' ? 'Home · Figloom' : '开始 · Figloom') : `${doc.name} · Figloom`
  }, [home, entry, locale, doc.name])
  useLayoutEffect(() => {
    if (home || !entry) return
    if (doc.autoExpand !== false) {
      // 以实际字形的边界补足图元框。大字号、多行和连线标签可能超出其几何边界。
      const box = svg.current?.querySelector<SVGGElement>('g[data-content]')?.getBBox()
      const paper = paperBounds(doc, box && { x: box.x, y: box.y, w: box.width, h: box.height })
      const grown = expandPaper(doc, paper)
      if (grown !== doc) {
        // 在绘制首帧前同步纸张和视口，一次拖动与随之发生的扩纸共用一次撤销。
        setView((v) => {
          if (!lastSaved.current) return fit
          const previousScale = v.zoom * scaleOf(doc, stage)
          return {
            zoom: previousScale / scaleOf(grown, stage),
            x: v.x + (paper.x + (paper.w - doc.width) / 2) * previousScale,
            y: v.y + (paper.y + (paper.h - doc.height) / 2) * previousScale,
          }
        })
        setTimeline((t) => ({ ...t, now: grown }))
        return
      }
    }
    if (doc === lastSaved.current) return
    lastSaved.current = doc
    status('saving')
    autosave(doc, entry)
      .then(() => {
        if (doc === lastSaved.current) status('saved')
      })
      .catch(() => {
        if (doc !== lastSaved.current) return
        status('error')
        notify(tr('自动保存失败，请用 Ctrl S 保存工程文件'))
      })
  }, [doc, notify, stage, entry, home])

  function commit(next: Project, selection?: string[]) {
    setTimeline((t) => (next === t.now ? t : { past: [...t.past.slice(-79), t.now], now: next, next: [] }))
    if (selection) select(selection)
  }
  function reset() {
    setMode({ ...mode, tool: 'select' })
  }
  function replace(
    next: Project,
    nextEntry: Entry = { id: uid() },
    notice: Message[] = [],
    workspace?: Workspace,
  ) {
    if (
      entry &&
      saved === 'error' &&
      !window.confirm(tr('当前草稿未能自动保存。切换工程将丢失未保存到文件的修改，仍要继续吗？'))
    )
      return
    generation.current++
    showAssistant(false)
    setReference(undefined)
    editAsset(undefined)
    lastSaved.current = undefined
    setEntry(nextEntry)
    setHome(false)
    status('saving')
    setTimeline({ past: [], now: next, next: [] })
    select([])
    warn(notice)
    tell('')
    reset()
    setView(workspace?.view ?? fit)
    setSettings(workspace?.settings ?? defaultSettings)
    resetDrag((x) => x + 1)
  }
  async function resume(item: Recent) {
    if (item.id === entry?.id) {
      setHome(false)
      return
    }
    setReading(true)
    try {
      const [doc, workspace] = await Promise.all([restore(item.id), restoreView(item.id)])
      latest.current.replace(
        doc,
        { id: item.id, file: item.file, source: item.source, disk: item.disk },
        [],
        workspace,
      )
    } catch (e) {
      notify(e instanceof Error ? e.message : tr('无法读取本机草稿'))
    } finally {
      setReading(false)
    }
  }
  function openText(id: string) {
    open(`text:${id}`)
  }
  function lock(id: string) {
    commit({ ...doc, nodes: doc.nodes.map((n) => (n.id === id ? { ...n, locked: !n.locked } : n)) })
  }
  function insert(k: Kind, p?: Point, options: Partial<Shape> = {}) {
    if (!Object.hasOwn(labels, k)) return
    const point = p ?? toWorld({ x: stage.w / 2, y: stage.h / 2 }, view, doc, stage)
    const n = formatNode(node(k, options), defaults)
    n.x = options.x ?? Math.round(point.x - n.w / 2)
    n.y = options.y ?? Math.round(point.y - n.h / 2)
    if (!p)
      while (doc.nodes.some((s) => s.x === n.x && s.y === n.y)) {
        n.x += 20
        n.y += 20
      }
    reset()
    if (k === 'text' || k === 'math') {
      stageNode(n)
      openText(n.id)
    } else commit({ ...doc, nodes: [...doc.nodes, n] }, [n.id])
  }
  function add(k: Kind, p?: Point, options?: Partial<Shape>) {
    if (k === 'image') image.current?.click()
    else insert(k, p, options)
  }
  function place(part: Project, point?: Point, diagram = false) {
    const center = diagram
      ? diagramCenter(doc, part)
      : (point ?? toWorld({ x: stage.w / 2, y: stage.h / 2 }, view, doc, stage))
    if (!center) {
      notify(tr('固定页面放不下这张图，请先开启自动扩展或调大页面'))
      return
    }
    const result = insertFragment(doc, part, center, !!point)
    reset()
    if (diagram) {
      // 先扩纸再适配视口，防止较大的生成图在插入后跑到可见区域外。
      commit(expandPaper(result.doc, paperBounds(result.doc)), result.ids)
      setView(fit)
      if (window.innerWidth <= 870) showAssistant(false)
    } else {
      commit(result.doc, result.ids)
      if (window.innerWidth <= 870) toggleLeft(false)
    }
  }
  function openAssistant() {
    if (window.innerWidth <= 870) toggleLeft(false)
    showAssistant(true)
  }
  async function imported(
    f: File,
    project: Project,
    notice: Message[] = [],
    page = 0,
    workspace?: Workspace,
    disk?: DiskFile,
  ) {
    const source = JSON.stringify([f.name, f.size, f.lastModified, page])
    // 再次选中完全相同的文件时复用记录。修改过的本机副本另行保留。
    let id: string = uid()
    try {
      const item = (await recent()).find((e) => e.source === source)
      if (item && JSON.stringify(await restore(item.id)) === JSON.stringify(project)) id = item.id
    } catch (error) {
      console.warn(tr('无法核对最近工程，将打开独立副本'), error)
    }
    latest.current.replace(project, { id, file: f.name, source, disk }, notice, workspace)
  }
  async function choosePage(file: File, drawing: VisioFile, index: number) {
    setReading(true)
    try {
      const { doc, warning } = drawing.open(index)
      await imported(file, doc, warning, index)
      setChoice(undefined)
    } catch (e) {
      setChoice(undefined)
      notify(e instanceof Error ? e.message : tr('无法打开 Visio 页面'))
    } finally {
      setReading(false)
    }
  }
  async function read(input: File | Promise<File>, p?: Point, handle?: FileSystemFileHandle) {
    if (reading) return
    try {
      const atStart = generation.current
      if (input instanceof Promise) setReading(true)
      const f = await input
      if (/\.(json|figloom)$/i.test(f.name)) {
        setReading(true)
        const { project, workspace } = readProject(await f.text())
        const target = handle && /\.figloom$/i.test(f.name) ? diskFile(handle, f) : undefined
        if (generation.current === atStart) await imported(f, project, [], 0, workspace, target)
      } else if (/\.vsdx$/i.test(f.name)) {
        setReading(true)
        const drawing = await readVisio(f)
        if (generation.current !== atStart) return
        if (drawing.pages.length === 1) await choosePage(f, drawing, 0)
        else setChoice({ file: f, drawing })
      } else if (home || /\.vsd[m]?$/i.test(f.name)) {
        throw new Error(tr('请选择 .figloom.json、.figloom 或 .vsdx 文件'))
      } else {
        const bitmap = await loadImage(f)
        if (generation.current === atStart) latest.current.insert('image', p, bitmap)
      }
    } catch (e) {
      notify(e instanceof Error ? e.message : tr('无法读取文件'))
    } finally {
      setReading(false)
    }
  }
  useLayoutEffect(() => {
    const launch = desktopRequest((ticket) => desktopAI(ticket, setAI))
    if (!launch) {
      resumeAI(setAI)
      return
    }
    void launch
      .then((file) => {
        if (file && !generation.current) void latest.current.read(file)
      })
      .catch((error: Error) => {
        setAI({ mode: 'failed' })
        notify(error.message)
      })
  }, [notify])
  async function pick() {
    try {
      const picked = await selectFile()
      if (picked) await read(picked.file, undefined, picked.handle)
      else file.current?.click()
    } catch (e) {
      if (canceled(e)) return
      if (e instanceof DOMException && e.name === 'SecurityError') file.current?.click()
      else notify(tr('无法打开文件选择器，可将工程拖入窗口'))
    }
  }
  async function write(asCopy: boolean) {
    if (!entry || writing) return
    const generationAtStart = generation.current
    setWriting(true)
    try {
      const filename = entry.file && /\.figloom$/i.test(entry.file) ? entry.file : undefined
      const disk = await saveProject(doc, { view, settings }, asCopy ? undefined : entry.disk, filename)
      if (generationAtStart !== generation.current) return
      if (!disk) {
        notify(tr('已下载 .figloom 工程副本'))
        return
      }
      const { name } = disk.handle
      const source = JSON.stringify([name, disk.size, disk.modified, 0])
      lastSaved.current = undefined
      setEntry({ ...entry, disk, file: name, source })
      notify(tr('已保存工程 · {0}', name))
    } catch (e) {
      if (canceled(e)) return
      if (e instanceof DOMException) {
        notify(
          e.name === 'NotFoundError'
            ? tr('原文件已移动或删除，请使用「另存为」')
            : tr('无法写入文件，请使用「另存为」或「下载工程副本」'),
        )
      } else notify(e instanceof Error ? e.message : tr('保存失败，请另存工程'))
    } finally {
      setWriting(false)
    }
  }
  function action(key: string) {
    show('')
    const chosen = doc.nodes.filter((n) => ids.includes(n.id))
    const unlocked = ids.filter((id) => !chosen.find((n) => n.id === id)?.locked)
    switch (key) {
      case 'home':
        hold(false)
        setHome(true)
        break
      case 'restore':
        void recent()
          .then((list) => {
            const item = list.find((d) => d.id !== entry?.id)
            if (item) void resume(item)
            else notify(tr('没有上一个草稿'))
          })
          .catch(() => notify(tr('无法读取上一个草稿')))
        break
      case 'new':
        replace(blank())
        break
      case 'open':
        void pick()
        break
      case 'save':
      case 'saveAs':
        void write(key === 'saveAs')
        break
      case 'copyFile':
        downloadProject(doc, { view, settings })
        break
      case 'templates':
      case 'help':
      case 'export':
      case 'rename':
        open(key)
        break
      case 'undo':
      case 'redo': {
        const { past, now, next } = timeline
        if (key === 'undo' && past.length)
          setTimeline({ now: past[past.length - 1], past: past.slice(0, -1), next: [now, ...next] })
        else if (key === 'redo' && next.length)
          setTimeline({ now: next[0], past: [...past, now], next: next.slice(1) })
        else return
        const dest = key === 'undo' ? past.at(-1) : next[0]
        if (dest && (dest.width !== doc.width || dest.height !== doc.height)) setView(fit)
        resetDrag((x) => x + 1)
        select([])
        break
      }
      case 'all':
        select([...doc.nodes.filter((n) => !n.locked), ...doc.edges].map((n) => n.id))
        break
      case 'copy':
      case 'cut':
        if (!ids.length) break
        clipboard.current = { ids, doc, offset: 24 }
        if (key === 'cut') commit(remove(doc, unlocked), [])
        else notify(tr('已复制所选对象'))
        break
      case 'duplicate':
      case 'paste': {
        const source = key === 'paste' ? clipboard.current : { doc, ids, offset: 24 }
        if (!source) {
          notify(tr('请先复制图形'))
          break
        }
        if (!source.ids.length) break
        const result = duplicate(doc, source.doc, source.ids, source.offset)
        source.offset += 24
        commit(result.doc, result.ids)
        break
      }
      case 'delete':
        if (unlocked.length) commit(remove(doc, unlocked), [])
        break
      case 'group':
      case 'ungroup': {
        if (key === 'group' && chosen.length < 2) break
        const group = key === 'group' ? uid() : undefined
        const groups = chosen.map((n) => n.group).filter(Boolean)
        commit({
          ...doc,
          nodes: doc.nodes.map((n) =>
            unlocked.includes(n.id) || (!group && groups.includes(n.group)) ? { ...n, group } : n,
          ),
        })
        break
      }
      case 'front':
      case 'back': {
        const other = doc.nodes.filter((n) => !ids.includes(n.id))
        commit({ ...doc, nodes: key === 'front' ? [...other, ...chosen] : [...chosen, ...other] })
        break
      }
      case 'fit':
        setView(fit)
        break
      case 'collect':
        try {
          editAsset(collectAsset(doc, ids))
          changeLibraryTab(1)
          toggleLeft(true)
          if (window.innerWidth <= 870) {
            toggleRight(false)
            showAssistant(false)
          }
        } catch (e) {
          if (e instanceof Error) notify(e.message)
        }
        break
      case 'assistant':
        if (assistant) showAssistant(false)
        else openAssistant()
        break
      case 'left':
        if (!left && window.innerWidth <= 870) {
          toggleRight(false)
          showAssistant(false)
        }
        toggleLeft(!left)
        break
      case 'right':
        if (assistant) {
          showAssistant(false)
          toggleRight(true)
          break
        }
        if (!right && window.innerWidth <= 870) toggleLeft(false)
        toggleRight(!right)
        break
      case 'grid':
      case 'snap':
        setSettings({ ...settings, [key]: !settings[key] })
        break
    }
  }
  // 画面与快捷键同步更新。异步打开工程后立刻 Ctrl S 也必须保存刚显示的版本。
  useLayoutEffect(() => {
    if (reading || choice) return
    if (home) {
      function startKey(e: KeyboardEvent) {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
          e.preventDefault()
          void pick()
        }
        if (e.key === 'Escape' && entry) setHome(false)
      }
      window.addEventListener('keydown', startKey)
      return () => window.removeEventListener('keydown', startKey)
    }
    function down(e: KeyboardEvent) {
      if (document.querySelector('.cp-panel,dialog[open]')) return

      if (e.key === 'Escape') {
        show('')
        if (dialog) return
        select([])
        reset()
        resetDrag((x) => x + 1)
        return
      }
      if (
        dialog ||
        e.isComposing ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      )
        return
      const key = e.key.toLowerCase()
      if (e.ctrlKey || e.metaKey) {
        if (key === 'v' || key === 'c' || key === 'x') return
        if (!keyMap[key]) return
        e.preventDefault()
        const shifted: Record<string, string> = { z: 'redo', g: 'ungroup', s: 'saveAs' }
        action(e.shiftKey && shifted[key] ? shifted[key] : keyMap[key])
      } else if (e.code === 'Space') {
        e.preventDefault()
        hold(true)
      } else if (key === 'delete' || key === 'backspace') {
        e.preventDefault()
        action('delete')
      } else if (key.startsWith('arrow') && ids.length) {
        e.preventDefault()
        const delta = e.shiftKey ? 10 : 1
        commit(
          move(
            doc,
            ids,
            key === 'arrowleft' ? -delta : key === 'arrowright' ? delta : 0,
            key === 'arrowup' ? -delta : key === 'arrowdown' ? delta : 0,
          ),
        )
      } else if (toolMap[key]) setMode({ ...mode, tool: toolMap[key] })
      else if (key === '?') open('help')
    }
    function up(e: KeyboardEvent) {
      if (e.code === 'Space') hold(false)
    }
    function release() {
      hold(false)
    }
    function copy(e: ClipboardEvent) {
      if (
        dialog ||
        document.querySelector('dialog[open]') ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        !ids.length
      )
        return
      e.preventDefault()
      e.clipboardData?.setData('text/plain', `Figloom · ${doc.name}`)
      action(e.type)
    }
    function paste(e: ClipboardEvent) {
      if (
        dialog ||
        document.querySelector('dialog[open]') ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      )
        return
      const img = e.clipboardData?.files[0]
      if (img?.type.startsWith('image/')) void read(img)
      else action('paste')
    }
    function outside(e: PointerEvent) {
      if (!(e.target as Element).closest('.has-menu,.popup')) show('')
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', release)
    window.addEventListener('copy', copy)
    window.addEventListener('cut', copy)
    window.addEventListener('paste', paste)
    window.addEventListener('pointerdown', outside)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', release)
      window.removeEventListener('copy', copy)
      window.removeEventListener('cut', copy)
      window.removeEventListener('paste', paste)
      window.removeEventListener('pointerdown', outside)
    }
  })
  const disabled = (key: string) =>
    (writing && (key === 'save' || key === 'saveAs')) ||
    (key === 'undo' && !timeline.past.length) ||
    (key === 'redo' && !timeline.next.length) ||
    (key === 'paste' && !clipboard.current) ||
    (['copy', 'cut', 'duplicate', 'collect', 'delete', 'ungroup', 'front', 'back'].includes(key) &&
      !ids.length) ||
    (key === 'group' && ids.length < 2)
  function popup(k: string) {
    const checks: Record<string, boolean> = { left, right, grid: settings.grid, snap: settings.snap }
    return (
      <div
        className="popup"
        style={
          k === 'context'
            ? {
                position: 'fixed',
                left: Math.min(context.x, window.innerWidth - 215),
                top: Math.max(0, Math.min(context.y, window.innerHeight - 386)),
              }
            : undefined
        }
      >
        {menus[k].map((key, i) =>
          key === '-' ? (
            <hr key={`before-${menus[k][i + 1]}`} />
          ) : (
            <button type="button" key={key} disabled={disabled(key)} onClick={() => action(key)}>
              {commands[key][2]}
              {tr(commands[key][0])}
              <small>{checks[key] ? <Check /> : commands[key][1]}</small>
            </button>
          ),
        )}
      </div>
    )
  }
  const toggle = (k: string) => show(menu === k ? '' : k)
  const nextLocale = locale === 'en' ? 'zh-CN' : 'en'
  const languageButton = (
    <button
      className="language-switch"
      type="button"
      lang={nextLocale}
      title={nextLocale === 'en' ? 'Switch to English' : '切换到简体中文'}
      onClick={() => {
        changeLanguage(nextLocale)
        setLocale(nextLocale)
        tell('')
      }}
    >
      <Globe aria-hidden="true" />
      {nextLocale === 'en' ? 'English' : '简体中文'}
    </button>
  )
  return (
    <>
      {home ? (
        <Start
          languageButton={languageButton}
          create={replace}
          pick={pick}
          read={read}
          resume={resume}
          active={entry?.id}
          back={entry ? () => setHome(false) : undefined}
        />
      ) : (
        <>
          <header>
            <button
              type="button"
              title={tr('返回首页与最近使用')}
              aria-label={tr('返回首页')}
              onClick={() => action('home')}
            >
              <Brand />
            </button>
            <i className="divider" />
            <nav>
              {(['文件', ...tabs, '编辑', '视图'] as const).map((k) =>
                tabs.includes(k as Tab) ? (
                  <button
                    type="button"
                    key={k}
                    className="tab-button"
                    aria-pressed={tab === k}
                    onClick={() => {
                      show('')
                      setTab(k as Tab)
                    }}
                  >
                    {tr(k)}
                  </button>
                ) : (
                  <div key={k} className="has-menu">
                    <button
                      type="button"
                      className={`menu-toggle ${menu === k ? 'active' : ''}`}
                      aria-label={tr(k)}
                      onClick={() => toggle(k)}
                    >
                      <span>{tr(k)}</span>
                      {k === '文件' ? <Menu className="compact" /> : null}
                      <ChevronDown />
                    </button>
                    {menu === k && popup(k)}
                  </div>
                ),
              )}
            </nav>
            <button type="button" className="title" title={tr('重命名')} onClick={() => action('rename')}>
              <span>{doc.name}</span>
              <Pencil />
            </button>
            <div className="actions">
              <button
                type="button"
                className="tiny"
                title={tr('撤销  Ctrl Z')}
                disabled={disabled('undo')}
                onClick={() => action('undo')}
              >
                <Undo2 />
              </button>
              <button
                type="button"
                className="tiny"
                title={tr('重做  Ctrl Y')}
                disabled={disabled('redo')}
                onClick={() => action('redo')}
              >
                <Redo2 />
              </button>
              <i className="divider" />
              <span className={`save ${saved}`} title={tr('草稿自动保存在本机，可从首页继续编辑')}>
                {saved === 'error' ? <CloudOff /> : saved === 'saved' ? <HardDrive /> : <Loader />}
                <span>
                  {saved === 'error'
                    ? tr('草稿保存失败')
                    : saved === 'saved'
                      ? tr('草稿已保存')
                      : tr('草稿保存中')}
                </span>
              </span>
              <button
                type="button"
                className="ai-toggle"
                aria-pressed={assistant}
                aria-label={tr('AI 绘图')}
                title={tr('AI 绘图')}
                onClick={() => action('assistant')}
              >
                <Sparkles />
                <span>{tr('AI 绘图')}</span>
              </button>
              <button
                type="button"
                className="save-project secondary"
                aria-label={tr('保存工程')}
                title={
                  entry?.disk
                    ? tr('保存到 {0}  Ctrl S\n另存为  Ctrl Shift S', entry.disk.handle.name)
                    : tr('保存 .figloom 工程到本地文件夹  Ctrl S')
                }
                disabled={writing}
                onClick={() => action('save')}
              >
                <Save />
                <span>{writing ? tr('正在写入…') : tr('保存')}</span>
              </button>
              <button type="button" className="primary" onClick={() => action('export')}>
                <Download />
                {tr('导出')}
              </button>
            </div>
          </header>
          <Ribbon
            {...{ tab, doc, ids, mode, setMode, commit, action, disabled, defaults, setDefaults }}
            insertImage={() => add('image')}
          />
          {warning.length > 0 && (
            <div className="visio-warning" role="status">
              <span>
                {tr('Visio 导入提示')}　{warning.map((key) => tr(key)).join(locale === 'en' ? '. ' : '，')}
              </span>
              <button type="button" onClick={() => warn([])}>
                {tr('知道了')}
              </button>
            </div>
          )}
          <main>
            {left && (
              <aside className="library">
                <Library
                  add={add}
                  doc={doc}
                  ids={ids}
                  select={select}
                  lock={lock}
                  tab={libraryTab}
                  setTab={changeLibraryTab}
                  assets={
                    <Assets
                      canCollect={!!ids.length}
                      collect={() => action('collect')}
                      draft={asset}
                      edit={editAsset}
                      place={place}
                      drag={(a) => {
                        draggedAsset.current = a
                      }}
                      redraw={(src) => {
                        setReference({ src })
                        openAssistant()
                      }}
                      notify={notify}
                    />
                  }
                />
              </aside>
            )}
            <div className="workspace" ref={canvas}>
              <Board
                key={epoch}
                {...{
                  ids,
                  select,
                  commit,
                  doc,
                  view,
                  setView,
                  stage,
                  settings,
                  mode,
                  defaults,
                  reset,
                  space,
                  svg,
                  add,
                  openText,
                }}
                dropFile={read}
                dropAsset={(id, point) => {
                  if (draggedAsset.current?.id === id) place(draggedAsset.current.doc, point)
                }}
                context={(p) => {
                  at(p)
                  show('context')
                }}
              />
              {mode.tool !== 'select' && (
                <div className="hint">
                  {mode.tool === 'link'
                    ? tr('拖动连接图形，按 Alt 自由放置')
                    : mode.tool === 'hand'
                      ? tr('拖动画布平移')
                      : tr('点击或拖动绘制{0}', tr(labels[mode.tool]))}
                  　{tr('Esc 退出')}
                </div>
              )}
              <div className="bottom left">
                <button
                  type="button"
                  title={tr('图形库')}
                  className="floating tiny"
                  onClick={() => action('left')}
                >
                  <PanelLeft />
                </button>
                <button type="button" className="floating templates" onClick={() => action('templates')}>
                  <LayoutTemplate />
                  {tr('模板库')}
                </button>
              </div>
              <div className="bottom right">
                <div className="floating row zoom">
                  <button
                    type="button"
                    title={tr('缩小')}
                    className="tiny"
                    onClick={() => setView(zoomAt(view, view.zoom / 1.2))}
                  >
                    <Minus />
                  </button>
                  <button
                    type="button"
                    title={tr('实际大小')}
                    onClick={() => setView({ zoom: 1 / scaleOf(doc, stage), x: 0, y: 0 })}
                  >
                    {Math.round(scale * 100)}%
                  </button>
                  <button
                    type="button"
                    title={tr('放大')}
                    className="tiny"
                    onClick={() => setView(zoomAt(view, view.zoom * 1.2))}
                  >
                    <Plus />
                  </button>
                  <i className="divider" />
                  <button
                    type="button"
                    className="tiny"
                    title={tr('适应画布  Ctrl 0')}
                    onClick={() => setView(fit)}
                  >
                    <Scan />
                  </button>
                </div>
                <button
                  type="button"
                  title={tr('属性面板')}
                  className="floating tiny"
                  onClick={() => action('right')}
                >
                  <PanelRight />
                </button>
              </div>
            </div>
            <Assistant
              ai={ai}
              onPair={(link) => setAI({ mode: 'browser', link })}
              locale={locale}
              key={entry?.id}
              open={assistant}
              close={() => showAssistant(false)}
              doc={doc}
              ids={ids}
              reference={reference}
              setReference={(src) => setReference(src ? { src } : undefined)}
              insert={(part) => place(part, undefined, true)}
              notify={notify}
            />
            {right && !assistant && (
              <aside className="properties">
                <Properties
                  {...{ doc, ids, commit, settings, action }}
                  set={(p) => setSettings({ ...settings, ...p })}
                  fitView={() => setView(fit)}
                  navigate={(x, y) =>
                    setView({
                      zoom: 2,
                      x: (0.5 - x) * doc.width * scaleOf(doc, stage) * 2,
                      y: (0.5 - y) * doc.height * scaleOf(doc, stage) * 2,
                    })
                  }
                  editText={openText}
                />
              </aside>
            )}
          </main>
          <footer>
            <span className="count">
              <i className="dot" />
              {ids.length
                ? tr('已选择 {0} 项', ids.length)
                : [
                    locale === 'en' && doc.nodes.length === 1
                      ? '1 shape'
                      : tr('{0} 个图形', doc.nodes.length),
                    locale === 'en' && doc.edges.length === 1
                      ? '1 connector'
                      : tr('{0} 条连线', doc.edges.length),
                  ].join(locale === 'en' ? ' · ' : '　')}
            </span>
            <span className="tips">{tr('滚轮缩放　·　空格拖动画布　·　双击编辑文字')}</span>
            <div className="footer-controls">
              {languageButton}
              <i className="divider" />
              <button className="help" type="button" title={tr('快捷键')} onClick={() => open('help')}>
                <Keyboard />
                <span>{tr('快捷键')}</span>
              </button>
            </div>
          </footer>
          {menu === 'context' && popup('context')}
          {dialog && (
            <Dialogs
              {...{ dialog, svg, commit, replace, notify }}
              doc={pending ? { ...doc, nodes: [...doc.nodes, pending] } : doc}
              pending={!!pending}
              widthMM={settings.widthMM}
              close={() => {
                stageNode(undefined)
                open('')
              }}
            />
          )}
        </>
      )}
      {choice && (
        <Modal title={tr('选择 Visio 页面')} close={() => setChoice(undefined)} busy={reading}>
          <div className="quiet">{tr('一次打开一页，其他页面仍保留在原文件中。')}</div>
          <div className="visio-pages">
            {choice.drawing.pages.map((page, i) => (
              <button
                type="button"
                disabled={reading}
                key={page.id}
                onClick={() => choosePage(choice.file, choice.drawing, i)}
              >
                <FileText />
                <span>
                  {page.name}
                  {page.background ? tr('（背景页）') : ''}
                </span>
              </button>
            ))}
          </div>
        </Modal>
      )}
      {reading && !choice && (
        <Modal title={tr('正在打开文件…')} busy close={() => {}}>
          <div className="quiet">{tr('正在读取本机内容')}</div>
        </Modal>
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
      <input
        hidden
        type="file"
        ref={file}
        accept=".json,.figloom,.vsdx"
        onChange={(e) => {
          if (e.target.files?.[0]) void read(e.target.files[0])
          e.target.value = ''
        }}
      />
      <input
        hidden
        type="file"
        ref={image}
        accept="image/jpeg,image/png,image/webp"
        onChange={(e) => {
          if (e.target.files?.[0]) void read(e.target.files[0])
          e.target.value = ''
        }}
      />
    </>
  )
}

const mount = document.getElementById('root')
if (!mount) throw new Error(tr('缺少应用挂载点'))
const root = createRoot(mount)
root.render(<App />)
