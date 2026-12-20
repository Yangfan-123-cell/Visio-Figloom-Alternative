import { tr } from './i18n'
import type { GlyphKind } from './Glyph'
import { port, route, type Point, type Side, type Rect, type Route } from './routing.ts'

export const basic = {
  rect: '矩形',
  round: '圆角矩形',
  ellipse: '椭圆',
  circle: '圆形',
  diamond: '菱形',
  triangle: '三角形',
  rightTriangle: '直角三角形',
  trapezoid: '梯形',
  semicircle: '半圆形',
  ring: '圆环',
  cross: '十字形',
  pentagon: '五边形',
  hex: '六边形',
  heptagon: '七边形',
  octagon: '八边形',
  decagon: '十边形',
  parallel: '平行四边形',
  cylinder: '圆柱体',
  arrow: '右箭头',
  leftArrow: '左箭头',
  upArrow: '上箭头',
  downArrow: '下箭头',
  double: '双向箭头',
  verticalDouble: '上下双向箭头',
  fourWay: '四向箭头',
  chevron: '燕尾箭头',
  bentRight: '向右直角箭头',
  bentLeft: '向左直角箭头',
  curveRight: '向右弯曲箭头',
  curveLeft: '向左弯曲箭头',
  uTurn: 'U 形转弯箭头',
  circularArrow: '环形箭头',
  arcRight: '向右弧形箭头',
  arcLeft: '向左弧形箭头',
  star: '星形',
  star4: '四角星',
  star8: '八角星',
  terminator: '开始或结束',
  subprocess: '预定义流程',
  manualInput: '手动输入',
  delay: '延迟',
  display: '显示',
  offPage: '跨页连接符',
  cloud: '云形',
  paper: '文档',
  note: '注释',
  bracket: '括号',
  bracketRight: '右花括号',
  callout: '矩形标注',
  ovalCallout: '椭圆标注',
  flag: '旗帜',
  frame: '分组框',
} as const
export const science = {
  maps: '特征图',
  cube: '张量',
  network: '神经网络',
  matrix: '注意力矩阵',
  tokens: '词元',
  vector: '向量',
  layers: '网络层',
  bars: '柱状图',
  database: '数据库',
  document: '文本页',
  landscape: '图像',
  snow: '冻结',
  flame: '可训练',
} as const satisfies Record<GlyphKind, string>
export const special = {
  text: '文本',
  math: '公式',
  image: '本地图片',
  plus: '加法',
  multiply: '乘法',
  concat: '拼接',
} as const
export const labels = { ...basic, ...science, ...special }
export type Kind = keyof typeof labels
export const isGlyph = (k: Kind): k is GlyphKind => Object.hasOwn(science, k)
export const fonts = [
  'Times New Roman',
  'Arial',
  'Calibri',
  'Cambria',
  'Georgia',
  'Verdana',
  'Consolas',
  'Microsoft YaHei',
  'SimSun',
  'SimHei',
  'KaiTi',
  'FangSong',
]
export const fontNames: Record<string, string> = {
  'Microsoft YaHei': '微软雅黑',
  SimSun: '宋体',
  SimHei: '黑体',
  KaiTi: '楷体',
  FangSong: '仿宋',
}
export type Typography = {
  underline?: boolean
  strike?: boolean
  lineHeight?: number
}
export type Shape = Rect &
  Typography & {
    id: string
    kind: Kind
    text: string
    fill: string
    stroke: string
    sw: number
    dash: boolean
    radius: number
    font: string
    size: number
    bold: boolean
    italic: boolean
    align: 'left' | 'center' | 'right'
    valign?: 'top' | 'middle' | 'bottom'
    ink: string
    group?: string
    src?: string
    outline?: string
    locked?: boolean
  }
export const sides: Side[] = ['left', 'top', 'right', 'bottom']
export type End = { id: string; side: Side } | Point
export type Edge = Typography & {
  bold?: boolean
  italic?: boolean
  ink?: string
  id: string
  start: End
  end: End
  kind: Route
  stroke: string
  sw: number
  dash: boolean
  arrow: 'none' | 'end' | 'both'
  text: string
  size: number
  font: string
  via?: Point[]
}
export type Project = {
  autoExpand?: boolean
  version: 1
  name: string
  width: number
  height: number
  background: string
  nodes: Shape[]
  edges: Edge[]
}
export const uid = () => crypto.randomUUID()
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
export const blank = (): Project => ({
  name: tr('未命名框架图'),
  version: 1,
  width: 1120,
  height: 600,
  background: '#ffffff',
  nodes: [],
  edges: [],
})
export function node(kind: Kind, p: Partial<Shape> = {}): Shape {
  const base: Shape = {
    id: uid(),
    kind,
    text: '',
    x: 0,
    y: 0,
    w: 144,
    h: 72,
    fill: '#e2efff',
    stroke: '#527dc6',
    sw: 2,
    radius: 0,
    dash: false,
    font: fonts[0],
    size: 24,
    bold: false,
    italic: false,
    align: 'center',
    ink: '#18243a',
  }
  const opts: Partial<Record<Kind, Partial<Shape>>> = {
    round: { radius: 14 },
    frame: { fill: 'none', stroke: '#748499', radius: 14, w: 320, h: 220, dash: true },
    math: { text: 'z = f_\\theta(x)', w: 150, h: 56 },
    text: { w: 154, h: 46, text: 'Text' },
    diamond: { w: 112, h: 94 },
    circle: { w: 100, h: 100 },
    triangle: { w: 108, h: 96 },
    rightTriangle: { w: 104, h: 104 },
    ring: { w: 100, h: 100 },
    cross: { w: 96, h: 96 },
    pentagon: { w: 108, h: 102 },
    hex: { w: 114, h: 98 },
    heptagon: { w: 108, h: 105 },
    octagon: { w: 104, h: 104 },
    decagon: { w: 106, h: 101 },
    star: { w: 100, h: 100 },
    star4: { w: 100, h: 100 },
    star8: { w: 100, h: 100 },
    upArrow: { w: 72, h: 144 },
    downArrow: { w: 72, h: 144 },
    verticalDouble: { w: 72, h: 144 },
    fourWay: { w: 120, h: 120 },
    bentRight: { w: 116, h: 96 },
    bentLeft: { w: 116, h: 96 },
    curveRight: { w: 116, h: 96 },
    curveLeft: { w: 116, h: 96 },
    uTurn: { w: 108, h: 108 },
    circularArrow: { w: 108, h: 108 },
    arcRight: { w: 126, h: 90 },
    arcLeft: { w: 126, h: 90 },
    cylinder: { w: 84, h: 100 },
    offPage: { w: 100, h: 104 },
    callout: { w: 148, h: 98 },
    ovalCallout: { w: 148, h: 98 },
    bracket: { w: 24, h: 120 },
    bracketRight: { w: 24, h: 120 },
    plus: { text: '+', w: 48, h: 48, fill: '#ffffff', stroke: '#334155', size: 36 },
    multiply: { text: '×', w: 48, h: 48, fill: '#ffffff', stroke: '#334155', size: 36 },
    concat: { text: 'C', w: 48, h: 48, fill: '#ffffff', stroke: '#334155', size: 29 },
    layers: { w: 104, h: 100 },
    tokens: { w: 152, h: 64, stroke: '#8662c3' },
    vector: { w: 32, h: 112 },
    matrix: { stroke: '#db813b' },
    snow: { w: 44, h: 44 },
    flame: { w: 44, h: 44, stroke: '#ef7637' },
    database: { stroke: '#139588' },
    network: { w: 126, h: 110 },
    document: { w: 86, h: 110, stroke: '#8662c3' },
    landscape: { w: 150, h: 112 },
    bars: { w: 120, h: 100, stroke: '#12978b' },
  }
  return { ...base, ...(isGlyph(kind) ? { w: 104, h: 104, stroke: '#4685d8' } : {}), ...opts[kind], ...p }
}
export const edge = (start: End, end: End, p: Partial<Edge> = {}): Edge => ({
  id: uid(),
  start,
  end,
  kind: 'elbow',
  stroke: '#354358',
  sw: 2.6,
  dash: false,
  arrow: 'end',
  text: '',
  size: 21,
  font: fonts[0],
  ...p,
})
function getNode(nodes: Map<string, Shape>, id: string) {
  const n = nodes.get(id)
  if (!n) throw new Error(tr('连线引用不存在的图形'))
  return n
}
export function endpoint(nodes: Map<string, Shape>, end: End, other: End) {
  if ('id' in end) return { rect: getNode(nodes, end.id), side: end.side }
  const target = 'id' in other ? port(getNode(nodes, other.id), other.side) : other
  const dx = target.x - end.x,
    dy = target.y - end.y
  const side: Side = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'bottom' : 'top'
  return { rect: { ...end, w: 0, h: 0 }, side }
}
export function pathOf(nodes: Map<string, Shape>, e: Edge) {
  const a = endpoint(nodes, e.start, e.end),
    b = endpoint(nodes, e.end, e.start)
  return {
    ...route(a.rect, b.rect, a.side, b.side, e.kind, e.via),
    start: port(a.rect, a.side),
    end: port(b.rect, b.side),
  }
}
export function bounds(nodes: Rect[]): Rect {
  const x = Math.min(...nodes.map((n) => n.x)),
    y = Math.min(...nodes.map((n) => n.y))
  return {
    x,
    y,
    w: Math.max(...nodes.map((n) => n.x + n.w)) - x,
    h: Math.max(...nodes.map((n) => n.y + n.h)) - y,
  }
}
export const inside = (n: Rect, p: Point) => p.x >= n.x && p.x <= n.x + n.w && p.y >= n.y && p.y <= n.y + n.h
export const selectedGroup = (doc: Project, n: Shape) =>
  n.group ? doc.nodes.filter((s) => s.group === n.group && !s.locked).map((s) => s.id) : [n.id]
export const translate = (p: Point, dx: number, dy: number) => ({ ...p, x: p.x + dx, y: p.y + dy })
export function move(doc: Project, ids: string[], dx: number, dy: number): Project {
  const shift = (p: Point) => translate(p, dx, dy)
  const moved = new Set(doc.nodes.filter((n) => ids.includes(n.id) && !n.locked).map((n) => n.id))
  return {
    ...doc,
    nodes: doc.nodes.map((n) => (ids.includes(n.id) && !n.locked ? { ...n, ...shift(n) } : n)),
    edges: doc.edges.map((e) => {
      const linked = (p: End) => ('id' in p ? moved.has(p.id) : ids.includes(e.id))
      if (!ids.includes(e.id) && !(linked(e.start) && linked(e.end))) return e
      return {
        ...e,
        start: 'id' in e.start ? e.start : shift(e.start),
        end: 'id' in e.end ? e.end : shift(e.end),
        via: e.via?.map(shift),
      }
    }),
  }
}
export function remove(doc: Project, ids: string[]) {
  const attached = (p: End) => 'id' in p && ids.includes(p.id)
  return {
    ...doc,
    nodes: doc.nodes.filter((n) => !ids.includes(n.id)),
    edges: doc.edges.filter((e) => !ids.includes(e.id) && !attached(e.start) && !attached(e.end)),
  }
}
export function duplicate(doc: Project, source: Project, ids: string[], offset = 24) {
  const map = new Map<string, string>()
  function copyId(key: string) {
    const id = map.get(key) ?? uid()
    map.set(key, id)
    return id
  }
  const nodes = source.nodes
    .filter((n) => ids.includes(n.id))
    .map((n) => ({ ...n, id: copyId(n.id), group: n.group && copyId(n.group), locked: false }))
  const original = new Map(source.nodes.map((n) => [n.id, n]))
  function remap(p: End): End {
    if (!('id' in p)) return p
    const id = map.get(p.id)
    return id ? { ...p, id } : port(getNode(original, p.id), p.side)
  }
  const edges = source.edges
    .filter(
      (e) =>
        ids.includes(e.id) || ('id' in e.start && map.has(e.start.id) && 'id' in e.end && map.has(e.end.id)),
    )
    .map((e) => ({ ...e, id: uid(), start: remap(e.start), end: remap(e.end) }))
  const selected = [...nodes, ...edges].map((n) => n.id)
  const copies = move({ ...source, nodes, edges }, selected, offset, offset)
  return {
    doc: { ...doc, nodes: [...doc.nodes, ...copies.nodes], edges: [...doc.edges, ...copies.edges] },
    ids: nodes.length ? nodes.map((n) => n.id) : selected,
  }
}

export const aligns = ['left', 'cx', 'right', 'top', 'cy', 'bottom', 'spaceX', 'spaceY'] as const
export type Alignment = (typeof aligns)[number]
export function alignNodes(doc: Project, ids: string[], how: Alignment) {
  const groups = new Map<string, Shape[]>()
  for (const n of doc.nodes.filter((n) => ids.includes(n.id) && !n.locked)) {
    const key = n.group || n.id
    const group = groups.get(key) ?? []
    group.push(n)
    groups.set(key, group)
  }
  const items = [...groups.values()].map((g) => ({ ...bounds(g), ids: g.map((n) => n.id) }))
  if (!items.length) return doc
  const area = items.length === 1 ? { x: 0, y: 0, w: doc.width, h: doc.height } : bounds(items)
  const horizontal = ['left', 'cx', 'right', 'spaceX'].includes(how),
    axis = horizontal ? 'x' : 'y',
    length = horizontal ? 'w' : 'h'
  const spacing = how.startsWith('space')
  if (spacing && items.length < 3) return doc
  items.sort((a, b) => a[axis] - b[axis])
  const gap = (area[length] - items.reduce((s, n) => s + n[length], 0)) / (items.length - 1)
  let pos = area[axis]
  const factor = how === 'cx' || how === 'cy' ? 0.5 : how === 'bottom' || how === 'right' ? 1 : 0
  for (const item of items) {
    const delta = (spacing ? pos : area[axis] + (area[length] - item[length]) * factor) - item[axis]
    doc = move(doc, item.ids, horizontal ? delta : 0, horizontal ? 0 : delta)
    pos += item[length] + gap
  }
  return doc
}
