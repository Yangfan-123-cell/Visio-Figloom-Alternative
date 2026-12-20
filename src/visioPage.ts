import { tr, type Message } from './i18n'
import { blank, clamp, edge, node, sides, type End, type Shape, type Project } from './model'
import { parseProject } from './parse'
import { port, type Point } from './routing'
import type { VisioResources } from './visioFile'

// Visio 的长度用英寸存储，页面和组的坐标原点都在左下。
const px = 96
const palette = [
  '000000',
  'ffffff',
  'ff0000',
  '00ff00',
  '0000ff',
  'ffff00',
  'ff00ff',
  '00ffff',
  '800000',
  '008000',
  '000080',
  '808000',
  '800080',
  '008080',
  'c0c0c0',
  '808080',
]
type Sheet = (Element | null | undefined)[]
const child = (item: Element | null | undefined, name: string) => item?.querySelector(`:scope > ${name}`)
function value(sheet: Sheet, key: string) {
  for (const item of sheet) {
    const raw = child(item, `Cell[N="${key}"]`)?.getAttribute('V')
    if (raw != null && raw !== '' && raw !== 'Themed' && raw !== 'Inh') return raw
  }
}
function number(sheet: Sheet, key: string, fallback = 0) {
  const n = Number(value(sheet, key))
  return Number.isFinite(n) ? n : fallback
}
function style(sheet: Sheet, type: string, resources: VisioResources) {
  const chain = [...sheet]
  let id = sheet.find((s) => s?.hasAttribute(type))?.getAttribute(type)
  while (id) {
    const next = resources.styles.get(id)
    if (!next || chain.includes(next)) break
    chain.push(next)
    id = next.getAttribute(type)
  }
  return chain
}
function color(raw: string | undefined, fallback: string, r: VisioResources) {
  if (!raw) return fallback
  const v = r.colors.get(raw) ?? raw
  if (/^#[0-9a-f]{6}$/i.test(v)) return v
  return palette[Number(v)] ? `#${palette[Number(v)]}` : fallback
}

function appearance(sheet: Sheet, r: VisioResources) {
  const lines = style(sheet, 'LineStyle', r),
    fills = style(sheet, 'FillStyle', r),
    texts = style(sheet, 'TextStyle', r)
  const row = (name: string) => texts.map((s) => child(s, `Section[N="${name}"] > Row`))
  const chars = row('Character'),
    para = row('Paragraph')
  const flags = number(chars, 'Style')
  const font = value(chars, 'Font') ?? 'Arial'
  const family = r.fonts[Number(font)] ?? font
  const pattern = number(lines, 'LinePattern', 1)
  const text =
    sheet
      .map((s) => child(s, 'Text'))
      .find(Boolean)
      ?.textContent?.replace(/\r\n?/g, '\n')
      .replace(/\n$/, '') ?? ''
  return {
    ink: color(value(chars, 'Color'), '#000000', r),
    text,
    font: /^[\p{L}\p{M}\d_. -]{1,128}$/u.test(family) && family.trim() ? family : 'Arial',
    size: clamp(number(chars, 'Size', 1 / 6) * px, 1, 1000),
    bold: !!(flags & 1),
    italic: !!(flags & 2),
    underline: !!(flags & 4),
    strike: !!number(chars, 'Strikethru'),
    lineHeight: clamp(Math.abs(number(para, 'SpLine', -1.18)) || 1.18, 0.5, 5),
    align: (['left', 'center', 'right'] as const)[number(para, 'HorzAlign', 1)] ?? 'center',
    valign: (['top', 'middle', 'bottom'] as const)[number(texts, 'VerticalAlign', 1)] ?? 'middle',
    dash: pattern > 1,
    sw: pattern ? clamp(number(lines, 'LineWeight', 0.01) * px, 0, 1000) : 0,
    stroke: color(value(lines, 'LineColor'), '#000000', r),
    fill:
      number(fills, 'FillPattern', 1) === 0 || number(fills, 'FillForegndTrans') === 1
        ? 'none'
        : color(value(fills, 'FillForegnd'), '#ffffff', r),
    begin: number(lines, 'BeginArrow'),
    end: number(lines, 'EndArrow'),
  }
}

// 合并形状本身和母版相同索引的几何行。局部删除标记优先于继承值。
function geometry(sheet: Sheet, w: number, h: number) {
  const sections = sheet.map((s) => child(s, 'Section[N="Geometry"]'))
  const rows = new Map<number, Element[]>()
  for (const section of sections) {
    for (const row of section?.querySelectorAll(':scope > Row') ?? []) {
      const id = Number(row.getAttribute('IX'))
      rows.set(id, [...(rows.get(id) ?? []), row])
    }
  }
  const segments = []
  for (const [, sources] of [...rows].sort(([a], [b]) => a - b)) {
    if (sources[0].getAttribute('Del') === '1') continue
    const type = sources.find((s) => s.hasAttribute('T'))?.getAttribute('T') ?? ''
    const relative = type.startsWith('Rel')
    const point = (x: string, y: string) => ({
      x: number(sources, x) * (relative ? w : 1),
      y: number(sources, y) * (relative ? h : 1),
    })
    segments.push({
      type: type.replace(/^Rel/, ''),
      point: point('X', 'Y'),
      a: point('A', 'B'),
      b: point('C', 'D'),
    })
  }
  return {
    segments,
    noFill: number(sections, 'NoFill'),
    noLine: number(sections, 'NoLine'),
    hidden: number(sections, 'NoShow'),
  }
}

type Geometry = ReturnType<typeof geometry>
function outline(n: Shape, g: Geometry, name: string, width: number, height: number, issues: Set<Message>) {
  const rows = g.segments
  if (g.noFill) n.fill = 'none'
  if (g.noLine) n.sw = 0
  if (n.text && !n.sw && n.fill === 'none') {
    n.kind = 'text'
    return
  }
  if (n.radius > 0) n.kind = 'round'
  const arcs = rows.filter((row) => row.type === 'EllipticalArcTo')
  if (arcs.length === 4 && rows.length >= 8) {
    n.kind = 'round'
    n.radius = Math.abs(rows[0].point.x * px)
    return
  }
  if (arcs.length === 4 && rows.length === 6) {
    n.kind = 'ring'
    return
  }
  if (
    rows.some((row) => row.type === 'Ellipse') ||
    (arcs.length === 2 && rows.length === 3) ||
    /ellipse|circle|椭圆/i.test(name)
  ) {
    n.kind = 'ellipse'
    return
  }
  if ((arcs.length === 2 && rows.length === 5) || /cylinder|database|圆柱/i.test(name)) {
    n.kind = 'cylinder'
    return
  }
  if (arcs.length === 1 && rows.length === 3) {
    n.kind = 'semicircle'
    return
  }
  if (!rows.length) {
    if (/decision|diamond|判定|菱形/i.test(name)) n.kind = 'diamond'
    else if (/triangle|三角/i.test(name)) n.kind = 'triangle'
    else if (/round|圆角/i.test(name)) {
      n.kind = 'round'
      n.radius = n.h * 0.15
    } else if (!n.text && !name) issues.add('缺少轮廓的对象已用矩形代替')
    return
  }
  if (!rows.every((r) => ['MoveTo', 'LineTo', 'QuadBezTo', 'CubBezTo'].includes(r.type))) {
    issues.add('复杂轮廓已简化')
    return
  }
  const fraction = (p: Point) => [p.x / width, 1 - p.y / height].map((v) => Number(v.toFixed(7)))
  const points = rows.map((row) => fraction(row.point))
  if (rows.length === 5 && points.every(([x, y]) => [0, 1].includes(x) && [0, 1].includes(y))) return
  if (rows.length === 5 && points.every(([x, y]) => Math.abs(x - 0.5) + Math.abs(y - 0.5) === 0.5)) {
    n.kind = 'diamond'
    return
  }
  if (rows.length === 4 && points[0][0] === 0.5 && points[0][1] === 0) {
    n.kind = 'triangle'
    return
  }
  // 自定义多边形和贝塞尔轮廓使用局部比例坐标，缩放时仍可重新着色。
  if (rows[0]?.type !== 'MoveTo') {
    issues.add('复杂轮廓已简化')
    return
  }
  n.outline = rows
    .flatMap((r, i) => {
      const coords = points[i]
      if (r.type === 'CubBezTo') return ['C', ...fraction(r.a), ...fraction(r.b), ...coords]
      if (r.type === 'QuadBezTo') return ['Q', ...fraction(r.a), ...coords]
      return [r.type === 'MoveTo' ? 'M' : 'L', ...coords]
    })
    .join(' ')
}

type Item = {
  id: string
  sheet: Sheet
  parent: DOMMatrix
  matrix: DOMMatrix
  w: number
  h: number
  g: Geometry
  appearance: ReturnType<typeof appearance>
}
function transform(matrix: DOMMatrix, p: Point): Point {
  const { x, y } = matrix.transformPoint(p)
  return { x, y }
}

function connector(item: Item, glue: Map<string, string>, nodes: Map<string, Shape>, issues: Set<Message>) {
  const { id, sheet, parent, matrix, g, appearance: look } = item
  const at = (p: Point) => transform(matrix, p)
  const endpoint = (which: string, fallback: Point): End => {
    const p =
      value(sheet, `${which}X`) !== undefined
        ? transform(parent, { x: number(sheet, `${which}X`), y: number(sheet, `${which}Y`) })
        : fallback
    const key = glue.get(id + which)
    const target = key && nodes.get(key)
    if (!target) {
      if (key) issues.add('部分连接点已转为自由端点')
      return p
    }
    const distance = (side: (typeof sides)[number]) => {
      const anchor = port(target, side)
      return Math.hypot(anchor.x - p.x, anchor.y - p.y)
    }
    return { id: target.id, side: sides.reduce((a, b) => (distance(a) <= distance(b) ? a : b)) }
  }
  const rows = g.segments
  const start = endpoint('Begin', at(rows[0]?.point ?? { x: 0, y: 0 }))
  const end = endpoint('End', at(rows.at(-1)?.point ?? { x: item.w, y: item.h }))
  const reversed = !!look.begin && !look.end
  const e = edge(reversed ? end : start, reversed ? start : end, {
    id,
    kind: 'straight',
    arrow: look.begin && look.end ? 'both' : look.begin || look.end ? 'end' : 'none',
    stroke: look.stroke,
    sw: look.sw,
    dash: look.dash,
    text: look.text,
    font: look.font,
    size: look.size,
    ink: look.ink,
    bold: look.bold,
    italic: look.italic,
    underline: look.underline,
    strike: look.strike,
    lineHeight: look.lineHeight,
  })
  const curves = rows.filter((r) => r.type === 'QuadBezTo' || r.type === 'CubBezTo')
  if (rows.length === 2 && curves.length === 1) {
    const a = rows[0].point,
      b = curves[0],
      d = b.point
    const mid = (k: 'x' | 'y') =>
      b.type === 'QuadBezTo' ? (a[k] + 2 * b.a[k] + d[k]) / 4 : (a[k] + 3 * b.a[k] + 3 * b.b[k] + d[k]) / 8
    e.kind = 'curve'
    e.via = [at({ x: mid('x'), y: mid('y') })]
  } else if (rows.some((r) => /NURBS|Spline|Arc|CubBez/.test(r.type))) {
    e.kind = 'curve'
    issues.add('部分曲线已近似绘制')
  } else if (rows.length > 2) {
    e.kind = 'elbow'
    e.via = curves.length ? curves.map((r) => at(r.a)) : rows.slice(1, -1).map((row) => at(row.point))
    if (reversed) e.via.reverse()
  }
  return e
}

export function convertPage(
  name: string,
  content: Element,
  page: Element | null,
  part: string,
  r: VisioResources,
) {
  const width = number([page], 'PageWidth', 11) * px,
    height = number([page], 'PageHeight', 8.5) * px
  if (width <= 0 || height <= 0 || Math.max(width, height) > 100000)
    throw new Error(tr('页面尺寸超出支持范围'))
  const doc: Project = {
    ...blank(),
    name,
    width: Math.max(width, 100),
    height: Math.max(height, 100),
    autoExpand: false,
  }
  const issues = new Set<Message>()
  const glue = new Map<string, string>()
  for (const link of content.querySelectorAll('Connects > Connect')) {
    const cell = link.getAttribute('FromCell') ?? ''
    if (!/^(Begin|End)[XY]$/.test(cell)) continue
    glue.set(`s${link.getAttribute('FromSheet')}${cell.slice(0, -1)}`, `s${link.getAttribute('ToSheet')}`)
  }
  const targets = new Set(glue.values())
  const nodes = new Map<string, Shape>(),
    lines: Item[] = []
  let count = 0
  function visit(
    s: Element,
    parent: DOMMatrix,
    group?: string,
    inherited?: Element,
    source = part,
    depth = 0,
  ) {
    if (s.getAttribute('Del') === '1') return
    if (++count > 5000 || depth > 24) throw new Error(tr('本页包含过多图形或嵌套层级，请先拆分页面'))
    const master = r.masters.get(s.getAttribute('Master') ?? '')
    const base = inherited ?? master?.shapes[0]
    const sheet = [s, base]
    const id = source === part ? `s${s.getAttribute('ID') ?? count}` : `nested-${count}`
    const w = number(sheet, 'Width', 1),
      h = number(sheet, 'Height', 1)
    const angle = number(sheet, 'Angle')
    const matrix = parent
      .translate(number(sheet, 'PinX'), number(sheet, 'PinY'))
      .rotate((angle * 180) / Math.PI)
      .scale(number(sheet, 'FlipX') ? -1 : 1, number(sheet, 'FlipY') ? -1 : 1)
      .translate(-number(sheet, 'LocPinX', w / 2), -number(sheet, 'LocPinY', h / 2))
    const g = geometry(sheet, w, h),
      look = appearance(sheet, r)
    const label = s.getAttribute('NameU') ?? master?.name ?? s.getAttribute('Name') ?? ''
    const item = { id, sheet, parent, matrix, w, h, g, appearance: look }
    if (g.hidden && !look.text && !child(s, 'Shapes')) return
    if (
      value(sheet, 'BeginX') !== undefined ||
      value(sheet, 'EndX') !== undefined ||
      glue.has(`${id}Begin`) ||
      glue.has(`${id}End`) ||
      ((!w || !h) && g.segments.length)
    ) {
      lines.push(item)
      return
    }
    const children = Array.from(s.querySelectorAll(':scope > Shapes > Shape'))
    const defaults = Array.from(base?.querySelectorAll(':scope > Shapes > Shape') ?? [])
    const grouped = children.length > 0 || defaults.length > 0
    const parentGroup = group ?? (grouped ? `group-${count}` : undefined)
    if ((!grouped || look.text || g.segments.length || targets.has(id)) && w && h) {
      const corners = [
        { x: 0, y: 0 },
        { x: w, y: 0 },
        { x: 0, y: h },
        { x: w, y: h },
      ].map((p) => transform(matrix, p))
      const xs = corners.map((p) => p.x),
        ys = corners.map((p) => p.y)
      const x = Math.min(...xs),
        y = Math.min(...ys)
      if (Math.abs(matrix.b) > 0.0001 || Math.abs(matrix.c) > 0.0001) issues.add('旋转对象已按外框放置')
      const n = node('rect', {
        id,
        x,
        y,
        w: Math.max(...xs) - x,
        h: Math.max(...ys) - y,
        group: parentGroup,
        text: look.text,
        font: look.font,
        ink: look.ink,
        align: look.align,
        valign: look.valign,
        lineHeight: look.lineHeight,
        size: look.size,
        bold: look.bold,
        italic: look.italic,
        underline: look.underline,
        strike: look.strike,
        stroke: look.stroke,
        sw: look.sw,
        fill: look.fill,
        dash: look.dash,
        radius: number(sheet, 'Rounding') * px,
      })
      const foreign = child(s, 'ForeignData') ?? child(base, 'ForeignData')
      if (foreign) {
        n.src = r.image(foreign.parentElement === s ? source : (master?.part ?? source), foreign)
        if (n.src) n.kind = 'image'
        else {
          issues.add('不支持的图片已用占位框代替')
          n.text = n.text || tr('图片')
          n.fill = '#f6f8fa'
        }
      } else if (grouped && !g.segments.length) {
        // 无可见轮廓的组仍能作为连线的目标，保留随组移动的透明连接框。
        n.kind = look.text ? 'text' : 'frame'
        n.fill = 'none'
        n.sw = 0
      } else outline(n, g, label, w, h, issues)
      // 覆盖整页的底色矩形必须排在连接线下方。
      if (
        count === 1 &&
        !grouped &&
        !targets.has(id) &&
        n.kind === 'rect' &&
        !n.outline &&
        !n.text &&
        !n.sw &&
        n.fill !== 'none' &&
        [x, y, n.w - width, n.h - height].every((d) => Math.abs(d) < 0.01)
      ) {
        doc.background = n.fill
        return
      }
      nodes.set(id, n)
      doc.nodes.push(n)
    }
    if (grouped) {
      // 子图形坐标以母版的局部尺寸为准。
      const sx = number([base], 'Width', w),
        sy = number([base], 'Height', h)
      const local = matrix.scale(sx ? w / sx : 1, sy ? h / sy : 1)
      const linked = new Set(children.map((c) => c.getAttribute('MasterShape')))
      for (const c of children)
        visit(
          c,
          local,
          parentGroup,
          defaults.find((d) => d.getAttribute('ID') === c.getAttribute('MasterShape')),
          source,
          depth + 1,
        )
      for (const c of defaults)
        if (!linked.has(c.getAttribute('ID')))
          visit(c, local, parentGroup, undefined, master?.part ?? source, depth + 1)
    }
  }
  const root = new DOMMatrix().translate(0, height).scale(px, -px)
  for (const s of content.querySelectorAll(':scope > Shapes > Shape')) visit(s, root)
  doc.edges = lines.map((item) => connector(item, glue, nodes, issues))
  if (count && !doc.nodes.length && !doc.edges.length)
    throw new Error(tr('该页没有可识别的图形，请尝试其他页面'))
  return { doc: parseProject(JSON.stringify(doc)), warning: [...issues] }
}
