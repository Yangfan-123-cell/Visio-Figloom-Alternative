import { tr } from './i18n'
import { pathOf, sides, type Project, type End, type Edge } from './model.ts'
import type { Point } from './routing.ts'

function number(value: number) {
  if (!Number.isFinite(value)) throw new Error(tr('连线包含无效坐标'))
  return Math.abs(value) < 5e-11 ? '0' : value.toFixed(10).replace(/\.?0+$/, '')
}

function cell(name: string, value: string | number, formula?: string) {
  const v = typeof value === 'number' ? number(value) : value
  return `<Cell N="${name}" V="${v}"${formula ? ` F="${formula}"` : ''}/>`
}

function color(value: string) {
  if (!/^#[0-9a-f]{6}$/i.test(value)) throw new Error(tr('无效的 Visio 连线颜色'))
  return value
}

function lineStyle(e: Edge, unit: number) {
  const weight = e.sw * unit
  const size = weight < 1 / 72 ? 0 : weight < 2 / 72 ? 1 : 2
  return [
    cell('LineWeight', weight),
    cell('LineColor', color(e.stroke)),
    cell('LinePattern', !weight ? 0 : e.dash ? 2 : 1),
    cell('BeginArrow', e.arrow === 'both' ? 4 : 0),
    cell('EndArrow', e.arrow === 'none' ? 0 : 4),
    cell('BeginArrowSize', size),
    cell('EndArrowSize', size),
    cell('FillPattern', 0),
  ].join('')
}

function labelCells(e: Edge, angle: number, unit: number, background: string) {
  if (!e.text) return ''
  const rows = e.text.split(/\r?\n/)
  const count = rows.reduce((longest, row) => Math.max(longest, Array.from(row).length), 1)
  const width = (count + 1) * e.size * unit
  const height = rows.length * Math.max(1.4, e.lineHeight ?? 1.18) * e.size * unit
  return [
    cell('TxtWidth', width),
    cell('TxtHeight', height),
    cell('TxtLocPinX', width / 2, 'TxtWidth*0.5'),
    cell('TxtLocPinY', height / 2, 'TxtHeight*0.5'),
    cell('TxtAngle', -angle, '-Angle'),
    cell('TextBkgnd', color(background)),
    cell('LeftMargin', 0),
    cell('RightMargin', 0),
    cell('TopMargin', 0),
    cell('BottomMargin', 0),
  ].join('')
}

// 只读取 routing.ts 生成的绝对 M/L/Q/C 指令。Visio 的 1D 图形以起点到终点为局部 X 轴。
function lineArt(path: ReturnType<typeof pathOf>, e: Edge, unit: number, origin: Point, background: string) {
  const { start, end, d, label } = path
  const dx = end.x - start.x,
    dy = start.y - end.y
  const length = Math.hypot(dx, dy) * unit
  const angle = dx || dy ? Math.atan2(dy, dx) : 0
  const cos = Math.cos(angle),
    sin = Math.sin(angle)
  const local = (p: Point) => ({
    x: ((p.x - start.x) * cos + (start.y - p.y) * sin) * unit,
    y: ((start.x - p.x) * sin + (start.y - p.y) * cos) * unit,
  })
  const parts = d.split(' ')
  let i = 0
  const read = () => local({ x: Number(parts[i++]), y: Number(parts[i++]) })
  const segments = []
  let height = 0
  let inset = 0
  while (i < parts.length) {
    const kind = parts[i++]
    const controls = kind === 'Q' ? [read()] : kind === 'C' ? [read(), read()] : []
    const point = read()
    for (const p of [point, ...controls]) {
      height = Math.max(height, 2 * Math.abs(p.y))
      // 两端重合时，不能以端点距离作为贝塞尔或折线的归一化宽度。
      if (!length) inset = Math.max(inset, Math.abs(p.x))
    }
    segments.push({ kind, controls, point })
  }
  if (height < 1e-9) height = 0
  if (!length && height) inset = Math.max(inset, unit)
  const width = length + 2 * inset
  const projectX = (v: number) => (width ? (v + inset) / width : 0)
  const projectY = (v: number) => (height ? v / height + 0.5 : 0.5)
  const xy = (point: Point, prefix = '', formula?: string) =>
    cell(`${prefix}X`, point.x + inset, formula ?? `Width*${number(projectX(point.x))}`) +
    cell(`${prefix}Y`, point.y + height / 2, `Height*${number(projectY(point.y))}`)
  const span = 'SQRT((EndX-BeginX)^2+(EndY-BeginY)^2)'
  const position = local(label)
  const cells = [
    cell('PinX', ((start.x + end.x) / 2 - origin.x) * unit, '(BeginX+EndX)*0.5'),
    cell('PinY', (origin.y - (start.y + end.y) / 2) * unit, '(BeginY+EndY)*0.5'),
    cell('Width', width, inset ? `${span}+${number(2 * inset)} in` : span),
    cell('Height', height),
    cell('LocPinX', width / 2, 'Width*0.5'),
    cell('LocPinY', height / 2, 'Height*0.5'),
    cell('Angle', angle, 'ATAN2(EndY-BeginY,EndX-BeginX)'),
    e.text ? xy(position, 'TxtPin') : '',
    labelCells(e, angle, unit, background),
  ].join('')

  const rows = segments
    .map(({ kind, point, controls }, index) => {
      const type =
        kind === 'M' ? 'MoveTo' : kind === 'L' ? 'LineTo' : kind === 'Q' ? 'RelQuadBezTo' : 'RelCubBezTo'
      // 端点分开时保留两侧的固定偏移，使几何端点继续落在胶连位置。
      const startOffset = `${number(inset)} in`
      const last = inset && index === segments.length - 1
      let data: string
      if (!controls.length) {
        const x = last ? `Width-${startOffset}` : inset && !index ? startOffset : undefined
        data = xy(point, '', x)
      } else {
        // 相对贝塞尔行的 X/Y 是终点，A/B、C/D 是两个控制点，均为无量纲比例。
        data =
          cell('X', projectX(point.x), last ? `1-${startOffset}/Width` : undefined) +
          cell('Y', projectY(point.y)) +
          cell('A', projectX(controls[0].x)) +
          cell('B', projectY(controls[0].y))
        if (controls[1]) data += cell('C', projectX(controls[1].x)) + cell('D', projectY(controls[1].y))
      }
      return `<Row T="${type}" IX="${index + 1}">${data}</Row>`
    })
    .join('')
  const geometry = `<Section N="Geometry" IX="0">${cell('NoFill', 1)}${cell('NoLine', 0)}${rows}</Section>`
  return { cells, geometry }
}

export function visioEdges(
  doc: Project,
  ids: Map<string, number>,
  unit: number,
  origin: Point,
  textXml: (e: Edge) => string,
): { shapes: string; connects: string } {
  const nodes = new Map(doc.nodes.map((n) => [n.id, n]))
  const connects: string[] = []
  function id(key: string) {
    const n = ids.get(key)
    if (!n || !Number.isSafeInteger(n) || n < 0) throw new Error(tr('缺少有效的 Visio 图形编号'))
    return n
  }
  const shapes = doc.edges.map((e) => {
    const sheet = id(e.id)
    const path = pathOf(nodes, e)
    const { cells, geometry } = lineArt(path, e, unit, origin, doc.background)
    function endpoint(which: 'Begin' | 'End', end: End, p: Point) {
      let formula: string | undefined
      if ('id' in end) {
        const to = id(end.id)
        const row = sides.indexOf(end.side)
        // Connection 的 IX 从 0 开始，公式中的 X1、Y1 从 1 开始。两个坐标共享点公式。
        const prefix = `Sheet.${to}!Connections.`
        formula = `PAR(PNT(${prefix}X${row + 1},${prefix}Y${row + 1}))`
        connects.push(
          `<Connect FromSheet="${sheet}" FromCell="${which}X" FromPart="${which === 'Begin' ? 9 : 12}" ToSheet="${to}" ToCell="Connections.X${row + 1}" ToPart="${100 + row}"/>`,
        )
      }
      return (
        cell(`${which}X`, (p.x - origin.x) * unit, formula) +
        cell(`${which}Y`, (origin.y - p.y) * unit, formula)
      )
    }
    const ends = endpoint('Begin', e.start, path.start) + endpoint('End', e.end, path.end)
    const text = e.text ? textXml(e) : ''
    const split = text.indexOf('<Text')
    const sections = split < 0 ? text : text.substring(0, split)
    const body = split < 0 ? '' : text.substring(split)
    return `<Shape ID="${sheet}" Type="Shape">${cells}${ends}${lineStyle(e, unit)}${sections}${geometry}${body}</Shape>`
  })
  return { shapes: shapes.join(''), connects: connects.join('') }
}
