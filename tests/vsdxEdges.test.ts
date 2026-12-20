import assert from 'node:assert/strict'
import test from 'node:test'
import { blank, edge, node, type Edge, type Project } from '../src/model.ts'
import { templates } from '../src/templates.ts'
import { visioEdges } from '../src/vsdxEdges.ts'

const origin = { x: 25, y: 200 }
const read = (xml: string) =>
  Object.fromEntries(Array.from(xml.matchAll(/<Cell N="(\w+)" V="([^"]+)"/g), (m) => [m[1], Number(m[2])]))
const ids = new Map([
  ['left', 7],
  ['right', 13],
  ['edge', 21],
])
const text = (e: Edge) =>
  e.text ? `<Cell N="VerticalAlign" V="1"/><Section N="Character"/><Text>${e.text}</Text>` : ''
const project = (opts: Partial<Edge> = {}): Project => ({
  ...blank(),
  nodes: [
    node('rect', { id: 'left', x: 50, y: 75, w: 50, h: 50 }),
    node('ellipse', { id: 'right', x: 300, y: 75, w: 50, h: 50 }),
  ],
  edges: [
    edge(
      { id: 'left', side: 'right' },
      { id: 'right', side: 'left' },
      { id: 'edge', kind: 'straight', ...opts },
    ),
  ],
})

test('胶连的起终点引用节点的连接行，坐标使用裁切原点和英寸', () => {
  const { shapes, connects } = visioEdges(project(), ids, 0.01, origin, text)
  assert.match(shapes, /<Shape ID="21"/)
  for (const [name, value, sheet, n] of [
    ['BeginX', 0.75, 7, 3],
    ['BeginY', 1, 7, 3],
    ['EndX', 2.75, 13, 1],
    ['EndY', 1, 13, 1],
  ]) {
    const glue = `PAR(PNT(Sheet.${sheet}!Connections.X${n},Sheet.${sheet}!Connections.Y${n}))`
    assert.ok(shapes.includes(`<Cell N="${name}" V="${value}" F="${glue}"/>`))
  }
  assert.ok(
    connects.includes(
      '<Connect FromSheet="21" FromCell="BeginX" FromPart="9" ToSheet="7" ToCell="Connections.X3" ToPart="102"/>',
    ),
  )
  assert.ok(
    connects.includes(
      '<Connect FromSheet="21" FromCell="EndX" FromPart="12" ToSheet="13" ToCell="Connections.X1" ToPart="100"/>',
    ),
  )
})

test('自由端不生成胶连，折线拐角、线宽、虚线和双向箭头写入原生单元格', () => {
  const doc = project({
    kind: 'elbow',
    dash: true,
    sw: 3,
    stroke: '#884488',
    arrow: 'both',
    end: { x: 250, y: 25 },
  })
  const { shapes, connects } = visioEdges(doc, ids, 0.01, origin, text)
  assert.doesNotMatch(connects, /EndX/)
  assert.match(shapes, /<Cell N="EndY" V="1.75"\/>/)
  assert.match(shapes, /T="LineTo"/)
  assert.match(shapes, /T="RelQuadBezTo"/)
  for (const [key, value] of [
    ['LineColor', '#884488'],
    ['LineWeight', '0.03'],
    ['LinePattern', '2'],
    ['BeginArrow', '4'],
    ['EndArrow', '4'],
  ]) {
    assert.ok(shapes.includes(`N="${key}" V="${value}"`))
  }
})

test('贝塞尔曲线与标签保留在同一图形中，Shape 单元格位于各 Section 前', () => {
  const doc = project({ kind: 'curve', text: '融合', via: [{ x: 200, y: 50 }] })
  const { shapes } = visioEdges(doc, ids, 0.01, origin, text)
  assert.match(shapes, /T="RelQuadBezTo"/)
  assert.match(shapes, /N="TxtPinX"/)
  assert.match(shapes, /N="TxtPinY"/)
  assert.ok(shapes.indexOf('N="VerticalAlign"') < shapes.indexOf('<Section'))
  assert.match(shapes, /<Text>融合<\/Text><\/Shape>$/)
  const cubic = visioEdges(
    project({
      kind: 'curve',
      end: { id: 'right', side: 'top' },
      via: [
        { x: 180, y: 60 },
        { x: 230, y: 50 },
      ],
    }),
    ids,
    0.01,
    origin,
    text,
  )
  assert.match(cubic.shapes, /T="RelCubBezTo"/)
  assert.match(cubic.connects, /ToCell="Connections.X2" ToPart="101"/)
})

test('零长线、自由端和各模板导出时没有无效值，每条边只生成一个可编辑图形', () => {
  const collapsed = project({ start: { x: 10, y: 5 }, end: { x: 10, y: 5 }, kind: 'curve' })
  for (const doc of [collapsed, ...templates.map((make) => make())]) {
    const allIds = new Map([...doc.nodes, ...doc.edges].map((item, i) => [item.id, i + 1]))
    const { shapes, connects } = visioEdges(doc, allIds, 0.01, origin, text)
    assert.doesNotMatch(shapes + connects, /NaN|Infinity|undefined/)
    assert.equal(shapes.match(/<Shape /g)?.length ?? 0, doc.edges.length)
    const linked = doc.edges.flatMap((e) => [e.start, e.end]).filter((p) => 'id' in p)
    assert.equal(connects.match(/<Connect /g)?.length ?? 0, linked.length)
  }
})

test('把倾斜曲线的相对控制点和文字锚点还原到页面后，两者在手柄位置相交', () => {
  const doc = project({
    kind: 'curve',
    start: { x: 260, y: 150 },
    end: { x: 80, y: 30 },
    via: [{ x: 135, y: 125 }],
    text: 'Score',
  })
  const { shapes } = visioEdges(doc, ids, 0.01, origin, text)
  const shape = read(shapes.split('<Section')[0])
  const curve = read(shapes.split('T="RelQuadBezTo"')[1])
  const cos = Math.cos(shape.Angle),
    sin = Math.sin(shape.Angle)
  function check(x: number, y: number) {
    const dx = x - shape.LocPinX,
      dy = y - shape.LocPinY
    assert.ok(Math.abs(shape.PinX + dx * cos - dy * sin - 1.1) < 1e-8)
    assert.ok(Math.abs(shape.PinY + dx * sin + dy * cos - 0.75) < 1e-8)
  }
  check(((curve.A * 2 + curve.X) * shape.Width) / 4, ((0.5 + curve.B * 2 + curve.Y) * shape.Height) / 4)
  check(shape.TxtPinX, shape.TxtPinY)
  assert.equal(shape.Angle + shape.TxtAngle, 0)
})

test('端点重合的曲线保留横向弧度、重合位置和文字中点', () => {
  const p = { x: 100, y: 100 }
  const doc = project({ kind: 'curve', start: p, end: p, via: [{ x: 200, y: 100 }], text: 'loop' })
  const { shapes } = visioEdges(doc, ids, 0.01, origin, text)
  const shape = read(shapes.split('<Section')[0])
  const start = read(shapes.split('T="MoveTo"')[1].split('</Row>')[0])
  const curve = read(shapes.split('T="RelQuadBezTo"')[1])
  assert.ok(shape.Width > 0)
  const pageX = (x: number) => shape.PinX + x - shape.LocPinX
  assert.equal(pageX(start.X), 0.75)
  assert.equal(pageX(curve.X * shape.Width), 0.75)
  assert.equal(pageX(curve.A * shape.Width), 2.75)
  assert.equal(pageX(shape.TxtPinX), 1.75)
})

test('重合端点的折返路径保留负方向折点和绑定关系', () => {
  const end = { id: 'left', side: 'right' } as const
  for (const kind of ['elbow', 'straight'] as const) {
    const doc = project({ kind, start: end, end, via: [{ x: 0, y: 100 }] })
    const { shapes, connects } = visioEdges(doc, ids, 0.01, origin, text)
    const shape = read(shapes.split('<Section')[0])
    const rows = Array.from(shapes.matchAll(/<Row T="LineTo"[^>]*>(.*?)<\/Row>/g), (m) => read(m[1]))
    const pageX = (x: number) => shape.PinX + x - shape.LocPinX
    assert.ok(Math.abs(pageX(rows[0].X) - (kind === 'elbow' ? -0.19 : -0.25)) < 1e-8)
    assert.equal(pageX(rows[rows.length - 1].X), 0.75)
    assert.equal(connects.match(/<Connect /g)?.length, 2)
  }
})
