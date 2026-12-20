import { tr } from './i18n'
import type { Shape } from './model'
import { shapePath } from './shapes'

type Point = [number, number]
type RowType = 'RelMoveTo' | 'RelLineTo' | 'RelQuadBezTo' | 'RelCubBezTo' | 'RelEllipticalArcTo'

function value(n: number) {
  if (!Number.isFinite(n)) throw new Error(tr('Visio 几何坐标无效'))
  return String(Number(n.toPrecision(13)))
}

// 输入为 SVG 左上角原点的相对坐标。Visio 使用左下角原点，且先写终点再写控制点。
class Path {
  private rows: string[] = []
  private last?: Point

  private row(type: RowType, x: number, y: number, controls: number[] = [], ratio?: number) {
    const fields = [x, y, ...controls].map(
      (v, i) => `<Cell N="${'XYABCD'[i]}" V="${value(i % 2 ? 1 - v : v)}"/>`,
    )
    if (ratio !== undefined) {
      // 弧线的 C、D 分别为轴角和轴比。轴比需要随 Visio 中的宽高变化。
      const formula = ratio === 1 ? 'Width/Height' : `Width/Height*${value(ratio)}`
      fields.push('<Cell N="C" V="0"/>', `<Cell N="D" V="${value(this.aspect * ratio)}" F="${formula}"/>`)
    }
    this.rows.push(`<Row T="${type}" IX="${this.rows.length + 1}">${fields.join('')}</Row>`)
    this.last = [x, y]
  }

  constructor(private readonly aspect: number) {}

  move(x: number, y: number) {
    this.row('RelMoveTo', x, y)
  }

  line(x: number, y: number) {
    if (this.last?.[0] !== x || this.last[1] !== y) this.row('RelLineTo', x, y)
  }

  arc(mx: number, my: number, x: number, y: number, ratio = 1) {
    this.row('RelEllipticalArcTo', x, y, [mx, my], ratio)
  }

  polygon(points: Point[]) {
    this.move(...points[0])
    for (const p of points.slice(1)) this.line(...p)
    this.line(...points[0])
  }

  // 只读 shapes.ts 内部的绝对 M/L/Q/C/Z 轮廓。曲线保留控制点，不进行折线采样。
  outline(d: string) {
    let start: Point = [0, 0]
    for (const [, cmd, params] of d.matchAll(/([MLQCZ])([^MLQCZ]*)/g)) {
      if (cmd === 'Z') {
        this.line(...start)
        continue
      }
      const coords = params.trim().split(/\s+/).map(Number)
      const step = cmd === 'C' ? 6 : cmd === 'Q' ? 4 : 2
      for (let i = 0; i < coords.length; i += step) {
        const x = coords[i + step - 2],
          y = coords[i + step - 1]
        if (cmd === 'M' && i === 0) {
          start = [x, y]
          this.move(x, y)
        } else if (cmd === 'Q' || cmd === 'C') {
          this.row(cmd === 'Q' ? 'RelQuadBezTo' : 'RelCubBezTo', x, y, coords.slice(i, i + step - 2))
        } else this.line(x, y)
      }
    }
  }

  xml(index = 0, noFill = false, noLine = false) {
    return `<Section N="Geometry" IX="${index}"><Cell N="NoFill" V="${Number(noFill)}"/><Cell N="NoLine" V="${Number(noLine)}"/>${this.rows.join('')}</Section>`
  }
}

function rectangle(path: Path, rx: number, ry: number) {
  if (!rx || !ry) {
    path.polygon([
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ])
    return
  }
  // 四分之一椭圆弧的中点在归一化坐标系的 45° 处。
  const dx = rx * (1 - Math.SQRT1_2),
    dy = ry * (1 - Math.SQRT1_2)
  const ratio = rx / ry
  path.move(rx, 0)
  path.line(1 - rx, 0)
  path.arc(1 - dx, dy, 1, ry, ratio)
  path.line(1, 1 - ry)
  path.arc(1 - dx, 1 - dy, 1 - rx, 1, ratio)
  path.line(rx, 1)
  path.arc(dx, 1 - dy, 0, 1 - ry, ratio)
  path.line(0, ry)
  path.arc(dx, dy, rx, 0, ratio)
}

function arrow({ kind, w, h }: Shape): Point[] {
  const vertical = kind === 'upArrow' || kind === 'downArrow' || kind === 'verticalDouble'
  const neck = Math.min(0.32, 0.55 * (vertical ? w / h : h / w))
  const tail = kind === 'double' || kind === 'verticalDouble' ? neck : 0
  const points: Point[] = [
    [tail, 0.25],
    [1 - neck, 0.25],
    [1 - neck, 0],
    [1, 0.5],
    [1 - neck, 1],
    [1 - neck, 0.75],
    [tail, 0.75],
  ]
  if (tail) points.push([tail, 1], [0, 0.5], [tail, 0])
  return points.map(([x, y]) => {
    if (kind === 'leftArrow') return [1 - x, 1 - y]
    if (kind === 'upArrow') return [y, 1 - x]
    if (vertical) return [1 - y, x]
    return [x, y]
  })
}

/** 返回同一 Shape 下的 Geometry 节。局部坐标均按宽高归一化，可在 Visio 中直接缩放。 */
export function shapeGeometry(n: Shape, unit: number): string {
  const { kind, w, h } = n
  const width = w * unit,
    height = h * unit
  if (![width, height].every((v) => Number.isFinite(v) && v > 0)) throw new Error(tr('Visio 图形尺寸无效'))
  const path = new Path(width / height)
  const d = n.outline ?? shapePath(kind, 1, 1)
  if (d) {
    path.outline(d)
    return path.xml()
  }
  const cap = Math.min(0.18 * h, 0.22 * w)
  const cx = cap / w,
    cy = cap / h
  switch (kind) {
    case 'rect':
    case 'round':
    case 'frame':
    case 'terminator': {
      const r = kind === 'terminator' ? Math.min(w, h) / 2 : n.radius
      rectangle(path, Math.min(0.5, r / w), Math.min(0.5, r / h))
      break
    }
    case 'text':
      rectangle(path, 0, 0)
      return path.xml(0, true, true)
    case 'ellipse':
    case 'circle':
    case 'plus':
    case 'multiply':
    case 'concat':
    case 'ring':
      path.move(0, 0.5)
      path.arc(0.5, 0, 1, 0.5)
      path.arc(0.5, 1, 0, 0.5)
      if (kind === 'ring') {
        // 反向内轮廓与外轮廓同属一个节，保留环内透明区域。
        path.move(0.2, 0.5)
        path.arc(0.5, 0.8, 0.8, 0.5)
        path.arc(0.5, 0.2, 0.2, 0.5)
      }
      break
    case 'semicircle':
      path.move(0, 1)
      path.arc(0.5, 0, 1, 1, 0.5)
      path.line(0, 1)
      break
    case 'diamond':
      path.polygon([
        [0.5, 0],
        [1, 0.5],
        [0.5, 1],
        [0, 0.5],
      ])
      break
    case 'triangle':
      path.polygon([
        [0.5, 0],
        [1, 1],
        [0, 1],
      ])
      break
    case 'hex':
      path.polygon([
        [cx, 0],
        [1 - cx, 0],
        [1, 0.5],
        [1 - cx, 1],
        [cx, 1],
        [0, 0.5],
      ])
      break
    case 'parallel':
      path.polygon([
        [2 * cx, 0],
        [1, 0],
        [1 - 2 * cx, 1],
        [0, 1],
      ])
      break
    case 'cylinder': {
      path.move(0, cy)
      path.arc(0.5, 0, 1, cy, 0.5 / cy)
      path.line(1, 1 - cy)
      path.arc(0.5, 1, 0, 1 - cy, 0.5 / cy)
      path.line(0, cy)
      const rim = new Path(width / height)
      rim.move(0, cy)
      rim.arc(0.5, 2 * cy, 1, cy, 0.5 / cy)
      return path.xml() + rim.xml(1, true)
    }
    case 'leftArrow':
    case 'upArrow':
    case 'downArrow':
    case 'verticalDouble':
    case 'arrow':
    case 'double':
      path.polygon(arrow(n))
      break
    case 'star':
      path.outline('M.5 0 L.64 .36 1 .38 .72 .63 .81 1 .5 .78 .19 1 .28 .63 0 .38 .36 .36 Z')
      break
    case 'cloud':
      path.outline(
        'M.2 1 C0 1 -.09 .45 .15 .38 Q.18 .07 .36 .18 C.44 -.12 .72 -.02 .74 .25 Q.91 .2 .9 .47 C1.06 .56 1.02 1 .82 1 Z',
      )
      break
    case 'paper':
      path.outline('M0 0 L1 0 1 .88 C.67 .46 .33 1.3 0 .88 Z')
      break
    case 'note': {
      const fold = Math.min(0.32 * w, 0.55 * h)
      const x = 1 - fold / w,
        y = fold / h
      path.polygon([
        [0, 0],
        [x, 0],
        [1, y],
        [1, 1],
        [0, 1],
      ])
      const inner = new Path(width / height)
      inner.move(x, 0)
      inner.line(x, y)
      inner.line(1, y)
      return path.xml() + inner.xml(1, true)
    }
    case 'bracket':
    case 'bracketRight': {
      const edge = kind === 'bracket' ? 1 : 0
      path.outline(
        `M${edge} 0 Q.5 0 .5 ${cy} L.5 ${0.5 - cy} Q.5 .5 ${1 - edge} .5 Q.5 .5 .5 ${0.5 + cy} L.5 ${1 - cy} Q.5 1 ${edge} 1`,
      )
      return path.xml(0, true)
    }
    default:
      throw new Error(tr('图形 {0} 需要通过图片导出', kind))
  }
  return path.xml()
}
