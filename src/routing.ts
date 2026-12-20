import { shapeAnchor } from './shapes.ts'

export type Point = { x: number; y: number }
export type Rect = Point & { w: number; h: number }
type Connectable = Rect & { kind?: string }
export type Side = 'left' | 'right' | 'top' | 'bottom'
export type Route = 'straight' | 'elbow' | 'curve'

const sides: Side[] = ['left', 'right', 'top', 'bottom']
const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y)
const xy = (p: Point) => `${p.x} ${p.y}`
const mix = (a: Point, b: Point, t: number): Point => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
})

// 从锚点沿出线方向投影到包围盒。非矩形也要先走出外接矩形再转弯。
function project(box: Rect, p: Point, side: Side): Point {
  if (side === 'left' || side === 'right') {
    return { x: side === 'left' ? box.x : box.x + box.w, y: p.y }
  }
  return { x: p.x, y: side === 'top' ? box.y : box.y + box.h }
}

// 弯曲箭头等不对称形状优先使用轮廓定义的锚点，其余取中线与轮廓的交点。
export function port(box: Connectable, side: Side): Point {
  const { x, y, w, h } = box
  const anchor = box.kind && shapeAnchor(box.kind, side, w, h)
  if (anchor) return { x: x + anchor.x, y: y + anchor.y }
  const p = project(box, { x: x + w / 2, y: y + h / 2 }, side)
  const horizontal = side === 'left' || side === 'right'
  const cap = Math.min(0.18 * h, 0.22 * w)
  const inset = (d: number) => (side === 'left' || side === 'top' ? d : -d)
  switch (box.kind) {
    case 'triangle':
      if (horizontal) p.x += inset(w / 4)
      break
    case 'semicircle':
      if (horizontal) p.x += inset((w * (2 - Math.sqrt(3))) / 4)
      break
    case 'parallel':
      if (horizontal) p.x += inset(cap)
      break
    case 'arrow':
    case 'leftArrow':
    case 'double':
      if (!horizontal) p.y += inset(h / 4)
      break
    case 'upArrow':
    case 'downArrow':
    case 'verticalDouble':
      if (horizontal) p.x += inset(w / 4)
      break
    case 'star':
      if (horizontal) p.x += inset(0.1344 * w)
      if (side === 'bottom') p.y = y + 0.78 * h
      break
    case 'note':
      if (side === 'right') p.x -= Math.max(0, Math.min(0.32 * w, 0.55 * h) - h / 2)
      break
    case 'paper':
      if (side === 'bottom') p.y = y + 0.88 * h
      break
    case 'cloud':
      // 预先求出三段三次贝塞尔与单位正方形中线的交点。
      if (side === 'left') p.x = x + w * 0.03083452238
      if (side === 'right') p.x = x + w * 0.93644467414
      if (side === 'top') p.y = y + h * 0.00150476607
      break
    case 'bracketRight':
    case 'bracket':
      // 花括号开口一侧的中线没有第二个交点，改取上半段的内侧转折点。
      if (!horizontal) p.y += inset(cap)
      if (side === (box.kind === 'bracket' ? 'right' : 'left')) return { x: x + w / 2, y: y + h / 2 - cap }
      break
  }
  return p
}

export function nearestSide(box: Connectable, p: Point): Side {
  const dist = (s: Side) => distance(p, port(box, s))
  return sides.reduce((best, s) => (dist(s) < dist(best) ? s : best))
}

function expand({ x, y, w, h }: Rect, pad: number): Rect {
  return { x: x - pad, y: y - pad, w: w + 2 * pad, h: h + 2 * pad }
}

// 允许沿膨胀后的边界走线，容差用于浮点坐标刚好贴边的情况。
function crosses(u: Point, v: Point, box: Rect) {
  const e = 1e-7
  return (
    Math.max(u.x, v.x) > box.x + e &&
    Math.min(u.x, v.x) < box.x + box.w - e &&
    Math.max(u.y, v.y) > box.y + e &&
    Math.min(u.y, v.y) < box.y + box.h - e
  )
}

function simplify(points: Point[]) {
  const out: Point[] = []
  for (const p of points) {
    const b = out.at(-1)
    if (!b) {
      out.push(p)
      continue
    }
    if (distance(b, p) < 1e-7) continue
    const a = out.at(-2)
    if (a && ((a.x === b.x && b.x === p.x) || (a.y === b.y && b.y === p.y))) out.pop()
    out.push(p)
  }
  return out
}

function orthogonal(a: Rect, b: Rect, from: Side, to: Side, start: Point, end: Point) {
  // 两侧的出线距离随间隙缩短，避免锚点之间很近时折返。
  const gap = Math.max(b.x - a.x - a.w, a.x - b.x - b.w, b.y - a.y - a.h, a.y - b.y - b.h)
  const pad = gap < 0 ? 16 : Math.min(16, gap / 2)
  const source = expand(a, pad)
  const target = expand(b, pad)
  const p = project(source, start, from)
  const q = project(target, end, to)
  const xs = [
    (p.x + q.x) / 2,
    Math.min(source.x, target.x),
    Math.max(source.x + source.w, target.x + target.w),
  ]
  const ys = [
    (p.y + q.y) / 2,
    Math.min(source.y, target.y),
    Math.max(source.y + source.h, target.y + target.h),
  ]
  let best: Point[] | undefined
  let score = Infinity

  // 只需考察中线和两侧外轮廓。路径接近等长时优先少转弯。
  function consider(...turns: Point[]) {
    const path = [p, ...turns, q]
    let length = 0
    for (let i = 1; i < path.length; i++) {
      const u = path[i - 1],
        v = path[i]
      if (crosses(u, v, source) || crosses(u, v, target)) return
      length += distance(u, v)
    }
    const points = simplify([start, ...path, end])
    const cost = length + points.length * 16
    if (cost < score - 1e-7) {
      best = points
      score = cost
    }
  }
  for (const x of xs) consider({ x, y: p.y }, { x, y: q.y })
  for (const y of ys) consider({ x: p.x, y }, { x: q.x, y })
  consider({ x: p.x, y: q.y })
  consider({ x: q.x, y: p.y })
  for (const x of xs)
    for (const y of ys) {
      consider({ x, y: p.y }, { x, y }, { x: q.x, y })
      consider({ x: p.x, y }, { x, y }, { x, y: q.y })
    }
  // 拖拽中两个图形可能重叠，锚点被遮挡时保留一条可编辑的折线。
  const points = best ?? simplify([start, { x: end.x, y: start.y }, end])
  return { points, pad }
}

function arcMidpoint(points: Point[]): Point {
  const lengths = points.slice(1).map((p, i) => distance(points[i], p))
  let offset = lengths.reduce((a, b) => a + b, 0) / 2
  for (const [i, len] of lengths.entries()) {
    if (len > 0 && offset <= len) return mix(points[i], points[i + 1], offset / len)
    offset -= len
  }
  return points[0]
}

function polyline(points: Point[], radius: number) {
  let d = `M ${xy(points[0])}`
  const samples = [points[0]]
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1],
      b = points[i],
      c = points[i + 1]
    const r = Math.min(radius, distance(a, b) / 2, distance(b, c) / 2)
    if (r <= 0) {
      d += ` L ${xy(b)}`
      samples.push(b)
      continue
    }
    const p = mix(b, a, r / distance(a, b)),
      q = mix(b, c, r / distance(b, c))
    d += ` L ${xy(p)} Q ${xy(b)} ${xy(q)}`
    // 在圆角上采样，保证不对称路径的标签也落在连线上。
    for (let j = 0; j <= 8; j++) {
      const t = j / 8
      samples.push(mix(mix(p, b, t), mix(b, q, t), t))
    }
  }
  const end = points[points.length - 1]
  samples.push(end)
  return { d: `${d} L ${xy(end)}`, label: arcMidpoint(samples) }
}

function quadratic(start: Point, end: Point, handle: Point) {
  // 用户拖的是曲线上 t=1/2 的点，反解控制点，手柄和文字始终落在曲线上。
  const control = mix(mix(start, end, 0.5), handle, 2)
  return { d: `M ${xy(start)} Q ${xy(control)} ${xy(end)}`, label: handle }
}

// 保留项目中已有的多个途经点，以相邻点的共同切线平滑拼接三次贝塞尔段。
function smoothPath(points: Point[]) {
  let d = `M ${xy(points[0])}`
  const samples = [points[0]]
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i],
      b = points[i + 1]
    const prev = points[i - 1] ?? a,
      next = points[i + 2] ?? b
    const p = { x: a.x + (b.x - prev.x) / 6, y: a.y + (b.y - prev.y) / 6 }
    const q = { x: b.x - (next.x - a.x) / 6, y: b.y - (next.y - a.y) / 6 }
    d += ` C ${xy(p)} ${xy(q)} ${xy(b)}`
    for (let j = 1; j <= 12; j++) {
      const t = j / 12
      const mid = mix(p, q, t)
      samples.push(mix(mix(mix(a, p, t), mid, t), mix(mid, mix(q, b, t), t), t))
    }
  }
  return { d, label: arcMidpoint(samples) }
}

export function route(
  a: Connectable,
  b: Connectable,
  from: Side,
  to: Side,
  kind: Route,
  via?: Point[],
): { d: string; label: Point } {
  const start = port(a, from),
    end = port(b, to)
  if (kind === 'curve' && via?.length) {
    return via.length === 1 ? quadratic(start, end, via[0]) : smoothPath([start, ...via, end])
  }
  if (via?.length) return polyline([start, ...via, end], kind === 'elbow' ? 6 : 0)
  if (kind === 'straight') return polyline([start, end], 0)
  const center = mix(start, end, 0.5)
  const horizontal =
    (from === 'right' && to === 'left' && start.x < end.x) ||
    (from === 'left' && to === 'right' && start.x > end.x)
  const vertical =
    (from === 'bottom' && to === 'top' && start.y < end.y) ||
    (from === 'top' && to === 'bottom' && start.y > end.y)
  if (kind === 'curve') {
    const dx = end.x - start.x,
      dy = end.y - start.y
    const free = !a.w && !a.h && !b.w && !b.h
    const bend = Math.min(0.22, 96 / Math.max(1, distance(start, end)))
    if (from === to && !free) {
      if ((from === 'left' || from === 'right') && dx === 0) {
        const x = center.x + (from === 'left' ? -1 : 1) * bend * Math.abs(dy)
        return quadratic(start, end, { ...center, x })
      }
      if ((from === 'top' || from === 'bottom') && dy === 0) {
        const y = center.y + (from === 'top' ? -1 : 1) * bend * Math.abs(dx)
        return quadratic(start, end, { ...center, y })
      }
    }
    // 对齐端口和自由连线默认沿弦的法向弯曲。极长连线限制拱高，避免超出画布太远。
    if (
      free ||
      (horizontal && Math.abs(dy) < Math.abs(dx) / 3) ||
      (vertical && Math.abs(dx) < Math.abs(dy) / 3)
    ) {
      return quadratic(start, end, { x: center.x + bend * dy, y: center.y - bend * dx })
    }
  }
  if (
    (horizontal || vertical) &&
    !distance(start, project(a, start, from)) &&
    !distance(end, project(b, end, to))
  ) {
    const p = horizontal ? { x: center.x, y: start.y } : { x: start.x, y: center.y }
    const q = horizontal ? { x: center.x, y: end.y } : { x: end.x, y: center.y }
    if (kind === 'curve') {
      return { d: `M ${xy(start)} C ${xy(p)} ${xy(q)} ${xy(end)}`, label: center }
    }
    return { ...polyline(simplify([start, p, q, end]), 6), label: center }
  }
  const { points, pad } = orthogonal(a, b, from, to, start, end)
  return polyline(points, Math.min(kind === 'curve' ? 36 : 6, pad * 2))
}
