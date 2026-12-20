import { Download, Plus, Printer, X } from 'lucide-react'
import { Fragment, type ReactNode, type RefObject, useLayoutEffect, useRef, useState } from 'react'
import { Preview, ShapeArt } from './art'
import type { Edit } from './editor'
import { exportFigure, type ExportOptions } from './export'
import { renderFormula } from './math'
import type { Project, Shape } from './model'
import { Num, Toggle } from './Properties'
import { templates } from './templates'

type Props = {
  pending?: boolean
  dialog: string
  close: () => void
  doc: Project
  svg: RefObject<SVGSVGElement | null>
  widthMM: number
  commit: Edit
  replace: (d: Project) => void
  notify: (msg: string) => void
}

export function Modal({
  title,
  close,
  wide,
  busy,
  children,
}: {
  title: string
  close: () => void
  wide?: boolean
  busy?: boolean
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const modal = ref.current
    if (!modal) return
    // 原生模态框隔离画布焦点，避免 Tab 键切换到底层工具栏。
    modal.showModal()
    const field = modal.querySelector<HTMLInputElement | HTMLTextAreaElement>('[data-focus]')
    field?.focus()
    field?.select()
    return () => modal.close()
  }, [])
  return (
    <dialog
      className="overlay"
      ref={ref}
      aria-label={title}
      style={{
        width: '100%',
        height: '100%',
        maxWidth: 'none',
        maxHeight: 'none',
        margin: 0,
        border: 0,
        padding: 0,
        color: 'inherit',
      }}
      onPointerDown={(event) => {
        if (!busy && event.target === event.currentTarget) close()
      }}
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) close()
      }}
    >
      <div className={wide ? 'dialog wide' : 'dialog'}>
        <div className="spread">
          <h2 style={{ fontSize: 17, margin: 0 }}>{title}</h2>
          <button type="button" className="tiny" disabled={busy} aria-label="关闭" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

function TextDialog({ pending, dialog, doc, close, commit }: Props) {
  const rename = dialog === 'rename'
  const id = rename ? '' : dialog.slice('text:'.length)
  const shape = doc.nodes.find((n) => n.id === id)
  const item = shape ?? doc.edges.find((e) => e.id === id)
  const [text, setText] = useState(rename ? doc.name : (item?.text ?? ''))
  const formula = shape?.kind === 'math' ? renderFormula(text) : undefined
  const title = rename ? '重命名项目' : formula ? '编辑 LaTeX 公式' : shape ? '编辑文字' : '编辑连线标签'
  const disabled = rename ? !text.trim() : !item || shape?.locked || !!formula?.error

  function update(n: Shape) {
    if (n.id !== id) return n
    if (!formula) return { ...n, text }
    // 扩大过小的公式框，保持左、中、右对齐时的锚点位置。
    const w = Math.max(n.w, Math.ceil(formula.width * n.size))
    const h = Math.max(n.h, Math.ceil(formula.height * n.size))
    const x = n.x - (w - n.w) * (n.align === 'center' ? 0.5 : n.align === 'right' ? 1 : 0)
    return { ...n, text, w, h, x, y: n.y - (h - n.h) / 2 }
  }
  function submit() {
    if (disabled) return
    if (rename) {
      if (doc.name !== text.trim()) commit({ ...doc, name: text.trim() })
    } else if (pending || item?.text !== text) {
      if (shape) commit({ ...doc, nodes: doc.nodes.map(update) }, [id])
      else commit({ ...doc, edges: doc.edges.map((e) => (e.id === id ? { ...e, text } : e)) }, [id])
    }
    close()
  }
  return (
    <Modal title={title} close={close}>
      {rename ? (
        <input
          data-focus
          aria-label="项目名称"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) submit()
          }}
        />
      ) : (
        <textarea
          data-focus
          aria-label={formula ? 'LaTeX 公式' : '文字内容'}
          value={text}
          rows={4}
          spellCheck={false}
          style={{ resize: 'vertical', fontFamily: formula ? 'Consolas, monospace' : 'inherit' }}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) {
              e.preventDefault()
              submit()
            }
          }}
        />
      )}
      {formula &&
        shape &&
        (formula.error ? (
          <div className="error" role="alert" style={{ overflowWrap: 'anywhere' }}>
            {formula.error}
          </div>
        ) : (
          <svg
            role="img"
            aria-label="公式预览"
            width="100%"
            height="80"
            viewBox="0 0 350 80"
            style={{ background: doc.background, borderRadius: 6 }}
          >
            <ShapeArt n={{ ...shape, text, w: 350, h: 80, size: 26, align: 'center' }} />
          </svg>
        ))}
      <div className="spread">
        <span className="quiet">{!rename && 'Ctrl + Enter 应用'}</span>
        <div className="row">
          <button type="button" className="secondary" onClick={close}>
            取消
          </button>
          <button type="button" className="primary" onClick={submit} disabled={disabled}>
            {rename ? '确定' : '应用'}
          </button>
        </div>
      </div>
    </Modal>
  )
}

function ExportDialog({ doc, svg, widthMM, notify, close }: Props) {
  const [format, setFormat] = useState<ExportOptions['format']>('JPG')
  const [width, setWidth] = useState(widthMM)
  const [dpi, setDpi] = useState(600)
  const [crop, setCrop] = useState(false)
  const [transparent, setTransparent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pdf = format === 'PDF' || format === 'print'
  const raster = format !== 'SVG' && format !== 'print' && format !== 'VSDX'
  const canTransparent = format === 'SVG' || format === 'PNG'
  const pixels = Math.round((width * dpi) / 25.4)
  const hint =
    format === 'VSDX'
      ? 'Visio 可编辑图形、文字和连线。组合将拆开，公式、插图和旧科研图元各自保留为图片。'
      : format === 'SVG'
        ? '保留矢量图形和公式路径。文字使用本机字体。'
        : format === 'print'
          ? '在打印窗口选择“另存为 PDF”，保留图形和公式的矢量路径。'
          : format === 'PDF'
            ? `单页 PDF，内嵌宽 ${pixels} px 的高清 JPG。`
            : `输出宽度 ${pixels} px，分辨率 ${dpi} DPI。`

  async function save() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      if (!svg.current) throw new Error('画布未就绪，请稍后重试')
      await exportFigure(svg.current, doc, {
        format,
        widthMM: width,
        dpi,
        crop,
        transparent: canTransparent && transparent,
      })
      if (format !== 'print') notify(`已导出 ${format}`)
      close()
    } catch (err) {
      setError(err instanceof Error ? err.message : '导出失败，请重试')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal title="导出图形" close={close} busy={busy}>
      <div className="seg">
        {(['JPG', 'PNG', 'SVG', 'PDF', 'VSDX'] as const).map((type) => {
          const active = type === format || (type === 'PDF' && pdf)
          return (
            <button
              type="button"
              key={type}
              className={active ? 'active' : ''}
              aria-pressed={active}
              disabled={busy}
              onClick={() => {
                setFormat(type)
                setError('')
              }}
            >
              {type}
            </button>
          )
        })}
      </div>
      {pdf && (
        <div className="seg">
          {(['PDF', 'print'] as const).map((method) => (
            <button
              type="button"
              key={method}
              className={method === format ? 'active' : ''}
              aria-pressed={method === format}
              disabled={busy}
              onClick={() => {
                setFormat(method)
                setError('')
              }}
            >
              {method === 'PDF' ? '高清位图' : '矢量打印'}
            </button>
          ))}
        </div>
      )}
      <div className={raster ? 'pair' : ''}>
        <Num label="导出宽度" value={width} onChange={setWidth} min={10} max={600} suffix="mm" />
        {raster && (
          <select aria-label="分辨率" value={dpi} onChange={(e) => setDpi(Number(e.target.value))}>
            {[150, 300, 600, 1200].map((d) => (
              <option value={d} key={d}>
                {d} DPI
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="quiet">{hint}</div>
      <Toggle value={crop} onChange={setCrop}>
        裁剪空白
      </Toggle>
      {canTransparent && (
        <Toggle value={transparent} onChange={setTransparent}>
          透明背景
        </Toggle>
      )}
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="secondary" disabled={busy} onClick={close}>
          取消
        </button>
        <button type="button" className="primary" disabled={busy} onClick={save}>
          {busy ? (
            '正在导出…'
          ) : format === 'print' ? (
            <>
              <Printer />
              打开打印窗口
            </>
          ) : (
            <>
              <Download />
              导出 {format}
            </>
          )}
        </button>
      </div>
    </Modal>
  )
}

const shortcuts = [
  ['V / H / L', '选择 / 平移 / 连线'],
  ['T / R / F', '文字 / 矩形 / 公式'],
  ['Shift + 单击', '多选或取消选中'],
  ['空格 + 拖动', '平移画布'],
  ['拖动连接点', '连接图形'],
  ['Alt + 拖动', '暂时关闭吸附'],
  ['Alt + 单击', '选中组内图形'],
  ['方向键', '移动 1 px'],
  ['Shift + 方向键', '移动 10 px'],
  ['Ctrl + 0', '适应画布'],
  ['Ctrl + Z / Y', '撤销 / 重做'],
  ['Ctrl + A', '全选'],
  ['Ctrl + C / X / V', '复制 / 剪切 / 粘贴'],
  ['Ctrl + D', '创建副本'],
  ['Ctrl + G', '组合'],
  ['Ctrl + Shift + G', '取消组合'],
  ['Ctrl + S / O', '保存 / 打开工程'],
  ['Ctrl + Shift + S', '另存工程到其他位置'],
]

export function Dialogs(props: Props) {
  const { dialog, close, replace } = props
  if (dialog === 'templates')
    return (
      <Modal title="选择模板" close={close} wide>
        <div className="pair">
          {templates.map((make) => {
            const template = make()
            const empty = !template.nodes.length
            return (
              <button
                type="button"
                className="template"
                key={template.name}
                onClick={() => {
                  replace(template)
                  close()
                }}
              >
                <span style={{ height: 130, width: '100%', display: 'grid', placeItems: 'center' }}>
                  {empty ? <Plus className="quiet" size={30} /> : <Preview doc={template} />}
                </span>
                <strong>{empty ? '空白画布' : template.name}</strong>
              </button>
            )
          })}
        </div>
      </Modal>
    )
  if (dialog === 'help')
    return (
      <Modal title="快捷键" close={close}>
        <dl className="shortcuts">
          {shortcuts.map(([keys, label]) => (
            <Fragment key={keys}>
              <dt>{keys}</dt>
              <dd>{label}</dd>
            </Fragment>
          ))}
        </dl>
      </Modal>
    )
  if (dialog === 'export') return <ExportDialog {...props} />
  return <TextDialog {...props} key={dialog} />
}
