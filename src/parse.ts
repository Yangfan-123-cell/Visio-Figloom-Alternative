import { tr } from './i18n'
import {
  blank,
  edge,
  labels,
  node,
  sides,
  type Edge,
  type End,
  type Kind,
  type Project,
  type Shape,
} from './model.ts'

import type { Workspace } from './projectFile'

type Fields = Record<string, unknown>

function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message)
}

function object(value: unknown): Fields {
  check(value && typeof value === 'object' && !Array.isArray(value), tr('项目中缺少有效的对象'))
  return value as Fields
}

function number(value: unknown, key: string, min = -1e7, max = 1e7) {
  check(typeof value === 'number' && value >= min && value <= max, tr('{0} 数值无效或超出范围', key))
  return value
}

function choice<const T extends string>(value: unknown, allowed: readonly T[], key: string): T {
  check(typeof value === 'string' && allowed.includes(value as T), tr('{0} 选项无效', key))
  return value as T
}

function id(value: unknown) {
  check(typeof value === 'string' && /^[\p{L}\d_.-]{1,128}$/u.test(value), tr('缺少或无效的 ID'))
  return value
}

function color(value: unknown) {
  check(typeof value === 'string' && /^#[\da-f]{6}$/i.test(value), tr('颜色应为 #RRGGBB 格式'))
  return value
}

function point(value: unknown) {
  const p = object(value)
  return { x: number(p.x, 'X'), y: number(p.y, 'Y') }
}

// MIME 声明和文件头必须一致。只解码前 12 字节，不额外复制整张图片。
export function image(value: unknown) {
  const error = tr('图片必须是内嵌的 PNG、JPEG 或 WebP，原图不超过 15 MB')
  check(typeof value === 'string', error)
  const header = /^data:image\/(png|jpeg|webp);base64,/.exec(value)
  check(header, error)
  const body = value.slice(header[0].length)
  check(
    body.length <= 20 * 1024 * 1024 && body.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(body),
    error,
  )
  const bytes = atob(body.slice(0, 16))
  if (header[1] === 'png') check(bytes.startsWith('\x89PNG\r\n\x1a\n'), error)
  if (header[1] === 'jpeg') check(bytes.startsWith('\xff\xd8\xff'), error)
  if (header[1] === 'webp') check(bytes.startsWith('RIFF') && bytes.slice(8) === 'WEBP', error)
  return value
}

// 先构造默认图元，再逐项赋值，避免将未知字段直接传给渲染器。
function style(item: Shape | Edge, data: Fields) {
  if ('stroke' in data) item.stroke = color(data.stroke)
  if ('sw' in data) item.sw = number(data.sw, tr('线宽'), 0, 1000)
  if ('size' in data) item.size = number(data.size, tr('字号'), 1, 1000)
  if ('lineHeight' in data) item.lineHeight = number(data.lineHeight, tr('行距'), 0.5, 5)
  if ('ink' in data) item.ink = color(data.ink)
  for (const key of ['bold', 'italic', 'underline', 'strike'] as const) {
    if (!(key in data)) continue
    check(typeof data[key] === 'boolean', tr('{0} 应为布尔值', key))
    item[key] = data[key]
  }
  if ('dash' in data) {
    check(typeof data.dash === 'boolean', tr('虚线设置无效'))
    item.dash = data.dash
  }
  if ('text' in data) {
    check(typeof data.text === 'string', tr('标签应为字符串'))
    item.text = data.text
  }
  if ('font' in data) {
    check(
      typeof data.font === 'string' && /^[\p{L}\p{M}\d_. -]{1,128}$/u.test(data.font) && data.font.trim(),
      tr('字体名称无效'),
    )
    item.font = data.font
  }
}

const kinds = Object.keys(labels) as Kind[]
function shape(value: unknown) {
  const data = object(value)
  const item = node(choice(data.kind, kinds, tr('图形类型')), { id: id(data.id), ...point(data) })
  style(item, data)
  if ('w' in data) item.w = number(data.w, tr('宽度'), 0.0001)
  if ('h' in data) item.h = number(data.h, tr('高度'), 0.0001)
  if ('fill' in data) item.fill = data.fill === 'none' ? 'none' : color(data.fill)
  if ('valign' in data) item.valign = choice(data.valign, ['top', 'middle', 'bottom'], tr('垂直对齐方式'))
  if ('radius' in data) item.radius = number(data.radius, tr('圆角'), 0)
  if ('align' in data) item.align = choice(data.align, ['left', 'center', 'right'], tr('对齐方式'))
  if ('group' in data) item.group = id(data.group)
  if ('outline' in data) {
    check(
      item.kind === 'rect' &&
        typeof data.outline === 'string' &&
        data.outline.startsWith('M ') &&
        data.outline.length < 1000000,
      tr('自定义轮廓无效'),
    )
    const parts = data.outline.split(' ')
    for (let i = 0; i < parts.length;) {
      const command = parts[i++]
      const count = command === 'M' || command === 'L' ? 2 : command === 'Q' ? 4 : command === 'C' ? 6 : 0
      check(count > 0, tr('轮廓指令无效'))
      for (let j = 0; j < count; j++) {
        const v = parts[i++]
        check(v && String(Number(v)) === v, tr('轮廓坐标无效'))
        number(Number(v), tr('轮廓坐标'), -10000, 10000)
      }
    }
    item.outline = data.outline
  }
  if (item.kind === 'image') item.src = image(data.src)
  else check(!('src' in data), tr('只有图片节点可以包含图片源'))
  if ('locked' in data) {
    check(typeof data.locked === 'boolean', tr('locked 应为布尔值'))
    item.locked = data.locked
  }
  return item
}

export function parseProject(raw: string): Project {
  return readProject(raw).project
}

export function readProject(raw: string): { project: Project; workspace?: Workspace } {
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    throw new Error(tr('无法读取项目，请检查 JSON 格式'))
  }
  const data = object(value)
  check(data.version === 1, tr('不支持的项目版本'))
  check(Array.isArray(data.nodes) && Array.isArray(data.edges), tr('项目缺少图形或连线列表'))
  const doc = blank()
  doc.width = number(data.width, tr('画布宽度（100–100000）'), 100, 100000)
  doc.height = number(data.height, tr('画布高度（100–100000）'), 100, 100000)
  if ('autoExpand' in data) {
    check(typeof data.autoExpand === 'boolean', tr('自动扩展设置无效'))
    doc.autoExpand = data.autoExpand
  }
  if ('name' in data) {
    check(typeof data.name === 'string', tr('项目名无效'))
    doc.name = data.name
  }
  if ('background' in data) doc.background = color(data.background)
  doc.nodes = data.nodes.map(shape)
  const nodeIds = new Set(doc.nodes.map((item) => item.id))
  function endpoint(value: unknown): End {
    const p = object(value)
    if (!('id' in p)) return point(p)
    const key = id(p.id)
    check(nodeIds.has(key), tr('连线引用了不存在的图形 {0}', key))
    return { id: key, side: choice(p.side, sides, tr('连接点')) }
  }
  doc.edges = data.edges.map((value) => {
    const line = object(value)
    const item = edge(endpoint(line.start), endpoint(line.end), { id: id(line.id) })
    style(item, line)
    if ('kind' in line) item.kind = choice(line.kind, ['elbow', 'curve', 'straight'], tr('连线类型'))
    if ('arrow' in line) item.arrow = choice(line.arrow, ['none', 'end', 'both'], tr('箭头'))
    if ('via' in line) {
      check(Array.isArray(line.via), tr('连线折点应为数组'))
      item.via = line.via.map(point)
    }
    return item
  })
  const ids = new Set([...doc.nodes, ...doc.edges].map((item) => item.id))
  check(ids.size === doc.nodes.length + doc.edges.length, tr('图形或连线的 ID 重复'))
  check(!doc.nodes.some((item) => item.group && ids.has(item.group)), tr('分组 ID 与图形或连线重复'))
  if (data.workspace === undefined) return { project: doc }
  const workspace = object(data.workspace)
  const v = object(workspace.view),
    s = object(workspace.settings)
  check(
    typeof s.snap === 'boolean' && typeof s.grid === 'boolean' && typeof s.points === 'boolean',
    tr('画布辅助设置无效'),
  )
  return {
    project: doc,
    workspace: {
      view: {
        x: number(v.x, tr('视口 X'), -1e9, 1e9),
        y: number(v.y, tr('视口 Y'), -1e9, 1e9),
        zoom: number(v.zoom, tr('缩放'), 0.001, 10000),
      },
      settings: {
        snap: s.snap,
        grid: s.grid,
        points: s.points,
        widthMM: number(s.widthMM, tr('导出宽度'), 10, 600),
      },
    },
  }
}
