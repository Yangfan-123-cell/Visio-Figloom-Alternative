import assert from 'node:assert/strict'
import test from 'node:test'
import { expandPaper, paperBounds } from '../src/expand.ts'
import { blank, edge, node, type Project } from '../src/model.ts'
import { templates } from '../src/templates.ts'

const sheet = (): Project => ({ ...blank(), width: 400, height: 300 })
const original = { x: 0, y: 0, w: 400, h: 300 }

test('模板与贴边图形不扩纸，不改变工程引用', () => {
  const doc = sheet()
  doc.nodes.push(node('rect', original))
  for (const source of [doc, ...templates.map((make) => make())]) {
    const rect = paperBounds(source)
    assert.deepEqual(rect, { x: 0, y: 0, w: source.width, h: source.height })
    assert.equal(expandPaper(source, rect), source)
  }
})

test('四边独立扩展，只有越界的方向增加留白并取整到 80 px', () => {
  const doc = sheet()
  doc.nodes.push(node('rect', { x: -1, y: -48.1, w: 100, h: 100 }))
  assert.deepEqual(paperBounds(doc), { x: -80, y: -160, w: 480, h: 460 })
  const extra = { x: 350, y: 280, w: 99, h: 68 }
  assert.deepEqual(paperBounds(doc, extra), { x: -80, y: -160, w: 640, h: 540 })
  assert.deepEqual(paperBounds({ ...doc, autoExpand: false }, extra), original)
})

test('只向右下扩展时不复制图层数据，最大尺寸保留已有纸面', () => {
  const doc = sheet()
  const size = paperBounds(doc, { x: 90000, y: 90000, w: 20000, h: 20000 })
  assert.deepEqual(size, { x: 0, y: 0, w: 100000, h: 100000 })
  const next = expandPaper(doc, size)
  assert.equal(next.nodes, doc.nodes)
  assert.equal(next.edges, doc.edges)
  const nearMax = { ...doc, width: 99960 }
  assert.deepEqual(paperBounds(nearMax, { x: -20, y: 0, w: 100000, h: 10 }), {
    x: -20,
    y: 0,
    w: 100000,
    h: 300,
  })
})

test('左上角扩纸平移锁定图形、自由端和折点，保留绑定端及组关系', () => {
  const doc = sheet()
  doc.nodes.push(node('rect', { id: 'n', group: 'pair', x: 20, y: 60, locked: true }))
  const attached = { id: 'n', side: 'left' } as const
  doc.edges.push(edge(attached, { x: -30, y: 100 }, { via: [{ x: 0, y: -80 }] }))
  const rect = paperBounds(doc)
  assert.deepEqual(rect, { x: -80, y: -160, w: 480, h: 460 })
  const next = expandPaper(doc, rect)
  assert.deepEqual(next.nodes[0], { ...doc.nodes[0], x: 100, y: 220 })
  assert.equal(next.edges[0].start, attached)
  assert.deepEqual(next.edges[0].end, { x: 50, y: 260 })
  assert.deepEqual(next.edges[0].via, [{ x: 80, y: 80 }])
  assert.deepEqual(doc.edges[0].via, [{ x: 0, y: -80 }])
  assert.equal(expandPaper(next, paperBounds(next)), next)
})

test('自动折线绕行越界也会触发扩纸', () => {
  const doc = sheet()
  doc.nodes.push(node('rect', { id: 'a', x: 5, y: 20 }), node('rect', { id: 'b', x: 5, y: 200 }))
  doc.edges.push(edge({ id: 'a', side: 'left' }, { id: 'b', side: 'left' }))
  assert.deepEqual(paperBounds(doc), { x: -80, y: 0, w: 480, h: 300 })
})

test('曲线按真实极值扩纸，忽略落在纸外的虚拟贝塞尔控制点', () => {
  const doc = sheet()
  const curve = (y: number) => edge({ x: 50, y }, { x: 250, y }, { kind: 'curve' })
  doc.edges = [curve(60)]
  assert.deepEqual(paperBounds(doc), original)
  doc.edges = [curve(25)]
  assert.deepEqual(paperBounds(doc), { x: 0, y: -80, w: 400, h: 380 })
  // 两端与中点都在纸内，但 t=0.25 的实际弧线越过了上边缘。
  doc.edges = [edge({ x: 50, y: 10 }, { x: 350, y: 100 }, { kind: 'curve', via: [{ x: 200, y: 10 }] })]
  assert.deepEqual(paperBounds(doc), { x: 0, y: -80, w: 400, h: 380 })
  doc.edges = [
    edge(
      { x: 10, y: 200 },
      { x: 350, y: 200 },
      {
        kind: 'curve',
        via: [
          { x: 110, y: 1 },
          { x: 220, y: 1 },
        ],
      },
    ),
  ]
  assert.deepEqual(paperBounds(doc), { x: 0, y: -80, w: 400, h: 380 })
})
