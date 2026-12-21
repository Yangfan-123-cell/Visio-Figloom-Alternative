import { blank, bounds, clamp, duplicate, move, node, pathOf, uid, type Project } from './model'
import { tr } from './i18n'
import type { Point } from './routing'
import { parseProject } from './parse'

export type Asset = { id: string; name: string; source: string; doc: Project }
export type Clip = Omit<Asset, 'id' | 'doc'> & { src: string; w: number; h: number }

// 边缘的自由连线、手动折点和组合都属于素材。跨选区的连线只在明确选择时复制。
function fragmentBounds(doc: Project) {
  const byId = new Map(doc.nodes.map((n) => [n.id, n]))
  const points = doc.edges.flatMap((e) => {
    const path = pathOf(byId, e)
    return [path.start, path.end, path.label, ...(e.via ?? [])]
  })
  return bounds([...doc.nodes, ...points.map((p) => ({ ...p, w: 0, h: 0 }))])
}
function allIds(doc: Project) {
  return [...doc.nodes, ...doc.edges].map((n) => n.id)
}
export function collectAsset(doc: Project, ids: string[]): Asset {
  const part = duplicate(blank(), doc, ids, 0).doc
  if (!part.nodes.length && !part.edges.length) throw new Error(tr('请先选择图形或连线'))
  const box = fragmentBounds(part)
  const width = Math.max(100, Math.ceil(box.w + 28)),
    height = Math.max(100, Math.ceil(box.h + 28))
  if (Math.max(width, height) > 100000) throw new Error(tr('所选区域过大，请缩小选区'))
  const centered = move(part, allIds(part), (width - box.w) / 2 - box.x, (height - box.h) / 2 - box.y)
  const name =
    part.nodes
      .find((n) => n.text.trim())
      ?.text.trim()
      .split('\n')[0]
      .slice(0, 80) || tr('新素材')
  return { id: uid(), name, source: doc.name.slice(0, 300), doc: { ...centered, width, height, name } }
}
export function clipAsset(clip: Clip): Asset {
  const { name, source, w, h, src } = clip
  const k = Math.min(1, 360 / Math.max(w, h))
  const shape = node('image', { src, w: w * k, h: h * k })
  return { ...collectAsset({ ...blank(), name: source, nodes: [shape] }, [shape.id]), name }
}

export function diagramCenter(doc: Project, part: Project): Point | undefined {
  const fixed = doc.autoExpand === false
  if (fixed && (part.width > doc.width || part.height > doc.height)) return
  const center = { x: doc.width / 2, y: doc.height / 2 }
  if (!doc.nodes.length && !doc.edges.length) return center
  const box = fragmentBounds(doc)
  const y = box.y + box.h + part.height / 2 + 8
  if (!fixed || y + part.height / 2 <= doc.height) return { ...center, y }
  if (box.y >= part.height) return { ...center, y: box.y - part.height / 2 }
  if (box.x >= part.width) return { ...center, x: box.x - part.width / 2 }
  if (doc.width - box.x - box.w >= part.width) return { ...center, x: box.x + box.w + part.width / 2 }
  return center
}
export function insertFragment(doc: Project, source: Project, center: Point, exact = false) {
  const result = duplicate(blank(), source, allIds(source), 0)
  const part = result.doc
  const box = fragmentBounds(part)
  let x = Math.round(center.x - box.w / 2),
    y = Math.round(center.y - box.h / 2)
  // 手动拖放精确落点。单击则错开已有对象，避免看不出已插入。
  if (!exact) {
    for (let i = 0; i < 12 && doc.nodes.some((n) => Math.abs(n.x - x) < 6 && Math.abs(n.y - y) < 6); i++) {
      x += 22
      y += 22
    }
  }
  if (doc.autoExpand === false) {
    x = clamp(x, 0, Math.max(0, doc.width - box.w))
    y = clamp(y, 0, Math.max(0, doc.height - box.h))
  }
  const copy = move(part, allIds(part), x - box.x, y - box.y)
  return {
    doc: { ...doc, nodes: [...doc.nodes, ...copy.nodes], edges: [...doc.edges, ...copy.edges] },
    ids: [...copy.nodes, ...copy.edges.filter((e) => !('id' in e.start) || !('id' in e.end))].map(
      (item) => item.id,
    ),
  }
}

export const libraryLimit = 100 * 1024 * 1024
export function exportAssets(list: Asset[]) {
  const data = JSON.stringify({
    format: 'figloom-assets',
    version: 1,
    items: list.map(({ name, source, doc }) => ({ name, source, doc: { ...doc, name } })),
  })
  const blob = new Blob([data], { type: 'application/json' })
  if (blob.size > libraryLimit || list.length > 1000) throw new Error(tr('素材包超过限制，请搜索后分批导出'))
  return blob
}
export function readAssets(raw: string): Asset[] {
  const invalid = () => new Error(tr('素材包无效或超出限制'))
  if (raw.length > libraryLimit) throw invalid()
  let data: { format?: unknown; version?: unknown; items?: unknown }
  try {
    data = JSON.parse(raw)
  } catch {
    throw invalid()
  }
  if (
    data?.format !== 'figloom-assets' ||
    data.version !== 1 ||
    !Array.isArray(data.items) ||
    !data.items.length ||
    data.items.length > 1000
  )
    throw invalid()
  return data.items.map((item: Partial<Asset>) => {
    if (
      typeof item?.name !== 'string' ||
      !item.name.trim() ||
      item.name.length > 120 ||
      typeof item.source !== 'string' ||
      item.source.length > 300 ||
      !item.doc
    )
      throw invalid()
    const doc = parseProject(JSON.stringify(item.doc))
    if (!doc.nodes.length && !doc.edges.length) throw invalid()
    return { id: uid(), name: item.name, source: item.source, doc }
  })
}
