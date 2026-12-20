import { tr } from './i18n'
import { image as checkImage } from './parse'
import { bounds, clamp, type Kind, type Shape, type Project } from './model'
import type { Point, Rect, Route } from './routing'
export type Tool = 'select' | 'hand' | 'link' | Kind
export type Mode = { tool: Tool; line: Route }
export type View = { zoom: number; x: number; y: number }
export type Settings = { snap: boolean; grid: boolean; points: boolean; widthMM: number }
export const defaultSettings: Settings = { snap: true, grid: false, points: true, widthMM: 178 }
export const fit: View = { zoom: 1, x: 0, y: 0 }
export type Edit = (next: Project, ids?: string[]) => void
export type Stage = { w: number; h: number }
export function scaleOf(doc: Project, stage: Stage) {
  return Math.max(0.04, Math.min((stage.w - 70) / doc.width, (stage.h - 122) / doc.height, 1.45))
}
export function toWorld(p: Point, view: View, doc: Project, stage: Stage) {
  const s = view.zoom * scaleOf(doc, stage)
  return {
    x: (p.x - stage.w / 2 - view.x) / s + doc.width / 2,
    y: (p.y - stage.h / 2 - view.y) / s + doc.height / 2,
  }
}
export function zoomAt(view: View, z: number, p: Point = { x: 0, y: 0 }) {
  const zoom = clamp(z, 0.18, 12)
  return { zoom, x: p.x - ((p.x - view.x) * zoom) / view.zoom, y: p.y - ((p.y - view.y) * zoom) / view.zoom }
}
export function rectangle(a: Point, b: Point): Rect {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) }
}
export type Guides = { x?: number; y?: number }
// 按屏幕像素设定阈值，缩放时也能轻松对齐边缘与中心。
export function snapTo(doc: Project, nodes: Shape[], delta: Point, tolerance: number, grid: boolean) {
  const guides: Guides = {}
  const box = bounds(nodes)
  const targets = doc.nodes.filter((n) => !nodes.includes(n))
  const shift = { ...delta }
  for (const axis of ['x', 'y'] as const) {
    const size = axis === 'x' ? 'w' : 'h'
    const marks = (b: Rect) => [b[axis] + b[size] / 2, b[axis], b[axis] + b[size]]
    const positions = [(axis === 'x' ? doc.width : doc.height) / 2, ...targets.flatMap(marks)]
    let limit = tolerance
    for (const base of marks(box)) {
      const v = base + delta[axis]
      for (const x of positions) {
        if (Math.abs(v - x) < limit) {
          shift[axis] = x - base
          guides[axis] = x
          limit = Math.abs(v - x)
        }
      }
    }
    if (grid && guides[axis] === undefined)
      shift[axis] = Math.round((box[axis] + delta[axis]) / 10) * 10 - box[axis]
  }
  return { guides, shift }
}
export const resizeHandles = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']
export function resized(b: Rect, dir: string, { x, y }: Point, aspect: boolean): Rect {
  let w = Math.max(8, b.w + (dir.includes('e') ? x : dir.includes('w') ? -x : 0))
  let h = Math.max(8, b.h + (dir.includes('s') ? y : dir.includes('n') ? -y : 0))
  if (aspect && dir.length === 2) {
    const scale = Math.max(8 / b.w, 8 / b.h, Math.abs(x / b.w) > Math.abs(y / b.h) ? w / b.w : h / b.h)
    w = b.w * scale
    h = b.h * scale
  }
  return { x: b.x + (dir.includes('w') ? b.w - w : 0), y: b.y + (dir.includes('n') ? b.h - h : 0), w, h }
}
export function loadImage(file: File): Promise<{ src: string; w: number; h: number }> {
  return new Promise((resolve, reject) => {
    if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 15 * 1024 * 1024) {
      reject(new Error(tr('请选择 15 MB 以内的 PNG、JPG 或 WebP 图片')))
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      const img = new Image()
      img.onload = () => {
        const k = Math.min(1, 320 / Math.max(img.width, img.height))
        resolve({ src: img.src, w: img.width * k, h: img.height * k })
      }
      img.onerror = () => reject(new Error(tr('无法解码图片')))
      try {
        img.src = checkImage(reader.result)
      } catch {
        reject(new Error(tr('图片内容与文件格式不匹配，请另存为有效的 PNG、JPG 或 WebP')))
      }
    }
    reader.onerror = () => reject(new Error(tr('读取图片失败')))
    reader.readAsDataURL(file)
  })
}
