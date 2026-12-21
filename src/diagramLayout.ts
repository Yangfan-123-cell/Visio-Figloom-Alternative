import type { Flow, Link } from './diagramParser'
import { language } from './i18n'
import { blank, bounds, edge, move, pathOf, type Project, type Shape } from './model'
import type { Point, Rect, Side } from './routing'

function lookup<K, V>(map: Map<K, V>, key: K): V {
  const value = map.get(key)
  if (value === undefined)
    throw new Error(language === 'en' ? 'Incomplete flowchart layout.' : '流程图布局不完整')
  return value
}

// 先去掉 DFS 回边来排层，保留全部真实连线，最后为反馈和跳连留出独立走线空间。
function layers(nodes: Shape[], links: Link[]) {
  const active = new Set<Shape>()
  const visited = new Set<Shape>()
  const forward = new Map<Shape, Shape[]>()
  const order: Shape[] = []
  function visit(n: Shape) {
    if (visited.has(n)) return
    visited.add(n)
    active.add(n)
    const next: Shape[] = []
    for (const { from, to } of links) {
      if (from !== n || active.has(to)) continue
      next.push(to)
      visit(to)
    }
    active.delete(n)
    forward.set(n, next)
    order.push(n)
  }
  for (const n of nodes) if (!links.some((e) => e.to === n)) visit(n)
  nodes.forEach(visit)
  const rank = new Map<Shape, number>()
  const level = (n: Shape) => rank.get(n) ?? 0
  for (const n of [...order].reverse())
    for (const to of lookup(forward, n)) rank.set(to, Math.max(level(to), level(n) + 1))
  // 让较短的输入分支靠近其接收端，缩短跨层连线。
  for (const n of order) {
    const next = lookup(forward, n)
    if (next.length) rank.set(n, Math.min(...next.map(level)) - 1)
  }
  const groups: Shape[][] = []
  for (const n of nodes) {
    const i = level(n)
    groups[i] ??= []
    groups[i].push(n)
  }
  function sortByNeighbors(group: Shape[], adjacent: Shape[], reverse: boolean) {
    const positions = new Map<Shape, number>()
    for (const [i, n] of group.entries()) {
      const indices = adjacent.flatMap((other, j) =>
        (reverse ? lookup(forward, n).includes(other) : lookup(forward, other).includes(n)) ? [j] : [],
      )
      const avg = indices.length
        ? indices.reduce((a, b) => a + b, 0) / indices.length
        : ((i + 0.5) / group.length) * adjacent.length - 0.5
      positions.set(n, avg)
    }
    group.sort((a, b) => lookup(positions, a) - lookup(positions, b))
  }
  for (let i = 1; i < groups.length; i++) sortByNeighbors(groups[i], groups[i - 1], false)
  for (let i = groups.length - 2; i >= 0; i--) sortByNeighbors(groups[i], groups[i + 1], true)
  return { groups, level }
}

function measure(text: string, size: number) {
  // 宽字符按全角估算，字母和标点分别计宽，预览和插入不依赖浏览器异步加载字体。
  const lines = text.split('\n')
  const widths = lines.map((line) => {
    let em = 0
    for (const c of line)
      em += /[ilI.,'\s:]/.test(c)
        ? 0.32
        : /[mwMW]/.test(c)
          ? 0.95
          : /[A-Z]/.test(c)
            ? 0.76
            : /[a-z0-9]/.test(c)
              ? 0.59
              : 1.04
    return em * size
  })
  return { w: Math.ceil(Math.max(...widths)), h: Math.ceil(lines.length * size * 1.2) }
}

function resize(n: Shape) {
  n.font = 'Arial'
  n.size = 19
  const { w, h } = measure(n.text, n.size)
  n.w = Math.max(w + 44, 120)
  n.h = Math.max(h + 32, 66)
  if (n.kind === 'circle') n.w = n.h = Math.max(68, Math.ceil(Math.hypot(w, h)) + 26)
  if (n.kind === 'diamond') {
    n.w = Math.max(140, w * 2 + 32)
    n.h = Math.max(94, h * 2 + 26)
  }
  if (n.kind === 'cylinder') n.h = Math.max(94, h * 2 + 38)
  if (n.kind === 'parallel') n.w += Math.ceil(n.h * 0.72)
  if (n.kind === 'ellipse') {
    n.w += Math.ceil(0.5 * w)
    n.h += Math.ceil(0.5 * h)
  }
  if (['terminator', 'hex', 'subprocess'].includes(n.kind)) n.w += Math.ceil(0.42 * n.h)
}

type Label = { index: number; center: number; start: number; size: number }

// 把同一层间隙中相撞的线标合并成一组，围绕原有中线排开。
// 中点相同的交叉边按起点排序，使它们越过文字后再相交。
function separateLabels(labels: Label[]) {
  const pad = 16
  const runs: { center: number; size: number; rows: Label[] }[] = []
  labels.sort((a, b) => a.center - b.center || a.start - b.start)
  for (const label of labels) {
    let run = { center: label.center, size: label.size, rows: [label] }
    while (runs.length) {
      const prev = runs[runs.length - 1]
      if (prev.center + prev.size / 2 + pad <= run.center - run.size / 2) break
      runs.pop()
      const rows = [...prev.rows, ...run.rows]
      run = {
        center: (prev.center * prev.rows.length + run.center * run.rows.length) / rows.length,
        size: prev.size + run.size + pad,
        rows,
      }
    }
    runs.push(run)
  }
  const lanes = new Map<number, number>()
  for (const run of runs) {
    if (run.rows.length === 1) continue
    let q = run.center - run.size / 2
    for (const item of run.rows) {
      lanes.set(item.index, q + item.size / 2)
      q += item.size + pad
    }
  }
  return lanes
}

export function layoutFlow({ direction, nodes, links }: Flow): Project {
  const horizontal = direction === 'LR' || direction === 'RL'
  const sign = direction === 'RL' || direction === 'BT' ? -1 : 1
  const outgoing: Side = horizontal ? (sign > 0 ? 'right' : 'left') : sign > 0 ? 'bottom' : 'top'
  const incoming: Side = horizontal ? (sign > 0 ? 'left' : 'right') : sign > 0 ? 'top' : 'bottom'
  const point = (p: number, q: number) => (horizontal ? { x: p * sign, y: q } : { x: q, y: p * sign })
  const major = horizontal ? 'w' : 'h'
  const cross = horizontal ? 'h' : 'w'
  const labelSize = 16
  const labels = links.map((e) => measure(e.style.text ?? '', labelSize))
  const { groups, level } = layers(nodes, links)
  nodes.forEach(resize)
  const rowGap = 46
  const lengths = groups.map((group) => Math.max(...group.map((n) => n[major])))
  // 分支中点与中点之间只有目标间距的一半，按两倍的线标宽度或高度预留空间。
  const labelSpace = new Map<Shape, number>()
  for (const [i, { from, to, style }] of links.entries()) {
    if (!style.text || level(to) !== level(from) + 1) continue
    for (const n of [from, to])
      if (groups[level(n)].length > 1)
        labelSpace.set(n, Math.max(labelSpace.get(n) ?? 0, labels[i][cross] * 2))
  }
  // 平行分支共享行中心，保证两条路径上的不同尺寸模块仍能对齐。
  const rows = new Map<number, number[]>()
  for (const group of groups) {
    const span = rows.get(group.length)
    rows.set(
      group.length,
      group.map((n, i) => Math.max(n[cross], span?.[i] ?? 0, labelSpace.get(n) ?? 0)),
    )
  }
  const places = new Map<Shape, { p: number; q: number; half: number }>()
  let extent = 0
  for (const [index, group] of groups.entries()) {
    const span = lookup(rows, group.length)
    const half = lengths[index] / 2
    const size = span.reduce((a, b) => a + b, 0) + (group.length - 1) * rowGap
    extent = Math.max(extent, size / 2)
    let q = -size / 2
    for (const [i, n] of group.entries()) {
      if (n.kind !== 'circle' && lengths[index] - n[major] <= 48) n[major] = lengths[index]
      q += span[i] / 2
      places.set(n, { p: 0, q, half })
      q += span[i] / 2 + rowGap
    }
  }
  const direct = links.map(
    ({ from, to }, i) =>
      level(to) === level(from) + 1 &&
      !links.slice(0, i).some((link) => link.from === from && link.to === to),
  )
  const labelCenters = new Map<number, number>()
  let p = 0
  for (const [index, group] of groups.entries()) {
    const half = lengths[index] / 2
    p += half
    for (const n of group) {
      const place = lookup(places, n)
      place.p = p
      const center = point(p, place.q)
      n.x = center.x - n.w / 2
      n.y = center.y - n.h / 2
    }
    const channel = links.flatMap(({ from }, i) => (direct[i] && level(from) === index ? [i] : []))
    const labeled = channel
      .filter((i) => links[i].style.text)
      .map((i) => {
        const start = lookup(places, links[i].from).q
        const end = lookup(places, links[i].to).q
        return { index: i, start, center: (start + end) / 2, size: labels[i][cross] }
      })
    for (const [i, q] of separateLabels(labeled)) labelCenters.set(i, q)
    const gaps = channel.map((i) => {
      const { from, to } = links[i]
      // 不等长模块的连线中点偏向短模块一侧，防止文字压住同层的长模块。
      const inset = Math.max(lengths[index] - from[major], lengths[index + 1] - to[major]) / 2
      return labels[i][major] * (labelCenters.has(i) ? 4 : 1) + 50 + inset
    })
    p += half + Math.max(horizontal ? 74 : 62, ...gaps)
  }

  const rails = [-extent, extent]
  const edges = links.map(({ from, to, style }, i) => {
    const a = lookup(places, from)
    const b = lookup(places, to)
    const distance = level(to) - level(from)
    const connection = edge(
      { id: from.id, side: outgoing },
      { id: to.id, side: incoming },
      {
        font: 'Arial',
        size: labelSize,
        stroke: '#435977',
        ...style,
      },
    )
    if (direct[i]) {
      const lane = labelCenters.get(i)
      const start = a.p + from[major] / 2
      const end = b.p - to[major] / 2
      if (lane !== undefined) {
        connection.kind = 'curve'
        connection.via = [point((start + end) / 2, lane)]
      } else if (Math.abs(a.q - b.q) > Math.max(rowGap / 2, (end - start) / 3)) connection.kind = 'curve'
      return connection
    }

    // 跳连从上侧绕行，反馈从下侧绕行。内层节点先沿主方向走到层间空隙再绕开其它节点。
    const upper = distance > 0
    const track = upper ? 0 : 1
    const side = horizontal ? (upper ? 'top' : 'bottom') : upper ? 'left' : 'right'
    const gap = style.text ? Math.max(52, labels[i][cross] + 26) : 38
    rails[track] += upper ? -gap : gap
    const rail = rails[track]
    function leg(n: Shape, start: boolean): { end: { id: string; side: Side }; points: Point[] } {
      const { p, q, half } = lookup(places, n)
      const group = groups[level(n)]
      if (n === group.at(upper ? 0 : -1) && !(from === to && start))
        return { end: { id: n.id, side }, points: [point(p, rail)] }
      const forward = start ? distance >= 0 : distance < 0
      const turn = p + (forward ? 1 : -1) * (half + 24)
      return {
        end: { id: n.id, side: forward ? outgoing : incoming },
        points: [point(turn, q), point(turn, rail)],
      }
    }
    const start = leg(from, true)
    const end = leg(to, false)
    connection.start = start.end
    connection.end = end.end
    connection.via = [...start.points, ...end.points.reverse()]
    return connection
  })

  const byId = new Map(nodes.map((n) => [n.id, n]))
  const boxes: Rect[] = [...nodes]
  for (const [i, e] of edges.entries()) {
    for (const v of e.via ?? []) boxes.push({ ...v, w: 0, h: 0 })
    if (e.text) {
      const center: Point = pathOf(byId, e).label
      const { w, h } = labels[i]
      boxes.push({ x: center.x - w / 2, y: center.y - h / 2, w, h })
    }
  }
  const area = bounds(boxes)
  const width = Math.ceil(area.w) + 80,
    height = Math.ceil(area.h) + 80
  if (width > 100000 || height > 100000)
    throw new Error(language === 'en' ? 'Shorten the labels to fit the page.' : '页面过大，请缩短标签文字')
  const doc = { ...blank(), nodes, edges, width, height }
  return move(
    doc,
    nodes.map((n) => n.id),
    40 - area.x,
    40 - area.y,
  )
}
