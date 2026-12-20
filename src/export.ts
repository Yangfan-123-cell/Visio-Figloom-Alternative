import { tr } from './i18n'
import type { Project, Shape } from './model'
import { visioDrawing } from './vsdx'

export type ExportOptions = {
  format: 'SVG' | 'PNG' | 'JPG' | 'PDF' | 'VSDX' | 'print'
  widthMM: number
  dpi: number
  transparent: boolean
  crop: boolean
}

export function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename.replace(/[\\/:*?"<>|]/g, '_')
  document.body.append(link)
  try {
    link.click()
  } finally {
    link.remove()
    // 下载读取可能异步发生，避免在浏览器取得文件前释放内存。
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }
}

// getBBox 默认不计描边和箭头。将图元局部线宽换算回画布单位，包含缩放过的科研图形。
function cropMargin(content: SVGGElement) {
  const toCanvas = content.getScreenCTM()?.inverse()
  let margin = 12
  for (const el of content.querySelectorAll<SVGGraphicsElement>('[stroke-width]')) {
    const width = Number(el.getAttribute('stroke-width'))
    if (!(width > 0)) continue
    const screen = el.getScreenCTM()
    const m = toCanvas && screen && toCanvas.multiply(screen)
    const scale = m ? Math.max(Math.hypot(m.a, m.c), Math.hypot(m.b, m.d)) : 1
    // EdgeArt 箭头的最远角距尖端为 hypot(4.3, 1.8) 倍线宽，考虑任意旋转角。
    const arrow = el.hasAttribute('marker-start') || el.hasAttribute('marker-end')
    const extent = width * scale * (arrow ? Math.hypot(4.3, 1.8) : 0.5)
    if (Number.isFinite(extent)) margin = Math.max(margin, Math.ceil(extent) + 2)
  }
  return margin
}

function viewport(svg: SVGSVGElement, crop: boolean) {
  const content = svg.querySelector<SVGGElement>('g[data-content]')
  if (crop && content) {
    // getBBox 要求元素已挂载。用独立 DOM 树隔离编辑器的样式和同名 marker。
    const host = document.createElement('div')
    host.style.cssText = 'position:fixed;inset:0;visibility:hidden;pointer-events:none;overflow:hidden'
    host.attachShadow({ mode: 'closed' }).append(svg)
    document.body.append(host)
    try {
      const box = content.getBBox()
      if (box.width || box.height) {
        const pad = cropMargin(content)
        return { x: box.x - pad, y: box.y - pad, width: box.width + 2 * pad, height: box.height + 2 * pad }
      }
    } finally {
      svg.remove()
      host.remove()
    }
  }
  const { x, y, width, height } = svg.viewBox.baseVal
  return { x, y, width, height }
}

const mm = (value: number) => `${Number(value.toFixed(5))}mm`

function prepare(source: SVGSVGElement, options: ExportOptions) {
  const svg = source.cloneNode(true) as SVGSVGElement
  for (const el of svg.querySelectorAll('[data-ui]')) el.remove()
  // XMLSerializer 会补齐命名空间。手动添加可能写出两个 xmlns。
  for (const key of ['style', 'class', 'id', 'tabindex', 'xmlns']) svg.removeAttribute(key)
  const box = viewport(svg, options.crop)
  const { x, y, width, height } = box
  if (width <= 0 || height <= 0) throw new Error(tr('无法导出空尺寸画布'))
  const heightMM = (options.widthMM * height) / width
  svg.setAttribute('viewBox', `${x} ${y} ${width} ${height}`)
  svg.setAttribute('width', mm(options.widthMM))
  svg.setAttribute('height', mm(heightMM))

  const bg = svg.querySelector('rect[data-bg]')
  if (options.transparent && (options.format === 'SVG' || options.format === 'PNG')) {
    bg?.remove()
  } else if (bg) {
    for (const [key, value] of Object.entries(box)) bg.setAttribute(key, String(value))
  }
  for (const el of [svg, ...svg.querySelectorAll('*')]) {
    if (el.hasAttribute('data-item')) el.removeAttribute('style')
    for (const key of el.getAttributeNames()) {
      if (key.startsWith('data-') || key === 'cursor' || key === 'pointer-events') el.removeAttribute(key)
    }
  }
  return { svg, heightMM }
}

function serialize(svg: SVGSVGElement) {
  return new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml;charset=utf-8' })
}

async function printFigure(svg: SVGSVGElement, name: string, widthMM: number, heightMM: number) {
  const frame = document.createElement('iframe')
  frame.style.cssText = 'position:fixed;left:-10000px;top:0;border:0;pointer-events:none'
  frame.title = tr('打印图形')
  document.body.append(frame)
  const cleanup = () => frame.remove()
  try {
    const doc = frame.contentDocument
    const win = frame.contentWindow
    if (!doc || !win) throw new Error(tr('浏览器未能创建打印窗口'))
    doc.title = name
    const style = doc.createElement('style')
    style.textContent = `@page { size: ${mm(widthMM)} ${mm(heightMM)}; margin: 0; }
      html,body { margin: 0; padding: 0; print-color-adjust: exact; }
      body > svg { display: block; position: absolute; inset: 0; width: 100%; height: 100%; }`
    doc.head.append(style)
    doc.body.append(svg)
    // 保留原生 SVG 供打印引擎输出矢量路径。等待字体布局和内嵌图片加载完成。
    svg.getBoundingClientRect()
    const images = Array.from(svg.querySelectorAll('image'), async (image) => {
      const img = doc.createElement('img')
      img.src = image.href.baseVal
      await img.decode()
    })
    await Promise.all([doc.fonts.ready, ...images])
    win.addEventListener('afterprint', cleanup, { once: true })
    setTimeout(cleanup, 300_000)
    win.print()
  } catch (error) {
    cleanup()
    if (error instanceof DOMException)
      throw new Error(tr('打印失败，请检查内嵌图片是否有效'), { cause: error })
    throw error
  }
}

async function raster(svg: SVGSVGElement, width: number, height: number, mime: 'image/jpeg' | 'image/png') {
  if (width > 32767 || height > 32767 || width * height > 64_000_000)
    throw new Error(tr('输出图像过大，请降低 DPI、减小宽度或改用 SVG'))
  svg.setAttribute('width', String(width))
  svg.setAttribute('height', String(height))
  const url = URL.createObjectURL(serialize(svg))
  const canvas = document.createElement('canvas')
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error(tr('无法创建导出画布，请降低 DPI 后重试'))
    if (mime === 'image/jpeg') {
      ctx.fillStyle = 'white'
      ctx.fillRect(0, 0, width, height)
    }
    ctx.drawImage(image, 0, 0, width, height)
    const result = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, 0.98))
    if (!result || result.type !== mime) throw new Error(tr('图像编码失败，请降低 DPI 或改用 SVG'))
    return result
  } catch (error) {
    if (error instanceof DOMException)
      throw new Error(tr('导出失败，请检查内嵌图片是否有效'), { cause: error })
    throw error
  } finally {
    URL.revokeObjectURL(url)
    canvas.width = canvas.height = 0
  }
}

// 浏览器可能将画布存为 96 dpi。写入真实密度，让排版软件还原论文栏宽。
async function withDensity(blob: Blob, dpi: number) {
  if (blob.type === 'image/jpeg') {
    const header = new Uint8Array(await blob.slice(0, 20).arrayBuffer())
    if (header[3] !== 0xe0 || String.fromCharCode(...header.slice(6, 10)) !== 'JFIF') return blob
    const view = new DataView(header.buffer)
    view.setUint8(13, 1)
    view.setUint16(14, dpi)
    view.setUint16(16, dpi)
    return new Blob([header, blob.slice(20)], { type: blob.type })
  }
  // PNG pHYs 块包含水平和竖直像素/米、单位标记，以及类型和数据的 CRC32。
  const phys = new Uint8Array(21)
  const view = new DataView(phys.buffer)
  view.setUint32(0, 9)
  view.setUint32(4, 0x70485973)
  view.setUint32(8, Math.round(dpi / 0.0254))
  view.setUint32(12, Math.round(dpi / 0.0254))
  view.setUint8(16, 1)
  let crc = 0xffffffff
  for (const byte of phys.subarray(4, 17)) {
    crc ^= byte
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
  }
  view.setUint32(17, ~crc)
  // 替换已有 pHYs，或在首个 IDAT 前插入，避免同一文件出现两个分辨率。
  let pos = 33
  while (pos + 12 <= blob.size) {
    const chunk = new DataView(await blob.slice(pos, pos + 8).arrayBuffer())
    const next = pos + 12 + chunk.getUint32(0)
    const type = chunk.getUint32(4)
    if (type === 0x70485973 || type === 0x49444154) {
      const tail = type === 0x70485973 ? next : pos
      return new Blob([blob.slice(0, pos), phys, blob.slice(tail)], { type: blob.type })
    }
    pos = next
  }
  throw new Error(tr('PNG 文件数据不完整'))
}

// 单页 PDF 直接嵌入 JPEG，不重复编码。所有偏移量按实际字节数累计。
function jpegPage(image: Blob, width: number, height: number, widthMM: number, heightMM: number) {
  const w = ((widthMM * 72) / 25.4).toFixed(5)
  const h = ((heightMM * 72) / 25.4).toFixed(5)
  const parts: Blob[] = []
  let size = 0
  const offsets: number[] = []
  function append(...content: BlobPart[]) {
    const blob = new Blob(content)
    parts.push(blob)
    size += blob.size
  }
  function object(...content: BlobPart[]) {
    offsets.push(size)
    append(`${offsets.length} 0 obj\n`, ...content, '\nendobj\n')
  }
  append('%PDF-1.4\n%âãÏÓ\n')
  object('<< /Type /Catalog /Pages 2 0 R >>')
  object('<< /Type /Pages /Kids [3 0 R] /Count 1 >>')
  object(
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im 4 0 R >> >> /Contents 5 0 R >>`,
  )
  object(
    `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.size} >>\nstream\n`,
    image,
    '\nendstream',
  )
  const draw = `q\n${w} 0 0 ${h} 0 0 cm\n/Im Do\nQ\n`
  object(`<< /Length ${draw.length} >>\nstream\n${draw}endstream`)
  const xref = size
  append(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n`)
  for (const offset of offsets) append(`${String(offset).padStart(10, '0')} 00000 n \n`)
  append(`trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
  return new Blob(parts, { type: 'application/pdf' })
}

// 只渲染没有对应原生 Visio 几何的图元，保留对象边界与透明背景。
async function picture(source: SVGSVGElement, n: Shape, unit: number) {
  const original = source.querySelector<SVGGElement>(`g[data-item="${CSS.escape(n.id)}"]`)
  if (!original) throw new Error(tr('找不到要导出的图片'))
  const group = original.cloneNode(true) as SVGGElement
  for (const el of group.querySelectorAll('[data-ui]')) el.remove()
  group.removeAttribute('transform')
  group.removeAttribute('style')
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', `0 0 ${n.w} ${n.h}`)
  svg.setAttribute('preserveAspectRatio', 'none')
  svg.append(group)
  const scale = Math.min(4096 / Math.max(n.w, n.h), Math.max(1, unit * 600))
  const png = await raster(svg, Math.ceil(n.w * scale), Math.ceil(n.h * scale), 'image/png')
  return new Uint8Array(await png.arrayBuffer())
}

export async function exportFigure(
  source: SVGSVGElement,
  project: Project,
  options: ExportOptions,
): Promise<void> {
  const { name } = project
  const { format, widthMM, dpi } = options
  if (!(widthMM > 0 && Number.isFinite(widthMM))) throw new Error(tr('请输入有效的导出宽度'))
  await document.fonts.ready
  const { svg, heightMM } = prepare(source, options)
  if (format === 'VSDX') {
    const lineWidths = new Map<string, number>()
    for (const line of source.querySelectorAll<SVGTSpanElement>('g[data-item] text > tspan')) {
      const id = line.closest('[data-item]')?.getAttribute('data-item')
      if (id) lineWidths.set(id, Math.max(lineWidths.get(id) ?? 0, line.getComputedTextLength()))
    }
    const vsdx = await visioDrawing(
      project,
      svg.viewBox.baseVal,
      widthMM,
      (n, unit) => picture(source, n, unit),
      lineWidths,
    )
    return download(vsdx, `${name}.vsdx`)
  }
  if (format === 'print') return printFigure(svg, name, widthMM, heightMM)
  if (format === 'SVG') return download(serialize(svg), `${name}.svg`)
  if (!(dpi >= 1 && dpi <= 65535)) throw new Error(tr('请输入有效的 DPI'))
  const width = Math.max(1, Math.round((widthMM * dpi) / 25.4))
  const height = Math.max(1, Math.round((heightMM * dpi) / 25.4))
  const image = await raster(svg, width, height, format === 'PNG' ? 'image/png' : 'image/jpeg')
  const blob =
    format === 'PDF'
      ? jpegPage(image, width, height, widthMM, heightMM)
      : await withDensity(image, Math.round(dpi))
  download(blob, `${name}.${format.toLowerCase()}`)
}
