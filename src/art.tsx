import { tr } from './i18n'
import { useId } from 'react'
import { Glyph } from './Glyph'
import { renderFormula } from './math'
import { isGlyph, pathOf, type Edge, type Project, type Shape } from './model'
import type { Point } from './routing'
import { shapePath } from './shapes'

// 在实际画布坐标系中绘制轮廓，横向或纵向拉伸图形都不会改变线宽。
function Outline({ n }: { n: Shape }) {
  const { kind, w, h } = n
  const x = w / 2,
    y = h / 2
  const cap = Math.min(0.18 * h, 0.22 * w)
  const head = Math.min(0.32 * w, 0.55 * h)
  if (n.outline) {
    let i = 0
    const d = n.outline
      .split(' ')
      .map((s) => (s.length === 1 && /[MLQC]/.test(s) ? s : Number(s) * (i++ % 2 ? h : w)))
      .join(' ')
    return <path d={d} fillRule="evenodd" />
  }
  const d = shapePath(kind, w, h)
  if (d) return <path d={d} />
  switch (kind) {
    case 'text':
      return null
    case 'ellipse':
    case 'circle':
    case 'plus':
    case 'multiply':
    case 'concat':
      return <ellipse cx={x} cy={y} rx={x} ry={y} />
    case 'semicircle':
      return <path d={`M0 ${h}A${x} ${h} 0 0 1 ${w} ${h}Z`} />
    case 'ring': {
      const rim = (rx: number, ry: number) =>
        `M${x - rx} ${y}a${rx} ${ry} 0 1 1 ${2 * rx} 0a${rx} ${ry} 0 1 1 ${-2 * rx} 0Z`
      return <path fillRule="evenodd" d={rim(x, y) + rim(x * 0.6, y * 0.6)} />
    }
    case 'terminator':
      return <rect width={w} height={h} rx={Math.min(x, y)} />
    case 'diamond':
      return <path d={`M${x} 0L${w} ${y} ${x} ${h} 0 ${y}Z`} />
    case 'triangle':
      return <path d={`M${x} 0L${w} ${h}H0Z`} />
    case 'hex':
      return <path d={`M${cap} 0H${w - cap}L${w} ${y} ${w - cap} ${h}H${cap}L0 ${y}Z`} />
    case 'parallel':
      return <path d={`M${2 * cap} 0H${w}L${w - 2 * cap} ${h}H0Z`} />
    case 'cylinder':
      return (
        <>
          <path d={`M0 ${cap}A${x} ${cap} 0 0 1 ${w} ${cap}V${h - cap}A${x} ${cap} 0 0 1 0 ${h - cap}Z`} />
          <path d={`M0 ${cap}A${x} ${cap} 0 0 0 ${w} ${cap}`} fill="none" />
        </>
      )
    case 'leftArrow':
    case 'upArrow':
    case 'downArrow':
    case 'verticalDouble':
    case 'arrow':
    case 'double': {
      const vertical = kind === 'upArrow' || kind === 'downArrow' || kind === 'verticalDouble'
      const length = vertical ? h : w
      const width = vertical ? w : h
      const neck = Math.min(0.32 * length, 0.55 * width)
      const left = kind === 'double' || kind === 'verticalDouble' ? neck : 0
      const tail = left ? `V${width}L0 ${width / 2} ${left} 0Z` : 'Z'
      const angle = kind === 'leftArrow' ? 180 : kind === 'upArrow' ? -90 : vertical ? 90 : 0
      return (
        <path
          transform={
            angle
              ? `translate(${x} ${y}) rotate(${angle}) translate(${-length / 2} ${-width / 2})`
              : undefined
          }
          d={`M${left} ${width / 4}H${length - neck}V0L${length} ${width / 2} ${length - neck} ${width}V${0.75 * width}H${left}${tail}`}
        />
      )
    }
    case 'star':
      return (
        <path
          d={`M${x} 0L${0.64 * w} ${0.36 * h} ${w} ${0.38 * h} ${0.72 * w} ${0.63 * h} ${0.81 * w} ${h} ${x} ${0.78 * h} ${0.19 * w} ${h} ${0.28 * w} ${0.63 * h} 0 ${0.38 * h} ${0.36 * w} ${0.36 * h}Z`}
        />
      )
    case 'cloud':
      return (
        <path
          d={`M${0.2 * w} ${h}C0 ${h} ${-0.09 * w} ${0.45 * h} ${0.15 * w} ${0.38 * h}Q${0.18 * w} ${0.07 * h} ${0.36 * w} ${0.18 * h}C${0.44 * w} ${-0.12 * h} ${0.72 * w} ${-0.02 * h} ${0.74 * w} ${0.25 * h}Q${0.91 * w} ${0.2 * h} ${0.9 * w} ${0.47 * h}C${1.06 * w} ${0.56 * h} ${1.02 * w} ${h} ${0.82 * w} ${h}Z`}
        />
      )
    case 'paper':
      return (
        <path d={`M0 0H${w}V${0.88 * h}C${0.67 * w} ${0.46 * h} ${0.33 * w} ${1.3 * h} 0 ${0.88 * h}Z`} />
      )
    case 'note':
      return (
        <>
          <path d={`M0 0H${w - head}L${w} ${head}V${h}H0Z`} />
          <path d={`M${w - head} 0V${head}H${w}`} fill={n.stroke} fillOpacity=".17" />
        </>
      )
    case 'bracketRight':
    case 'bracket':
      return (
        <path
          transform={kind === 'bracketRight' ? `translate(${w} 0) scale(-1 1)` : undefined}
          fill="none"
          d={`M${w} 0Q${x} 0 ${x} ${cap}V${y - cap}Q${x} ${y} 0 ${y}Q${x} ${y} ${x} ${y + cap}V${h - cap}Q${x} ${h} ${w} ${h}`}
        />
      )
    default:
      return <rect width={w} height={h} rx={n.radius} />
  }
}

function Formula({ n }: { n: Shape }) {
  const { width, height, error, svg } = renderFormula(n.text)
  if (error)
    return (
      <g>
        <title>{error}</title>
        <text x={n.w / 2} y={n.h / 2 + 5} textAnchor="middle" fontSize="16" fill="#b4233c">
          {tr('LaTeX 错误')}
        </text>
      </g>
    )
  const scale = Math.min(n.size, n.w / width, n.h / height)
  const w = width * scale,
    h = height * scale
  const pad = Math.min(6, (n.w - w) / 2)
  const x = n.align === 'left' ? pad : n.align === 'right' ? n.w - w - pad : (n.w - w) / 2
  return (
    <svg
      x={x}
      y={(n.h - h) / 2}
      width={w}
      height={h}
      color={n.ink}
      // biome-ignore lint/security/noDangerouslySetInnerHtml: renderFormula 已将 MathJax 输出限制为本地 SVG 几何元素。
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  )
}

// 使用绝对基线保留显式空行，导出的 SVG 不依赖编辑器的 CSS 或 HTML 排版。
function lines(text: string, x: number, y: number, size: number, spacing = 1.18) {
  const rows = text.split(/\r?\n/)
  return rows.map((row, i) => {
    const baseline = y + (i - (rows.length - 1) / 2) * size * spacing
    return (
      <tspan key={baseline} x={x} y={baseline}>
        {row}
      </tspan>
    )
  })
}

function decorations(item: Shape | Edge) {
  return [item.underline && 'underline', item.strike && 'line-through'].filter(Boolean).join(' ') || undefined
}
export function ShapeArt({ n }: { n: Shape }) {
  const { kind, w, h, size, align } = n
  if (isGlyph(kind)) return <Glyph kind={kind} w={w} h={h} color={n.stroke} />
  if (kind === 'math') return <Formula n={n} />
  if (kind === 'image') return <image width={w} height={h} href={n.src} preserveAspectRatio="none" />
  const pad = kind === 'text' ? 0 : 6
  const x = align === 'left' ? pad : align === 'right' ? w - pad : w / 2
  const anchor = align === 'left' ? 'start' : align === 'right' ? 'end' : 'middle'
  const half = (size + (n.text.split('\n').length - 1) * size * (n.lineHeight ?? 1.18)) / 2
  const center = n.valign === 'top' ? pad + half : n.valign === 'bottom' ? h - pad - half : h / 2
  const baseline = center + (kind === 'plus' || kind === 'multiply' ? 0.25 : 0.31) * size
  return (
    <>
      <g
        stroke={n.stroke}
        strokeWidth={n.sw}
        strokeLinejoin="round"
        fill={n.fill}
        strokeDasharray={n.dash ? `${4 * n.sw} ${2.5 * n.sw}` : undefined}
      >
        <Outline n={n} />
      </g>
      {n.text && (
        <text
          fill={n.ink}
          fontSize={size}
          fontFamily={n.font}
          fontWeight={n.bold ? 'bold' : 'normal'}
          fontStyle={n.italic ? 'italic' : 'normal'}
          textDecoration={decorations(n)}
          xmlSpace="preserve"
          textAnchor={anchor}
        >
          {lines(n.text, x, baseline, size, n.lineHeight)}
        </text>
      )}
    </>
  )
}

export function EdgeArt({
  e,
  d,
  label,
  background,
}: {
  e: Edge
  d: string
  label: Point
  background: string
}) {
  const id = useId()
  const ref = `url(#${id})`
  return (
    <>
      {e.arrow !== 'none' && (
        <defs>
          <marker
            id={id}
            markerUnits="strokeWidth"
            markerWidth="4.3"
            markerHeight="3.6"
            refX="4.3"
            refY="1.8"
            orient="auto-start-reverse"
          >
            <path d="M0 0L4.3 1.8 0 3.6 .45 1.8Z" fill={e.stroke} />
          </marker>
        </defs>
      )}
      <path
        d={d}
        stroke={e.stroke}
        strokeWidth={e.sw}
        fill="none"
        strokeLinejoin="round"
        strokeDasharray={e.dash ? `${4 * e.sw} ${2.5 * e.sw}` : undefined}
        markerStart={e.arrow === 'both' ? ref : undefined}
        markerEnd={e.arrow !== 'none' ? ref : undefined}
      />
      {e.text && (
        <text
          fill={e.ink ?? e.stroke}
          fontWeight={e.bold ? 'bold' : 'normal'}
          fontStyle={e.italic ? 'italic' : 'normal'}
          textDecoration={decorations(e)}
          fontFamily={e.font}
          fontSize={e.size}
          textAnchor="middle"
          stroke={background}
          strokeWidth={e.size * 0.48}
          strokeLinejoin="round"
          paintOrder="stroke"
          xmlSpace="preserve"
        >
          {lines(e.text, label.x, label.y + e.size * 0.31, e.size, e.lineHeight)}
        </text>
      )}
    </>
  )
}

export function Preview({ doc }: { doc: Project }) {
  const nodes = new Map(doc.nodes.map((n) => [n.id, n]))
  const draw = (n: Shape) => (
    <g key={n.id} transform={`translate(${n.x} ${n.y})`}>
      <ShapeArt n={n} />
    </g>
  )
  return (
    <svg aria-hidden="true" width="100%" height="100%" viewBox={`0 0 ${doc.width} ${doc.height}`}>
      <rect width={doc.width} height={doc.height} fill={doc.background} />
      {doc.nodes.filter((n) => n.kind === 'frame').map(draw)}
      {doc.edges.map((e) => (
        <EdgeArt key={e.id} e={e} {...pathOf(nodes, e)} background={doc.background} />
      ))}
      {doc.nodes.filter((n) => n.kind !== 'frame').map(draw)}
    </svg>
  )
}
