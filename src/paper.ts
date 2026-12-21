import { getDocument, PDFWorker } from 'pdfjs-dist'
import PaperWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?worker&inline'
import { language } from './i18n'
import { image } from './parse'

export const local = (zh: string, en: string) => (language === 'en' ? en : zh)
export class ClipError extends Error {}
export type Crop = { x: number; y: number; w: number; h: number }
export type Paper = {
  pages: number
  pdf: boolean
  render: (page: number, signal: AbortSignal) => Promise<HTMLCanvasElement>
}

// 单文件版从 file:// 启动。将解析器、CJK 字符映射、符号字体和图片解码器随 HTML 分发。
const resources = import.meta.glob<string>(
  [
    '../node_modules/pdfjs-dist/cmaps/*.bcmap',
    '../node_modules/pdfjs-dist/standard_fonts/Foxit{Symbol,Dingbats}.pfb',
    '../node_modules/pdfjs-dist/wasm/{jbig2,openjpeg}.wasm',
  ],
  { eager: true, import: 'default', query: '?url&inline' },
)
const files = new Map(Object.entries(resources).map(([path, url]) => [path.split('/').at(-1), url]))
class LocalResources {
  async fetch({ filename }: { filename: string }) {
    // 只从构建时已知的文件中查找，不将 PDF 提供的文件名拼入请求地址。
    const url = files.get(filename)
    if (!url) throw new Error('Unknown PDF resource')
    return new Uint8Array(await (await fetch(url)).arrayBuffer())
  }
}

function surface(w: number, h: number) {
  if (!(w > 0 && h > 0 && w <= 8192 && h <= 8192 && w * h <= 24_000_000)) {
    throw new ClipError(
      local('尺寸超出限制，请缩小图片后再试。', 'Image too large. Resize it and try again.'),
    )
  }
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  return canvas
}

function context(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new ClipError(local('无法绘制页面。', 'Could not draw the page.'))
  return ctx
}

export async function openPaper(file: File, signal: AbortSignal): Promise<Paper> {
  if (file.size > 64 * 1024 * 1024) {
    throw new ClipError(local('请选择不超过 64 MB 的文件。', 'Choose a file up to 64 MB.'))
  }
  const head = String.fromCharCode(...new Uint8Array(await file.slice(0, 1024).arrayBuffer()))
  signal.throwIfAborted()
  if (!head.includes('%PDF-')) {
    if (
      !head.startsWith('\x89PNG\r\n\x1a\n') &&
      !head.startsWith('\xff\xd8\xff') &&
      !/^RIFF....WEBP/s.test(head)
    ) {
      throw new ClipError(
        local('请选择 PDF、PNG、JPG 或 WebP 文件。', 'Choose a PDF, PNG, JPG, or WebP file.'),
      )
    }
    const url = URL.createObjectURL(file)
    const img = new Image()
    try {
      img.src = url
      await img.decode()
      signal.throwIfAborted()
    } finally {
      URL.revokeObjectURL(url)
    }
    const canvas = surface(img.naturalWidth, img.naturalHeight)
    context(canvas).drawImage(img, 0, 0)
    return { pages: 1, pdf: false, render: async () => canvas }
  }
  const data = await file.arrayBuffer()
  signal.throwIfAborted()
  // 直接传递 Worker。file:// 下自动包装的二次 blob 导入会被浏览器阻止。
  const port = new PaperWorker()
  const worker = PDFWorker.create({ port })
  const task = getDocument({
    worker,
    data,
    useWorkerFetch: false,
    BinaryDataFactory: LocalResources,
    maxImageSize: 32_000_000,
    canvasMaxAreaInBytes: 64_000_000,
    disableWorkerRendering: true,
  })
  signal.addEventListener(
    'abort',
    () => {
      void task
        .destroy()
        .catch((error) => console.warn('PDF cleanup failed', error))
        .finally(() => {
          worker.destroy()
          port.terminate()
        })
    },
    { once: true },
  )
  const failed = new Promise<never>((_, reject) => {
    port.onerror = () =>
      reject(new ClipError(local('无法启动 PDF 解析器。', 'Could not start the PDF worker.')))
  })
  const pdf = await Promise.race([task.promise, failed])
  return {
    pdf: true,
    pages: pdf.numPages,
    async render(n, signal) {
      const page = await pdf.getPage(n)
      signal.throwIfAborted()
      const { width, height } = page.getViewport({ scale: 1 })
      // A4 论文按 300 dpi 渲染。海报等大页面受长边和像素总数共同限制。
      const scale = Math.min(
        300 / 72,
        8000 / Math.max(width, height),
        Math.sqrt(16_000_000 / (width * height)),
      )
      const viewport = page.getViewport({ scale })
      const canvas = surface(Math.ceil(viewport.width), Math.ceil(viewport.height))
      const render = page.render({ canvas, viewport })
      const cancel = () => render.cancel()
      signal.addEventListener('abort', cancel)
      try {
        await render.promise
        return canvas
      } finally {
        signal.removeEventListener('abort', cancel)
        page.cleanup()
      }
    },
  }
}

export function drawClip(
  canvas: HTMLCanvasElement,
  page: HTMLCanvasElement,
  crop: Crop,
  transparent: boolean,
) {
  const ctx = context(canvas)
  const { width, height } = canvas
  ctx.clearRect(0, 0, width, height)
  ctx.drawImage(page, crop.x, crop.y, crop.w, crop.h, 0, 0, width, height)
  if (transparent) {
    const pixels = ctx.getImageData(0, 0, width, height)
    const data = pixels.data
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] >= 250 && data[i + 1] >= 250 && data[i + 2] >= 250) data[i + 3] = 0
    }
    ctx.putImageData(pixels, 0, 0)
  }
}

export function clipPng(page: HTMLCanvasElement, crop: Crop, transparent: boolean) {
  const canvas = surface(crop.w, crop.h)
  drawClip(canvas, page, crop, transparent)
  return image(canvas.toDataURL('image/png'))
}
