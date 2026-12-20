import { tr } from './i18n'
import { strFromU8, unzipSync, type Unzipped } from 'fflate'
import { convertPage } from './visioPage'

export type VisioFile = Awaited<ReturnType<typeof readVisio>>
export type Master = { name: string; shapes: Element[]; part: string }
export type VisioResources = {
  masters: Map<string, Master>
  styles: Map<string, Element>
  colors: Map<string, string>
  fonts: string[]
  image: (part: string, foreign: Element) => string | undefined
}

const MB = 1024 * 1024
function unpack(bytes: Uint8Array) {
  let total = 0
  try {
    const parts = unzipSync(bytes, {
      filter: (entry) => {
        if (!/\.(xml|rels|png|jpe?g|webp|gif|bmp)$/i.test(entry.name)) return false
        total += entry.originalSize
        if (total > 160 * MB || entry.originalSize > 40 * MB) throw new RangeError()
        return true
      },
    })
    return new Map(Object.entries(parts).map(([key, value]) => [key.toLowerCase(), value]))
  } catch (error) {
    if (error instanceof RangeError) throw new Error(tr('Visio 解压后过大，请先拆分绘图'))
    throw new Error(tr('无法解压 VSDX，请确认文件完整且未加密'))
  }
}

function relationId(element: Element) {
  const rel = element.querySelector(':scope > Rel')
  return (
    rel?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') ??
    rel?.getAttribute('r:id') ??
    ''
  )
}

// 只沿包内的 OPC 关系找部件，不读取外部链接或执行 ShapeSheet 公式。
function reader(parts: Map<string, Unzipped[string]>) {
  const relations = new Map<string, Map<string, { type: string; path: string }>>()
  function xml(path: string) {
    const data = parts.get(path.toLowerCase())
    if (!data) throw new Error(tr('VSDX 缺少 {0}', path))
    const raw = strFromU8(data)
    if (/<!DOCTYPE/i.test(raw)) throw new Error(tr('不支持含文档类型声明的 Visio 文件'))
    const doc = new DOMParser().parseFromString(raw, 'application/xml')
    if (doc.querySelector('parsererror')) throw new Error(tr('VSDX 的 {0} 无法解析', path))
    return doc.documentElement
  }
  function links(from: string) {
    const cached = relations.get(from)
    if (cached) return cached
    const index = from.lastIndexOf('/') + 1
    const rels = `${from.slice(0, index)}_rels/${from.slice(index)}.rels`
    const map = new Map<string, { type: string; path: string }>()
    relations.set(from, map)
    if (!parts.has(rels.toLowerCase())) return map
    for (const item of xml(rels).children) {
      const target = item.getAttribute('Target')
      if (!target || item.getAttribute('TargetMode') === 'External' || /^[\w+-]+:|^\/\//.test(target))
        continue
      const url = new URL(target, `https://package.invalid/${from}`)
      if (url.origin !== 'https://package.invalid') continue
      const key = url.pathname.slice(1).toLowerCase()
      const path = parts.has(key) ? key : decodeURIComponent(key)
      const type = item.getAttribute('Type')?.split('/').pop() ?? ''
      map.set(item.getAttribute('Id') ?? '', { type, path })
    }
    return map
  }
  function named(from: string, type: string, fallback: string) {
    return Array.from(links(from).values()).find((rel) => rel.type === type)?.path ?? fallback
  }
  function target(from: string, element: Element) {
    return links(from).get(relationId(element))?.path
  }
  function image(part: string, foreign: Element) {
    const path = target(part, foreign)
    const data = path && parts.get(path)
    if (!data || data.length > 15 * MB) return
    const type = data[0] === 137 ? 'png' : data[0] === 255 ? 'jpeg' : data[0] === 82 ? 'webp' : undefined
    if (!type) return
    const chunks: string[] = []
    for (let i = 0; i < data.length; i += 24576)
      chunks.push(btoa(String.fromCharCode(...data.subarray(i, i + 24576))))
    return `data:image/${type};base64,${chunks.join('')}`
  }
  return { xml, target, named, image }
}

export async function readVisio(file: File) {
  if (file.size > 64 * MB) throw new Error(tr('VSDX 文件超过 64 MB，请先拆分绘图'))
  const parts = unpack(new Uint8Array(await file.arrayBuffer()))
  const { xml, target, named, image } = reader(parts)
  const documentPath = named('', 'document', 'visio/document.xml')
  const document = xml(documentPath)
  if (document.localName !== 'VisioDocument') throw new Error(tr('所选文件不是 Visio 绘图'))
  const pageIndex = named(documentPath, 'pages', 'visio/pages/pages.xml')
  const pages = Array.from(xml(pageIndex).querySelectorAll('Page'), (item, i) => ({
    name: item.getAttribute('Name') || item.getAttribute('NameU') || tr('第 {0} 页', i + 1),
    path: target(pageIndex, item) ?? `visio/pages/page${i + 1}.xml`,
    sheet: item.querySelector('PageSheet'),
    background: item.getAttribute('Background') === '1',
  }))
  if (!pages.length) throw new Error(tr('Visio 文件中没有可打开的页面'))
  const masters = new Map<string, Master>()
  const masterIndex = named(documentPath, 'masters', 'visio/masters/masters.xml')
  if (parts.has(masterIndex)) {
    for (const master of xml(masterIndex).querySelectorAll('Master')) {
      const part = target(masterIndex, master)
      if (!part || !parts.has(part)) continue
      masters.set(master.getAttribute('ID') ?? '', {
        name: master.getAttribute('NameU') ?? master.getAttribute('Name') ?? '',
        shapes: Array.from(xml(part).querySelectorAll(':scope > Shapes > Shape')),
        part,
      })
    }
  }
  const styles = new Map<string, Element>()
  for (const style of document.querySelectorAll('StyleSheet'))
    styles.set(style.getAttribute('ID') ?? '', style)
  const colors = new Map<string, string>()
  for (const color of document.querySelectorAll('ColorEntry'))
    colors.set(color.getAttribute('IX') ?? '', color.getAttribute('RGB') ?? '')
  const fonts = Array.from(document.querySelectorAll('FaceName'), (f) => f.getAttribute('NameU') ?? 'Arial')
  const resources = { styles, masters, colors, fonts, image }
  return {
    pages: pages.map((page) => ({ id: page.path, name: page.name, background: page.background })),
    open(index: number) {
      const page = pages[index]
      const name = file.name.replace(/\.vsdx$/i, '') + (pages.length > 1 ? ` · ${page.name}` : '')
      const content = xml(page.path)
      if (content.localName !== 'PageContents') throw new Error(tr('无法读取 Visio 页面的图形'))
      return convertPage(name, content, page.sheet, page.path, resources)
    },
  }
}
