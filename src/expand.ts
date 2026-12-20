import { pathOf, type End, type Project, type Shape } from './model.ts'
import type { Point, Rect } from './routing.ts'

const maxSize = 100_000
type Range = { min: number; max: number }

function include(range: Range, value: number) {
  range.min = Math.min(range.min, value)
  range.max = Math.max(range.max, value)
}

// 沿一个轴求贝塞尔曲线的内部极值，避免把图形外的控制点误认为可见边界。
function extrema(range: Range, a: number, b: number, c: number, d?: number) {
  if (b >= range.min && b <= range.max && c >= range.min && c <= range.max) return
  const cubic = d === undefined ? 0 : d - 3 * c + 3 * b - a
  const square = (d === undefined ? 1 : 3) * (a - 2 * b + c)
  const linear = (d === undefined ? 2 : 3) * (b - a)
  const at = (t: number) => {
    if (t > 0 && t < 1) include(range, ((cubic * t + square) * t + linear) * t + a)
  }
  if (Math.abs(cubic) < 1e-9) {
    if (square) at(-linear / (2 * square))
    return
  }
  const discriminant = square * square - 3 * cubic * linear
  if (discriminant < 0) return
  const root = Math.sqrt(discriminant)
  at((-square + root) / (3 * cubic))
  at((-square - root) / (3 * cubic))
}

// 仅处理 routing.ts 内部生成的绝对坐标 M/L/Q/C 指令。
function includePath(x: Range, y: Range, d: string) {
  const parts = d.split(' ')
  let i = 1
  const read = () => ({ x: Number(parts[i++]), y: Number(parts[i++]) })
  let start = read()
  while (i < parts.length) {
    const cmd = parts[i++]
    const p = cmd === 'L' ? undefined : read()
    const q = cmd === 'C' ? read() : undefined
    const end = read()
    include(x, end.x)
    include(y, end.y)
    if (p) {
      extrema(x, start.x, p.x, q?.x ?? end.x, q && end.x)
      extrema(y, start.y, p.y, q?.y ?? end.y, q && end.y)
    }
    start = end
  }
}

function expandAxis(size: number, range: Range) {
  const grow = (excess: number) => (excess > 1e-7 ? Math.ceil((excess + 32) / 80) * 80 : 0)
  const before = grow(-range.min)
  const after = grow(range.max - size)
  const length = Math.min(maxSize, size + before + after)
  // 接近上限时先减掉取整产生的空白，尽量保证两侧的实际内容都留在纸面内。
  const shift = Math.min(before, length - size, Math.max(-range.min, length - range.max))
  return { origin: shift ? -shift : 0, length }
}

export function paperBounds(doc: Project, extra?: Rect): Rect {
  if (doc.autoExpand === false) return { x: 0, y: 0, w: doc.width, h: doc.height }
  const x = { min: 0, max: doc.width },
    y = { min: 0, max: doc.height }
  const add = (p: Point, w = 0, h = 0) => {
    include(x, p.x)
    include(y, p.y)
    include(x, p.x + w)
    include(y, p.y + h)
  }
  if (extra) add(extra, extra.w, extra.h)
  const nodes = new Map<string, Shape>()
  for (const n of doc.nodes) {
    add(n, n.w, n.h)
    if (doc.edges.length) nodes.set(n.id, n)
  }
  // 自动折线最多向外绕行 16 px，自动曲线最大拱高为 96 px。远离纸边时跳过重复路由。
  const interior = (p: End, margin: number) => {
    const r = 'id' in p ? nodes.get(p.id) : { ...p, w: 0, h: 0 }
    return (
      r &&
      r.x >= margin &&
      r.y >= margin &&
      r.x + r.w <= doc.width - margin &&
      r.y + r.h <= doc.height - margin
    )
  }
  for (const e of doc.edges) {
    if (!('id' in e.start)) add(e.start)
    if (!('id' in e.end)) add(e.end)
    if (e.via) for (const p of e.via) add(p)
    if (e.kind === 'straight' || (e.kind === 'elbow' && e.via?.length)) continue
    const margin = e.kind === 'curve' ? 96 : 16
    if (!e.via?.length && interior(e.start, margin) && interior(e.end, margin)) continue
    const path = pathOf(nodes, e)
    add(path.label)
    includePath(x, y, path.d)
  }
  const horizontal = expandAxis(doc.width, x)
  const vertical = expandAxis(doc.height, y)
  return { x: horizontal.origin, y: vertical.origin, w: horizontal.length, h: vertical.length }
}

export function expandPaper(doc: Project, rect: Rect): Project {
  if (doc.autoExpand === false || (rect.w === doc.width && rect.h === doc.height)) return doc
  const next = { ...doc, width: rect.w, height: rect.h }
  if (!rect.x && !rect.y) return next
  // 原点变化是全局坐标变换，锁定图层也要平移。绑定端仍由节点 ID 和方向决定。
  const shift = (p: Point) => ({ x: p.x - rect.x, y: p.y - rect.y })
  const end = (p: End) => ('id' in p ? p : shift(p))
  next.nodes = doc.nodes.map((n) => ({ ...n, ...shift(n) }))
  next.edges = doc.edges.map((e) => {
    if ('id' in e.start && 'id' in e.end && !e.via?.length) return e
    const moved = { ...e, start: end(e.start), end: end(e.end) }
    if (e.via) moved.via = e.via.map(shift)
    return moved
  })
  return next
}
