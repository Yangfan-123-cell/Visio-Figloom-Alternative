import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Crop as CropIcon,
  FileScan,
  FolderOpen,
  Maximize,
  Minus,
  Plus,
  Scan,
} from 'lucide-react'
import { Modal } from './Dialogs'
import { tr } from './i18n'
import type { Clip } from './assets'
import { ClipError, clipPng, drawClip, local as t, openPaper, type Crop, type Paper } from './paper'
import './paper-clip.css'

type Props = { onSave: (clip: Clip) => Promise<void>; onClose: () => void }
type Drag = { x: number; y: number; move?: Crop; before?: Crop }
const corners = ['nw', 'ne', 'sw', 'se']
const clamp = (n: number, max: number) => Math.max(0, Math.min(max, n))

function Sheet({
  page,
  crop,
  change,
  zoom,
}: {
  page: HTMLCanvasElement
  crop?: Crop
  change: (crop?: Crop) => void
  zoom: number
}) {
  const viewport = useRef<HTMLDivElement>(null)
  const sheet = useRef<HTMLDivElement>(null)
  const image = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const { width, height } = page
  useLayoutEffect(() => {
    image.current?.replaceChildren(page)
    return () => page.remove()
  }, [page])
  useLayoutEffect(() => {
    const box = viewport.current,
      target = sheet.current
    if (!box || !target) return
    const fit = () => {
      const k = Math.min((box.clientWidth - 34) / width, (box.clientHeight - 34) / height) * zoom
      target.style.width = `${Math.max(1, width * k)}px`
      target.style.height = `${Math.max(1, height * k)}px`
    }
    const observer = new ResizeObserver(fit)
    observer.observe(box)
    fit()
    // 调整倍率时尽量保持选区在视野中央，其余时候保留用户滚动位置。
    const selection = target.querySelector<HTMLElement>('.clip-bounds')
    const focus = selection?.getBoundingClientRect() ?? target.getBoundingClientRect()
    const area = box.getBoundingClientRect()
    box.scrollLeft += focus.left + focus.width / 2 - area.left - box.clientWidth / 2
    box.scrollTop += focus.top + focus.height / 2 - area.top - box.clientHeight / 2
    return () => observer.disconnect()
  }, [width, height, zoom])

  function point(e: PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect()
    return {
      x: clamp(Math.round(((e.clientX - rect.left) * width) / rect.width), width),
      y: clamp(Math.round(((e.clientY - rect.top) * height) / rect.height), height),
    }
  }
  function start(e: PointerEvent<HTMLDivElement>) {
    if (e.button || !e.isPrimary) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const target = e.target as HTMLElement
    const handle = target.dataset.corner
    const from = point(e)
    if (crop && handle) {
      from.x = crop.x + (handle.endsWith('w') ? crop.w : 0)
      from.y = crop.y + (handle.startsWith('n') ? crop.h : 0)
    }
    const move = target.classList.contains('clip-bounds') && crop && (crop.w < width || crop.h < height)
    drag.current = { ...from, move: move ? crop : undefined, before: crop }
  }
  function update(e: PointerEvent<HTMLDivElement>) {
    if (!drag.current || !e.isPrimary) return
    const { x, y, move } = drag.current
    const p = point(e)
    if (move) {
      change({
        ...move,
        x: clamp(move.x + p.x - x, width - move.w),
        y: clamp(move.y + p.y - y, height - move.h),
      })
      return
    }
    const w = Math.abs(x - p.x),
      h = Math.abs(y - p.y)
    change(w >= 2 && h >= 2 ? { x: Math.min(x, p.x), y: Math.min(y, p.y), w, h } : undefined)
  }
  return (
    <div className="clip-scroll" ref={viewport}>
      <div
        className="clip-sheet"
        ref={sheet}
        onPointerDown={start}
        onPointerMove={update}
        onPointerUp={(e) => {
          if (e.isPrimary) {
            update(e)
            drag.current = null
          }
        }}
        onPointerCancel={(e) => {
          if (e.isPrimary && drag.current) {
            change(drag.current.before)
            drag.current = null
          }
        }}
      >
        <div ref={image} className="clip-image" />
        {crop && (
          <div
            className="clip-bounds"
            style={{
              left: `${(crop.x / width) * 100}%`,
              top: `${(crop.y / height) * 100}%`,
              width: `${(crop.w / width) * 100}%`,
              height: `${(crop.h / height) * 100}%`,
            }}
          >
            {corners.map((c) => (
              <span key={c} data-corner={c} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function Preview({ page, crop, transparent }: { page: HTMLCanvasElement; crop: Crop; transparent: boolean }) {
  const preview = useRef<HTMLCanvasElement>(null)
  // 拖动时仅绘制小预览，保存时才从原始页面裁出全分辨率 PNG。
  const k = Math.min(460 / crop.w, 300 / crop.h, 1)
  useLayoutEffect(() => {
    if (preview.current) drawClip(preview.current, page, crop, transparent)
  }, [page, crop, transparent])
  return (
    <canvas
      ref={preview}
      width={Math.max(1, Math.round(crop.w * k))}
      height={Math.max(1, Math.round(crop.h * k))}
    />
  )
}

export function PaperClip({ onSave, onClose }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const [file, choose] = useState<File>()
  const [paper, setPaper] = useState<Paper>()
  const [number, go] = useState(1)
  const [page, setPage] = useState<HTMLCanvasElement>()
  const [crop, setCrop] = useState<Crop>()
  const [zoom, setZoom] = useState(1)
  const [name, rename] = useState('')
  const [saved, count] = useState(0)
  const [transparent, removeWhite] = useState(false)
  const [busy, wait] = useState(false)
  const [error, problem] = useState('')
  const stem = file?.name.replace(/\.[^.]+$/, '').slice(0, 96) || t('截图', 'Screenshot')
  const pageLabel = paper?.pdf ? t(` · 第 ${number} 页`, ` · p. ${number}`) : ''
  const source = (file?.name.slice(0, 270) || stem) + pageLabel
  const suggested = `${stem}${pageLabel} · ${saved + 1}`

  function reset() {
    setPage(undefined)
    setCrop(undefined)
    setZoom(1)
    problem('')
    rename('')
  }
  function load(next?: File) {
    if (!next || busy) return
    reset()
    count(0)
    setPaper(undefined)
    go(1)
    choose(next)
  }
  useEffect(() => {
    function paste(e: ClipboardEvent) {
      const item = e.clipboardData?.files[0]
      if (item) {
        e.preventDefault()
        load(item)
      }
    }
    window.addEventListener('paste', paste)
    return () => window.removeEventListener('paste', paste)
  })
  useEffect(() => {
    if (!file) return
    const controller = new AbortController()
    const { signal } = controller
    openPaper(file, signal)
      .then((doc) => {
        if (!signal.aborted) setPaper(doc)
      })
      .catch((err) => {
        if (signal.aborted) return
        problem(
          err instanceof ClipError
            ? err.message
            : err?.name === 'PasswordException'
              ? t('请先提供未加密的 PDF。', 'Choose a PDF without a password.')
              : t(
                  '无法读取文件，请检查文件是否完整。',
                  'Could not read the file. Check that it is complete.',
                ),
        )
        choose(undefined)
      })
    return () => controller.abort()
  }, [file])
  useEffect(() => {
    if (!paper) return
    const controller = new AbortController()
    const { signal } = controller
    paper
      .render(number, signal)
      .then((canvas) => {
        if (!signal.aborted) setPage(canvas)
      })
      .catch((err) => {
        if (!signal.aborted)
          problem(
            err instanceof ClipError
              ? err.message
              : t(
                  '此页无法显示，请试试其他页面或粘贴截图。',
                  'Could not display this page. Try another page or paste a screenshot.',
                ),
          )
      })
    return () => controller.abort()
  }, [paper, number])
  function navigate(n: number) {
    if (!paper || n === number || !Number.isInteger(n) || n < 1 || n > paper.pages || busy) return
    reset()
    go(n)
  }
  async function save() {
    if (!crop || !page || busy) return
    wait(true)
    problem('')
    try {
      const src = clipPng(page, crop, transparent)
      await onSave({ name: name.trim() || suggested, source, src, w: crop.w, h: crop.h })
      count(saved + 1)
      rename('')
      setCrop(undefined)
    } catch (e) {
      problem(e instanceof Error ? e.message : t('素材保存失败。', 'Could not save the clip.'))
    } finally {
      wait(false)
    }
  }

  return (
    <Modal title={tr('提取素材')} close={onClose} wide busy={busy}>
      <fieldset
        className={`paper-clip${paper ? ' is-open' : ''}`}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          e.stopPropagation()
          load(e.dataTransfer.files[0])
        }}
      >
        <input
          hidden
          type="file"
          ref={input}
          accept=".pdf,.png,.jpeg,.jpg,.webp"
          aria-label={t('选择 PDF 或图片', 'Choose a PDF or image')}
          onChange={(e) => {
            load(e.target.files?.[0])
            e.target.value = ''
          }}
        />
        {!paper ? (
          <button type="button" className="clip-drop" onClick={() => input.current?.click()}>
            <FileScan />
            <strong>
              {file ? t('正在打开文件…', 'Opening file…') : t('选择 PDF 或图片', 'Choose a PDF or image')}
            </strong>
            <span>
              {t('拖入文件或按 Ctrl + V 粘贴截图', 'Drop a file or press Ctrl + V to paste a screenshot')}
            </span>
            <small>PDF · PNG · JPG · WebP · {t('最大 64 MB', 'Up to 64 MB')}</small>
          </button>
        ) : (
          <>
            <div className="clip-toolbar">
              <button
                type="button"
                className="secondary"
                onClick={() => input.current?.click()}
                disabled={busy}
              >
                <FolderOpen />
                {t('换文件', 'Change file')}
              </button>
              <span className="ellipsis" title={file?.name}>
                {file?.name}
              </span>
              {paper.pdf && (
                <div className="row">
                  <button
                    type="button"
                    className="tiny"
                    aria-label={t('上一页', 'Previous page')}
                    disabled={busy || number === 1}
                    onClick={() => navigate(number - 1)}
                  >
                    <ChevronLeft />
                  </button>
                  <input
                    type="number"
                    key={number}
                    defaultValue={number}
                    aria-label={t('页码', 'Page number')}
                    min={1}
                    max={paper.pages}
                    disabled={busy}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.currentTarget.blur()
                    }}
                    onBlur={(e) => {
                      navigate(e.currentTarget.valueAsNumber)
                      e.currentTarget.value = String(number)
                    }}
                  />
                  <span>/ {paper.pages}</span>
                  <button
                    type="button"
                    className="tiny"
                    aria-label={t('下一页', 'Next page')}
                    disabled={busy || number === paper.pages}
                    onClick={() => navigate(number + 1)}
                  >
                    <ChevronRight />
                  </button>
                </div>
              )}
              <div className="row">
                <button
                  type="button"
                  className="tiny"
                  aria-label={t('缩小', 'Zoom out')}
                  disabled={zoom <= 1}
                  onClick={() => setZoom(zoom - 0.5)}
                >
                  <Minus />
                </button>
                <button
                  type="button"
                  className="tiny"
                  title={t('适应窗口', 'Fit to window')}
                  aria-label={t('适应窗口', 'Fit to window')}
                  onClick={() => setZoom(1)}
                >
                  <Maximize />
                </button>
                <button
                  type="button"
                  className="tiny"
                  aria-label={t('放大', 'Zoom in')}
                  disabled={zoom >= 6}
                  onClick={() => setZoom(zoom + 0.5)}
                >
                  <Plus />
                </button>
              </div>
            </div>
            <div className="clip-body">
              {page ? (
                <Sheet
                  page={page}
                  crop={crop}
                  zoom={zoom}
                  change={(next) => {
                    if (!busy) {
                      setCrop(next)
                      problem('')
                    }
                  }}
                />
              ) : (
                <div className="clip-loader">{error ? '' : t('正在渲染…', 'Rendering…')}</div>
              )}
              <div className="clip-settings">
                <div className="clip-preview">
                  {page && crop ? (
                    <Preview page={page} crop={crop} transparent={transparent} />
                  ) : (
                    <CropIcon />
                  )}
                </div>
                <div className="spread">
                  <small>
                    {crop ? `${crop.w} × ${crop.h} px` : t('拖动框选素材', 'Drag to select a region')}
                  </small>
                  <button
                    type="button"
                    className="tiny"
                    aria-label={t('选取整页', 'Select all')}
                    title={t('选取整页', 'Select all')}
                    disabled={!page || busy}
                    onClick={() => {
                      if (page) setCrop({ x: 0, y: 0, w: page.width, h: page.height })
                    }}
                  >
                    <Scan />
                  </button>
                </div>
                <label>
                  {tr('素材名')}
                  <input
                    value={name}
                    maxLength={120}
                    placeholder={suggested}
                    disabled={busy}
                    onChange={(e) => rename(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.nativeEvent.isComposing) void save()
                    }}
                  />
                </label>
                <small className="ellipsis" title={source}>
                  {source}
                </small>
                <label className="clip-white">
                  <input
                    type="checkbox"
                    checked={transparent}
                    onChange={(e) => removeWhite(e.target.checked)}
                    disabled={busy}
                  />
                  {t('将白色设为透明', 'Make white transparent')}
                </label>
                <button type="button" className="primary" disabled={!page || !crop || busy} onClick={save}>
                  <Plus />
                  {t('保存到素材库', 'Save to assets')}
                </button>
              </div>
            </div>
          </>
        )}
        <div className="spread clip-caption">
          {error ? (
            <span role="alert">{error}</span>
          ) : saved ? (
            <span role="status">
              <Check />
              {t(`已保存 ${saved} 项，可继续框选。`, `Saved ${saved}. Drag to clip another region.`)}
            </span>
          ) : (
            <small>
              {paper
                ? t(
                    '从原图裁出 PNG，自动记录文件名和页码。',
                    'Save a PNG with its source filename and page number.',
                  )
                : t('仅在本机处理，原文件不会上传。', 'Processed on this device. Your file stays local.')}
            </small>
          )}
          {paper && (
            <button type="button" className="secondary" onClick={onClose} disabled={busy}>
              {t('完成', 'Done')}
            </button>
          )}
        </div>
      </fieldset>
    </Modal>
  )
}
