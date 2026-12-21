import { language } from './i18n'
import { node, type Edge, type Kind, type Shape } from './model'

export type Link = { from: Shape; to: Shape; style: Partial<Edge> }
export type Flow = { direction: string; nodes: Shape[]; links: Link[] }
type Paint = Partial<Pick<Shape, 'fill' | 'stroke' | 'ink' | 'sw' | 'dash'>>
type Rule = { key: string; value: Paint | string; pos: number }

// 长分隔符优先。同一份表也用于把选区写成可复制的 Mermaid 文本。
export const shapes: [Kind, string, string][] = [
  ['circle', '((', '))'],
  ['ellipse', '(-', '-)'],
  ['terminator', '([', '])'],
  ['cylinder', '[(', ')]'],
  ['subprocess', '[[', ']]'],
  ['parallel', '[/', '/]'],
  ['hex', '{{', '}}'],
  ['round', '(', ')'],
  ['rect', '[', ']'],
  ['diamond', '{', '}'],
]

const msg = (cn: string, en: string) => (language === 'en' ? en : cn)
const id = /^[\p{L}\d_][\p{L}\p{M}\d_]*(?:-[\p{L}\p{M}\d_]+)*/u

// 仅读取流程图子集，不加载 Mermaid 渲染器，也不把图中的字符串交给 HTML 或 CSS 解析器。
export function readFlow(raw: string): Flow {
  if (raw.length > 32768)
    throw new Error(msg('流程图不能超过 32768 个字符', 'The flowchart exceeds 32,768 characters.'))
  const source = raw.replace(/\r\n?/g, '\n')
  let rest = source
  let offset = 0
  const pos = () => source.length - rest.length - offset
  function fail(cn: string, en: string, at = pos()): never {
    const line = source.slice(0, at).split('\n').length
    throw new Error(msg(`第 ${line} 行 · ${cn}`, `Line ${line} · ${en}`))
  }
  // 可粘贴完整的聊天回复，报错行号仍对应原始文本。
  const fence = /^[ \t]*```(?:mermaid)?[ \t]*\n/im.exec(source)
  if (fence) {
    const start = fence.index + fence[0].length
    const body = source.slice(start)
    const end = /^[ \t]*```[ \t]*$/m.exec(body)
    if (!end) fail('缺少代码块结束标记 ```', 'Close the code block with ```.', fence.index)
    if (/^[ \t]*```/m.test(body.slice(end.index + end[0].length)))
      fail('每次仅粘贴一张图', 'Paste one diagram at a time.', start + end.index)
    rest = body.slice(0, end.index)
    offset = body.length - rest.length
  }
  const boxes = new Map<string, Shape>()
  const links: Link[] = []
  const classes = new Map<string, Paint>()
  const rules: Rule[] = []
  let direction = ''
  function take(pattern: RegExp) {
    const match = pattern.exec(rest)
    if (match) rest = rest.slice(match[0].length)
    return match
  }
  function space() {
    take(/^[ \t]+/)
  }
  function key() {
    space()
    const token = take(id)?.[0]
    if (!token || token.length > 80) fail('请使用简短的节点或类 ID', 'Expected a short node or class ID.')
    return token
  }
  function label(end: string) {
    const at = pos()
    space()
    let value = ''
    if (rest.startsWith('"')) {
      const quoted = take(/^"(?:[^"\\]|\\.)*"/s)
      if (!quoted) fail('请补全双引号', 'Close the quoted label.', at)
      value = quoted[0].slice(1, -1).replace(/\\(["\\n])/g, (_, c) => (c === 'n' ? '\n' : c))
      space()
    } else {
      const index = rest.indexOf(end)
      const newline = rest.indexOf('\n')
      if (index < 0 || (newline >= 0 && newline < index))
        fail(`标签缺少 ${end}`, `Missing label delimiter ${end}`, at)
      value = rest.slice(0, index).trim()
      rest = rest.slice(index)
    }
    if (!rest.startsWith(end)) fail(`标签缺少 ${end}`, `Missing label delimiter ${end}`, at)
    rest = rest.slice(end.length)
    value = value.replace(/<br\s*\/?>/gi, '\n')
    if (/<\/?[a-z][^<>]*>/i.test(value))
      fail('标签只能用纯文本或 <br/> 换行', 'Use plain text or <br/> for line breaks.', at)
    value = value.replace(/#(quot|amp|[0-9]{2,3});/g, (token, code) => {
      if (code === 'quot') return '"'
      if (code === 'amp') return '&'
      return Number(code) >= 32 ? String.fromCharCode(Number(code)) : token
    })
    if (value.length > 256 || value.split('\n').length > 8)
      fail('请将标签缩短到 256 字符、8 行以内', 'Limit labels to 256 characters and 8 lines.', at)
    return value
  }
  function group() {
    const result: Shape[] = []
    do {
      const name = key()
      if (name === 'end' || name === 'subgraph' || name === 'click')
        fail(
          '不支持子图或点击指令，请直接连接节点',
          'Subgraphs and click directives are unsupported. Link nodes directly.',
        )
      let box = boxes.get(name)
      if (!box) {
        if (boxes.size >= 64) fail('最多 64 个节点', 'Use at most 64 nodes.')
        box = node('rect', { text: name })
        boxes.set(name, box)
      }
      space()
      const shape = shapes.find(([, open]) => rest.startsWith(open))
      if (shape) {
        const [kind, open, close] = shape
        rest = rest.slice(open.length)
        // 同一节点可以先引用、后定义。已创建的边保留同一个对象引用。
        Object.assign(box, node(kind, { id: box.id, text: label(close) }))
        space()
      }
      if (take(/^:::/)) rules.push({ key: name, pos: pos(), value: key() })
      result.push(box)
      space()
    } while (take(/^&/))
    return result
  }
  function arrow(): Partial<Edge> {
    const at = pos()
    const token = take(/^(?:<?(?:--+>|==+>|-\.+->)|---+|===+|-\.+-)/)?.[0]
    let text = ''
    let type = token
    if (!type) {
      const start = take(/^(--|-\.|==)/)?.[0]
      if (!start) fail('请用 --> 连接节点或另起一行', 'Connect nodes with --> or start a new line.')
      type = start === '-.' ? '-.->' : `${start}>`
      text = label(start === '-.' ? '.->' : type)
    } else {
      space()
      if (take(/^\|/)) text = label('|')
    }
    if (text.length > 80 || text.split('\n').length > 3)
      fail('连线标签最多 80 个字符、3 行', 'Limit edge labels to 80 characters and 3 lines.', at)
    return {
      text,
      arrow: type.startsWith('<') ? 'both' : type.endsWith('>') ? 'end' : 'none',
      dash: type.includes('.'),
      sw: type.includes('=') ? 3.5 : 2.2,
    }
  }
  function paint() {
    const value: Paint = {}
    for (const item of (take(/^[^;\n]+/)?.[0] ?? '').split(',')) {
      const field = item.trim()
      const color = /^(fill|stroke|color)\s*:\s*(#[0-9a-f]{3}(?:[0-9a-f]{3})?)$/i.exec(field)
      const width = /^stroke-width\s*:\s*(\d+(?:\.\d+)?)(?:px)?$/.exec(field)
      if (color) {
        const prop = color[1].toLowerCase()
        const hex = color[2]
        value[prop === 'fill' ? 'fill' : prop === 'stroke' ? 'stroke' : 'ink'] =
          hex.length === 4 ? hex.replace(/[\da-f]/gi, '$&$&') : hex
      } else if (/^fill\s*:\s*(none|transparent)$/.test(field)) value.fill = 'none'
      else if (width && Number(width[1]) <= 12) value.sw = Number(width[1])
      else if (/^stroke-dasharray\s*:\s*\d+(?:\s+\d+)*$/.test(field)) value.dash = true
      else
        fail(
          '样式只支持十六进制的 fill、stroke、color、线宽和虚线',
          'Use hex fill, stroke, color, stroke-width (0–12 px) or stroke-dasharray.',
        )
    }
    return value
  }
  let statements = 0
  while (rest) {
    if (take(/^[ \t;\n]+/)) continue
    if (take(/^%%(?!\{)[^\n]*/)) continue
    if (++statements > 512) fail('请减少流程图语句数量', 'Please use fewer flowchart statements.')
    if (!direction) {
      const header = take(/^(?:flowchart|graph)[ \t]+(LR|RL|TD|TB|BT)\b/i)
      if (!header) fail('请以 flowchart LR 或 graph TD 开头', 'Start with flowchart LR or graph TD.')
      direction = header[1].toUpperCase()
    } else if (take(/^classDef[ \t]+/)) {
      const names = [key()]
      while (take(/^[ \t]*,/)) names.push(key())
      const style = paint()
      for (const name of names) classes.set(name, style)
    } else if (take(/^style[ \t]+/)) {
      rules.push({ pos: pos(), key: key(), value: paint() })
    } else if (take(/^class[ \t]+/)) {
      const at = pos()
      const names = [key()]
      while (take(/^[ \t]*,/)) names.push(key())
      const value = key()
      for (const name of names) rules.push({ pos: at, key: name, value })
    } else {
      let from = group()
      while (rest && !/^(?:[;\n]|%%)/.test(rest)) {
        const style = arrow()
        const to = group()
        if (links.length + from.length * to.length > 128) fail('最多 128 条连线', 'Use at most 128 edges.')
        for (const a of from) for (const b of to) links.push({ from: a, to: b, style })
        from = to
      }
    }
    space()
    if (rest && !/^(?:[;\n]|%%)/.test(rest))
      fail('请另起一行或用分号分隔语句', 'Separate statements with a newline or a semicolon.')
  }
  if (!boxes.size)
    fail('请添加节点，例如 A["输入"] --> B["输出"]', 'Add nodes such as A["Input"] --> B["Output"].')
  const nodes = [...boxes.values()]
  for (const box of nodes) {
    const input = links.filter((e) => e.to === box).length
    const output = links.some((e) => e.from === box)
    const [fill, stroke, ink] = !input
      ? ['#eef4fc', '#7496c8', '#26456d']
      : !output
        ? ['#dff5f0', '#389888', '#175d54']
        : input > 1 || box.kind === 'diamond'
          ? ['#fff1dc', '#db9846', '#794611']
          : ['#e4eeff', '#5783ce', '#204886']
    Object.assign(box, { fill, stroke, ink }, classes.get('default'))
  }
  for (const rule of rules) {
    const box = boxes.get(rule.key)
    if (!box) fail(`样式引用了不存在的节点 ${rule.key}`, `Unknown node ${rule.key}`, rule.pos)
    const style = typeof rule.value === 'string' ? classes.get(rule.value) : rule.value
    if (!style) fail(`未定义样式类 ${rule.value}`, `Unknown class ${rule.value}`, rule.pos)
    Object.assign(box, style)
  }
  return { direction, nodes, links }
}
