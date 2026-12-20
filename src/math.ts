import { tr } from './i18n'
import type { LiteElement } from 'mathjax-full/js/adaptors/lite/Element.js'
import { liteAdaptor } from 'mathjax-full/js/adaptors/liteAdaptor.js'
import { RegisterHTMLHandler } from 'mathjax-full/js/handlers/html.js'
import { TeX } from 'mathjax-full/js/input/tex.js'
import 'mathjax-full/js/input/tex/ams/AmsConfiguration.js'
import 'mathjax-full/js/input/tex/boldsymbol/BoldsymbolConfiguration.js'
import { mathjax } from 'mathjax-full/js/mathjax.js'
import { SVG } from 'mathjax-full/js/output/svg.js'

type Formula = Readonly<{ svg: string; width: number; height: number; error?: string }>
const cache = new Map<string, Formula>()
const adaptor = liteAdaptor()
RegisterHTMLHandler(adaptor)

// 只注册本地数学宏，禁用按需加载。每个公式都携带完整字形，复制和导出无需同步 defs。
const input = new TeX({
  packages: ['base', 'ams', 'boldsymbol'],
  maxMacros: 256,
  maxBuffer: 4096,
  formatError: (_jax: unknown, err: { message: string }) => {
    throw new Error(err.message)
  },
})
function rethrow(_doc: unknown, _item: unknown, err: unknown): never {
  throw err
}
const math = mathjax.document('', {
  InputJax: input,
  OutputJax: new SVG({ fontCache: 'none', internalSpeechTitles: false }),
  compileError: rethrow,
  typesetError: rethrow,
})

// 项目文件可能来自外部。仅保留几何图元和数值属性，剔除链接、CSS、ID 及元数据。
const shapes = new Set(['svg', 'g', 'path', 'rect', 'line', 'polygon', 'polyline', 'circle'])
const geometry = new Set([
  'viewBox',
  'transform',
  'd',
  'width',
  'height',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'points',
  'stroke-width',
  'stroke-dasharray',
])
function clean(node: LiteElement) {
  if (node.kind === 'text') throw new Error(tr('公式字库缺少该字符，请改用普通文本标注'))
  if (!shapes.has(node.kind)) throw new Error(tr('公式包含不支持的元素'))
  for (const { name, value } of adaptor.allAttributes(node)) {
    if (name === 'fill' || name === 'stroke') {
      if (value !== 'currentColor' && value !== 'none') throw new Error(tr('请使用图形属性设置公式颜色'))
    } else if (!geometry.has(name)) {
      adaptor.removeAttribute(node, name)
    } else if (!/^[\w.,+() -]*$/.test(value) || /url|NaN|Infinity/i.test(value)) {
      throw new Error(tr('公式的图形参数无效'))
    }
  }
  for (const child of node.children) {
    if (!('children' in child)) throw new Error(tr('公式包含非矢量内容'))
    clean(child)
  }
}

function typeset(source: string): Formula {
  if (!source) throw new Error(tr('请输入 LaTeX 公式'))
  // 独立标签不使用跨公式状态、用户指定的 MathML 属性或由输入控制展开规模的环境。
  if (
    /\\(?:DeclareMathOperator|mmlToken|label|ref|eqref|tag|sideset|pmb)(?![a-zA-Z])|align(?:ed)?at/.test(
      source,
    )
  ) {
    throw new Error(tr('该命令或环境不支持独立公式，请使用 operatorname 或 aligned 等写法'))
  }
  input.reset()
  const root = adaptor.firstChild(math.convert(source, { display: true }))
  if (root?.kind !== 'svg' || !('children' in root)) throw new Error(tr('无法生成公式'))
  const box = String(adaptor.getAttribute(root, 'viewBox')).split(' ').map(Number)
  if (box.length !== 4 || !box.every(Number.isFinite) || box[2] <= 0 || box[3] <= 0) {
    throw new Error(tr('公式尺寸无效，请检查表达式'))
  }
  clean(root)
  // 斜体 j 等字形会略超出排版框，嵌套 SVG 默认裁剪，四边预留少量空间。
  box[0] -= 60
  box[1] -= 20
  box[2] += 120
  box[3] += 40
  adaptor.setAttribute(root, 'viewBox', box.join(' '))
  adaptor.setAttribute(root, 'xmlns', 'http://www.w3.org/2000/svg')
  adaptor.setAttribute(root, 'width', '100%')
  adaptor.setAttribute(root, 'height', '100%')
  // MathJax SVG 的 1000 个坐标单位对应 1 em，交由画布根据字号计算实际尺寸。
  return { svg: adaptor.outerHTML(root), width: box[2] / 1000, height: box[3] / 1000 }
}

function invalid(error: string): Formula {
  return { svg: '', width: 1, height: 1, error }
}

export function renderFormula(tex: string): Formula {
  if (typeof tex !== 'string' || tex.length > 1024) return invalid(tr('单个公式最多支持 1024 个字符'))
  let source = tex.trim()
  for (const [left, right] of [
    ['$$', '$$'],
    ['$', '$'],
    ['\\(', '\\)'],
    ['\\[', '\\]'],
  ]) {
    if (source.startsWith(left) && source.endsWith(right)) {
      source = source.slice(left.length, -right.length).trim()
      break
    }
  }
  const hit = cache.get(source)
  if (hit) return hit
  let result: Formula
  try {
    result = typeset(source)
  } catch (err) {
    result = invalid(err instanceof Error ? err.message : tr('LaTeX 公式解析失败'))
  }
  if (!result.error && result.svg.length <= 65536) {
    if (cache.size >= 96) cache.delete(cache.keys().next().value ?? '')
    cache.set(source, result)
  }
  return result
}
