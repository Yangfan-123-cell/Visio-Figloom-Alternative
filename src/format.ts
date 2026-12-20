import { isGlyph, type Edge, type Project, type Shape } from './model.ts'
export type Format = Partial<
  Pick<
    Shape,
    | 'font'
    | 'size'
    | 'bold'
    | 'italic'
    | 'underline'
    | 'strike'
    | 'lineHeight'
    | 'align'
    | 'valign'
    | 'ink'
    | 'fill'
    | 'stroke'
    | 'sw'
    | 'dash'
  >
>
export const hasText = (n: Shape) => !isGlyph(n.kind) && n.kind !== 'image' && n.kind !== 'math'
export const hasFill = (n: Shape) =>
  hasText(n) && n.kind !== 'text' && n.kind !== 'bracket' && n.kind !== 'bracketRight'
export const hasStroke = (n: Shape) => !['image', 'math', 'text', 'landscape'].includes(n.kind)

// 混合选择时按图元能力过滤属性，防止文字排版改变图片或公式。
export function formatNode(n: Shape, fmt: Format): Shape {
  if (n.locked) return n
  const { fill, stroke, sw, dash, ...text } = fmt
  const delta: Format = {}
  if (hasText(n)) Object.assign(delta, text)
  if (n.kind === 'math') {
    if (text.size !== undefined) delta.size = text.size
    if (text.ink) delta.ink = text.ink
  }
  if (hasFill(n) && fill) delta.fill = fill
  if (hasStroke(n)) {
    if (stroke) delta.stroke = stroke
    if (sw !== undefined && !isGlyph(n.kind)) delta.sw = sw
    if (dash !== undefined && !isGlyph(n.kind)) delta.dash = dash
  }
  return Object.keys(delta).length ? { ...n, ...delta } : n
}
export function formatEdge(fmt: Format): Partial<Edge> {
  const { fill, align, valign, ...common } = fmt
  return common
}
export function applyFormat(doc: Project, ids: string[], fmt: Format): Project {
  const selected = new Set(ids)
  const edgeStyle = formatEdge(fmt)
  return {
    ...doc,
    nodes: doc.nodes.map((n) => (selected.has(n.id) ? formatNode(n, fmt) : n)),
    edges: doc.edges.map((e) =>
      selected.has(e.id) && Object.keys(edgeStyle).length ? { ...e, ...edgeStyle } : e,
    ),
  }
}
