import { strToU8, zipSync, type Zippable } from 'fflate'
import { isGlyph, node, sides, type Edge, type Project, type Shape } from './model'
import { port, type Point } from './routing'
import { visioEdges } from './vsdxEdges'
import { shapeGeometry } from './vsdxGeometry'

const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const visio = 'http://schemas.microsoft.com/visio/2010/relationships'
const ns = `xmlns="http://schemas.microsoft.com/office/visio/2012/main" xmlns:r="${office}" xml:space="preserve"`
const style = 'LineStyle="0" FillStyle="0" TextStyle="0"'
const xml = (data: string) => strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>${data}`)

function escapeXml(s: string) {
  return s
    .replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '�')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function cell(name: string, value: string | number, formula?: string) {
  const v = typeof value === 'number' ? Number(value.toPrecision(13)) : escapeXml(value)
  return `<Cell N="${name}" V="${v}"${formula ? ` F="${formula}"` : ''}/>`
}

function relationships(type: string, targets: string[]) {
  const items = targets.map(
    (target, i) => `<Relationship Id="rId${i + 1}" Type="${type}" Target="${target}"/>`,
  )
  return xml(
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items.join('')}</Relationships>`,
  )
}

function documentXml(fonts: Set<string>) {
  const names = Array.from(fonts, (name) => `<FaceName NameU="${escapeXml(name)}"/>`).join('')
  return xml(`<VisioDocument ${ns}>
<DocumentSettings TopPage="0" DefaultTextStyle="0" DefaultLineStyle="0" DefaultFillStyle="0" DefaultGuideStyle="0"><GlueSettings>9</GlueSettings><SnapSettings>65847</SnapSettings><DynamicGridEnabled>1</DynamicGridEnabled></DocumentSettings>
<FaceNames>${names}</FaceNames>
<StyleSheets><StyleSheet ID="0" NameU="No Style" Name="No Style">
<Cell N="EnableLineProps" V="1"/><Cell N="EnableFillProps" V="1"/><Cell N="EnableTextProps" V="1"/>
<Cell N="LineWeight" V="0.01"/><Cell N="LineColor" V="0"/><Cell N="LinePattern" V="1"/>
<Cell N="FillForegnd" V="1"/><Cell N="FillPattern" V="1"/><Cell N="VerticalAlign" V="1"/>
<Section N="Character"><Row IX="0"><Cell N="Font" V="Arial"/><Cell N="Color" V="0"/><Cell N="Size" U="PT" V="0.166666666666667"/></Row></Section>
<Section N="Paragraph"><Row IX="0"><Cell N="HorzAlign" V="1"/><Cell N="SpLine" V="-1"/></Row></Section>
</StyleSheet></StyleSheets><DocumentSheet ${style}/></VisioDocument>`)
}

function pagesXml(width: number, height: number) {
  return xml(`<Pages ${ns}>
<Page ID="0" NameU="Page-1" Name="Page-1" ViewScale="1" ViewCenterX="${width / 2}" ViewCenterY="${height / 2}">
<PageSheet ${style}>${cell('PageWidth', width)}${cell('PageHeight', height)}
<Cell N="PageScale" V="0.03937007874015748" U="MM"/><Cell N="DrawingScale" V="0.03937007874015748" U="MM"/>
<Cell N="DrawingSizeType" V="0"/><Cell N="DrawingScaleType" V="0"/>
</PageSheet><Rel r:id="rId1"/></Page></Pages>`)
}

function textXml(item: Shape | Edge, unit: number) {
  const flags = (item.bold ? 1 : 0) | (item.italic ? 2 : 0) | (item.underline ? 4 : 0)
  const align = 'align' in item ? { left: 0, center: 1, right: 2 }[item.align] : 1
  const character = [
    cell('Font', item.font),
    cell('AsianFont', item.font),
    cell('Style', flags),
    cell('Strikethru', Number(!!item.strike)),
    cell('Color', item.ink ?? item.stroke),
    `<Cell N="Size" V="${item.size * unit}" U="PT"/>`,
  ].join('')
  const paragraph = cell('HorzAlign', align) + cell('SpLine', -(item.lineHeight ?? 1.18))
  const body = item.text ? `<Text><cp IX="0"/><pp IX="0"/>${escapeXml(item.text)}</Text>` : ''
  return `<Section N="Character"><Row IX="0">${character}</Row></Section><Section N="Paragraph"><Row IX="0">${paragraph}</Row></Section>${body}`
}

// 使用和画布相同的锚点，公式使端点随目标图形缩放。Visio 的 Y 轴指向上方。
function connections(n: Shape, unit: number) {
  const rows = sides.map((side, i) => {
    const p = port(n, side)
    const x = p.x - n.x,
      y = n.y + n.h - p.y
    const data =
      cell('X', x * unit, `Width*${x / n.w}`) +
      cell('Y', y * unit, `Height*${y / n.h}`) +
      cell('DirX', [-1, 0, 1, 0][i]) +
      cell('DirY', [0, 1, 0, -1][i]) +
      cell('Type', 0)
    return `<Row IX="${i}">${data}</Row>`
  })
  return `<Section N="Connection">${rows.join('')}</Section>`
}

function nodeXml(
  n: Shape,
  id: number,
  unit: number,
  origin: Point,
  lineWidth = 0,
  picture?: { rid: number; kind: 'png' | 'jpeg' },
) {
  const w = n.w * unit,
    h = n.h * unit
  const pad = n.kind === 'text' ? 0 : 6 * unit
  // 画布允许长标签超出图形边缘。锚定左、中或右对齐点，避免导出时意外换行。
  const minimum = lineWidth ? (lineWidth + n.size * 0.2) * unit + 2 * pad : 0
  const textWidth = Math.max(w, minimum)
  const anchor = { left: 0, center: 0.5, right: 1 }[n.align]
  const bare = picture || n.kind === 'text'
  const cells = [
    cell('PinX', (n.x + n.w / 2 - origin.x) * unit),
    cell('PinY', (origin.y - n.y - n.h / 2) * unit),
    cell('Width', w),
    cell('Height', h),
    cell('LocPinX', w / 2, 'Width*0.5'),
    cell('LocPinY', h / 2, 'Height*0.5'),
    cell('Angle', 0),
    cell('ObjType', 1),
    cell('LineWeight', n.sw * unit),
    cell('LineColor', n.stroke),
    cell('LinePattern', bare || !n.sw ? 0 : n.dash ? 2 : 1),
    cell('FillForegnd', n.fill === 'none' ? 1 : n.fill),
    cell('FillPattern', bare || n.fill === 'none' ? 0 : 1),
    cell('VerticalAlign', { top: 0, middle: 1, bottom: 2 }[n.valign ?? 'middle']),
    ...['Left', 'Right', 'Top', 'Bottom'].map((direction) => cell(`${direction}Margin`, pad)),
    cell('TxtWidth', textWidth, minimum ? `MAX(Width,${minimum})` : 'Width'),
    cell('TxtHeight', h, 'Height'),
    cell('TxtPinX', w * anchor, `Width*${anchor}`),
    cell('TxtPinY', h / 2, 'Height*0.5'),
    cell('TxtLocPinX', textWidth * anchor, `TxtWidth*${anchor}`),
    cell('TxtLocPinY', h / 2, 'TxtHeight*0.5'),
  ]
  if (picture)
    cells.push(
      cell('ImgOffsetX', 0),
      cell('ImgOffsetY', 0),
      cell('ImgWidth', w, 'Width'),
      cell('ImgHeight', h, 'Height'),
    )
  const geometry = shapeGeometry(picture ? { ...n, kind: 'rect', radius: 0 } : n, unit)
  const content = picture
    ? `<ForeignData ForeignType="Bitmap" CompressionType="${picture.kind.toUpperCase()}" CompressionLevel="1" ExtentX="${w}" ExtentY="${h}"><Rel r:id="rId${picture.rid}"/></ForeignData>`
    : textXml(n, unit)
  return `<Shape ID="${id}" Type="${picture ? 'Foreign' : 'Shape'}" ${style}>${cells.join('')}${connections(n, unit)}${geometry}${content}</Shape>`
}

const types = `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/>
<Override PartName="/visio/document.xml" ContentType="application/vnd.ms-visio.drawing.main+xml"/>
<Override PartName="/visio/pages/pages.xml" ContentType="application/vnd.ms-visio.pages+xml"/>
<Override PartName="/visio/pages/page1.xml" ContentType="application/vnd.ms-visio.page+xml"/>
</Types>`

export async function visioDrawing(
  doc: Project,
  box: Pick<DOMRect, 'x' | 'y' | 'width' | 'height'>,
  widthMM: number,
  render: (n: Shape, unit: number) => Promise<Uint8Array>,
  lineWidths = new Map<string, number>(),
) {
  const unit = widthMM / 25.4 / box.width
  const origin = { x: box.x, y: box.y + box.height }
  const items = [...doc.nodes, ...doc.edges]
  const ids = new Map(items.map((item, i) => [item.id, i + 1]))
  const files: Zippable = {
    '[Content_Types].xml': xml(types),
    '_rels/.rels': relationships(`${visio}/document`, ['visio/document.xml']),
    'visio/document.xml': documentXml(new Set(['Arial', ...items.map((item) => item.font)])),
    'visio/_rels/document.xml.rels': relationships(`${visio}/pages`, ['pages/pages.xml']),
    'visio/pages/pages.xml': pagesXml(box.width * unit, box.height * unit),
    'visio/pages/_rels/pages.xml.rels': relationships(`${visio}/page`, ['page1.xml']),
  }
  const edges = visioEdges(doc, ids, unit, origin, (e) => textXml(e, unit))
  const media: string[] = []
  const frames: string[] = [],
    shapes: string[] = []
  if (doc.background.toLowerCase() !== '#ffffff') {
    const bg = node('rect', { x: box.x, y: box.y, w: box.width, h: box.height, fill: doc.background, sw: 0 })
    frames.push(nodeXml(bg, items.length + 1, unit, origin))
  }
  for (const [i, n] of doc.nodes.entries()) {
    if (n.kind === 'math' || isGlyph(n.kind) || n.kind === 'image') {
      const original = n.src?.match(/^data:image\/(png|jpeg);base64,/)
      const kind = original?.[1] === 'jpeg' ? 'jpeg' : 'png'
      const rid = media.length + 1
      const path = `media/image${rid}.${kind}`
      // PNG 和 JPEG 保留原文件，只有特殊图元和 WebP 需要在本机单独渲染。
      const data =
        original && n.src
          ? Uint8Array.from(atob(n.src.slice(original[0].length)), (c) => c.charCodeAt(0))
          : await render(n, unit)
      files[`visio/${path}`] = [data, { level: 0 }]
      media.push(`../${path}`)
      shapes.push(nodeXml(n, i + 1, unit, origin, 0, { rid, kind }))
    } else (n.kind === 'frame' ? frames : shapes).push(nodeXml(n, i + 1, unit, origin, lineWidths.get(n.id)))
  }
  if (media.length) files['visio/pages/_rels/page1.xml.rels'] = relationships(`${office}/image`, media)
  const connects = edges.connects ? `<Connects>${edges.connects}</Connects>` : ''
  files['visio/pages/page1.xml'] = xml(
    `<PageContents ${ns}><Shapes>${frames.join('')}${edges.shapes}${shapes.join('')}</Shapes>${connects}</PageContents>`,
  )
  return new Blob([new Uint8Array(zipSync(files))], { type: 'application/vnd.ms-visio.drawing' })
}
