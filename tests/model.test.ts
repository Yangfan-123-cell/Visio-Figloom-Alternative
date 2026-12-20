import assert from 'node:assert/strict'
import test from 'node:test'
import { fit, rectangle, resized, snapTo, toWorld, zoomAt } from '../src/editor.ts'
import {
  alignNodes,
  blank,
  bounds,
  duplicate,
  edge,
  move,
  node,
  pathOf,
  remove,
  selectedGroup,
} from '../src/model.ts'
import { parseProject } from '../src/parse.ts'
import { templates } from '../src/templates.ts'

function graph() {
  const nodes = [
    node('rect', { id: 'a', x: 10, y: 20, w: 60, h: 40, group: 'g' }),
    node('rect', { id: 'b', x: 200, y: 20, w: 100, h: 40, group: 'g' }),
    node('rect', { id: 'c', x: 410, y: 80, w: 90, h: 40 }),
  ]
  const edges = [
    edge({ id: 'a', side: 'right' }, { id: 'b', side: 'left' }, { id: 'ab', via: [{ x: 128, y: 50 }] }),
    edge({ id: 'b', side: 'right' }, { id: 'c', side: 'left' }, { id: 'bc' }),
    edge({ x: 90, y: 200 }, { x: 140, y: 200 }, { id: 'legend' }),
  ]
  return { ...blank(), nodes, edges }
}

test('复制子图重建组和内部锚点，外部连线仅在显式选中时复制', () => {
  const source = graph()
  const ids = selectedGroup(source, source.nodes[0])
  assert.deepEqual(ids, ['a', 'b'])
  const { doc, ids: copies } = duplicate(blank(), source, ids, 10)
  const [a, b] = doc.nodes
  assert.deepEqual(copies, [a.id, b.id])
  assert.notEqual(a.group, 'g')
  assert.ok(a.group && a.group === b.group)
  assert.equal(doc.edges.length, 1)
  assert.deepEqual(doc.edges[0].start, { id: a.id, side: 'right' })
  assert.deepEqual(doc.edges[0].end, { id: b.id, side: 'left' })
  assert.deepEqual(doc.edges[0].via, [{ x: 138, y: 60 }])
  const partial = duplicate(blank(), source, ['b', 'bc'], 12).doc
  assert.deepEqual(partial.edges[0].start, { id: partial.nodes[0].id, side: 'right' })
  assert.deepEqual(partial.edges[0].end, { x: 422, y: 112 })
})

test('移动单端只更新锚点，双端移动带动折点，自由边独立平移', () => {
  const source = graph()
  const moved = move(source, ['a', 'legend'], 11, -5)
  const nodes = new Map(moved.nodes.map((n) => [n.id, n]))
  const path = pathOf(nodes, moved.edges[0])
  assert.deepEqual(path.start, { x: 81, y: 35 })
  assert.deepEqual(path.end, { x: 200, y: 40 })
  assert.deepEqual(moved.edges[0].via, [{ x: 128, y: 50 }])
  assert.deepEqual(moved.edges[2].start, { x: 101, y: 195 })
  assert.deepEqual(moved.edges[2].end, { x: 151, y: 195 })
  assert.deepEqual(move(source, ['a', 'b'], 11, -5).edges[0].via, [{ x: 139, y: 45 }])
  assert.deepEqual(source, graph())
})

test('删除节点清理双向关联，删除连线保留两端节点', () => {
  const doc = graph()
  const next = remove(doc, ['b'])
  assert.deepEqual(
    next.edges.map((e) => e.id),
    ['legend'],
  )
  assert.deepEqual(
    next.nodes.map((n) => n.id),
    ['a', 'c'],
  )
  assert.deepEqual(remove(doc, ['bc']).nodes, doc.nodes)
})

test('分组整体对齐画布，锁定图形保持原位，等距分布考虑不同宽度', () => {
  const doc = graph()
  doc.nodes[2].locked = true
  const ids = doc.nodes.map((n) => n.id)
  const centered = alignNodes(doc, ids, 'cx')
  const area = bounds(centered.nodes.slice(0, 2))
  assert.equal(area.x + area.w / 2, doc.width / 2)
  assert.equal(area.w, 290)
  assert.deepEqual(centered.nodes[2], doc.nodes[2])
  const blocks = doc.nodes.map((n) => ({ ...n, group: undefined, locked: false }))
  const [a, b, c] = alignNodes({ ...doc, nodes: blocks }, ids, 'spaceX').nodes
  assert.deepEqual([a.x, b.x, c.x], [10, 190, 410])
})

test('缩放后指针下的画布坐标保持不变，包括缩放上限', () => {
  const stage = { w: 1300, h: 800 }
  const doc = blank()
  const pointer = { x: 790, y: 500 }
  const before = { ...fit, x: 30, y: -20 }
  const world = toWorld(pointer, before, doc, stage)
  for (const [requested, expected] of [
    [2, 2],
    [50, 12],
    [0, 0.18],
  ]) {
    const after = zoomAt(before, requested, { x: pointer.x - stage.w / 2, y: pointer.y - stage.h / 2 })
    const current = toWorld(pointer, after, doc, stage)
    assert.equal(after.zoom, expected)
    assert.ok(Math.hypot(world.x - current.x, world.y - current.y) < 1e-6)
  }
})

test('按轴吸附邻接边，未命中的方向独立吸附网格', () => {
  const doc = graph()
  const delta = { x: 128, y: 8 }
  const moving = [doc.nodes[0]]
  assert.deepEqual(snapTo(doc, moving, delta, 5, true), { guides: { x: 200 }, shift: { x: 130, y: 10 } })
  assert.deepEqual(snapTo(doc, moving, delta, 1, false), { guides: {}, shift: delta })
})

test('反向框选与左上角等比缩放保留右下角，越界拖动约束最短边', () => {
  const box = rectangle({ x: 100, y: 50 }, { x: 20, y: 10 })
  assert.deepEqual(box, { x: 20, y: 10, w: 80, h: 40 })
  assert.deepEqual(resized(box, 'nw', { x: -40, y: -10 }, true), { x: -20, y: -10, w: 120, h: 60 })
  assert.deepEqual(resized(box, 'w', { x: 120, y: 90 }, false), { x: 92, y: 10, w: 8, h: 40 })
})

test('整图复制后保存再打开，每条边都可重新计算', () => {
  for (const make of templates) {
    const source = make()
    const ids = [...source.nodes, ...source.edges].map((item) => item.id)
    const { doc } = duplicate(source, source, ids)
    const saved = parseProject(JSON.stringify(doc))
    const nodes = new Map(saved.nodes.map((n) => [n.id, n]))
    assert.equal(nodes.size, source.nodes.length * 2)
    assert.equal(saved.edges.length, source.edges.length * 2)
    for (const e of saved.edges) assert.doesNotMatch(pathOf(nodes, e).d, /NaN|Infinity/)
  }
})
