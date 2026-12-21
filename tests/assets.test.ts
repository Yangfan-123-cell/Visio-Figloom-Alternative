import { test } from 'node:test'
import assert from 'node:assert/strict'
import { collectAsset, diagramCenter, exportAssets, insertFragment, readAssets } from '../src/assets'
import { blank, node, edge, move } from '../src/model'
import { exampleDiagram, parseDiagram } from '../src/diagram'
import { parseProject } from '../src/parse'

test('素材保留内部锚点、组合和自由箭头，跨工程多次插入分配独立 ID', () => {
  const a = node('rect', { x: 10, y: 25, group: 'chain', text: 'Image' }),
    b = node('rect', { x: 310, y: 25, group: 'chain' }),
    outside = node('rect', { text: 'private' })
  const e = edge({ id: a.id, side: 'right' }, { id: b.id, side: 'left' }, { via: [{ x: 190, y: 18 }] })
  const free = edge({ id: b.id, side: 'right' }, { x: 520, y: 9 })
  const foreign = edge({ id: a.id, side: 'right' }, { id: outside.id, side: 'left' })
  const asset = collectAsset({ ...blank(), nodes: [a, b, outside], edges: [e, free, foreign] }, [
    a.id,
    b.id,
    free.id,
  ])
  assert.equal(asset.doc.nodes.length, 2)
  assert.equal(asset.doc.edges.length, 2)
  const first = insertFragment(blank(), asset.doc, { x: 430, y: 250 })
  const second = insertFragment(first.doc, asset.doc, { x: 430, y: 450 })
  const copy = parseProject(JSON.stringify(second.doc))
  assert.equal(copy.nodes.length, 4)
  assert.equal(copy.nodes[0].group, copy.nodes[1].group)
  assert.notEqual(copy.nodes[0].group, copy.nodes[2].group)
  assert.deepEqual(copy.edges[2].start, { id: copy.nodes[2].id, side: 'right' })
  const before = copy.edges[3].end
  assert.ok('x' in before)
  const moved = move(copy, second.ids, 30, -8)
  assert.deepEqual(moved.edges[3].end, { x: before.x + 30, y: before.y - 8 })
  assert.deepEqual(moved.edges[0], first.doc.edges[0])
  assert.equal(moved.edges[2].via?.[0].y, Number(copy.edges[2].via?.[0].y) - 8)
})

test('素材包迁移不共享 ID，非法图片与断裂引用整体拒绝', async () => {
  const original = parseDiagram(exampleDiagram)
  const asset = collectAsset(
    original,
    original.nodes.map((n) => n.id),
  )
  const text = await exportAssets([asset]).text()
  const imported = readAssets(text)
  assert.notEqual(imported[0].id, asset.id)
  assert.equal(imported[0].doc.edges.length, 5)
  const invalid = JSON.parse(text)
  invalid.items[0].doc.edges[0].start.id = 'missing'
  assert.throws(() => readAssets(JSON.stringify(invalid)))
  const remote = node('image', { src: 'https://example.org/img.jpg' })
  assert.throws(() =>
    readAssets(
      JSON.stringify({
        format: 'figloom-assets',
        version: 1,
        items: [asset, { ...asset, doc: { ...blank(), nodes: [remote] } }],
      }),
    ),
  )
  assert.throws(() => readAssets('{"format":"figloom-assets","version":1,"items":[]}'))
})

test('固定纸面在原图上方留有空间时使用上方，超大图不插入', () => {
  const doc = { ...blank(), autoExpand: false, nodes: [node('rect', { y: 528, h: 70 })] }
  const part = parseDiagram(exampleDiagram)
  const center = diagramCenter(doc, part)
  assert.ok(center)
  const copy = insertFragment(doc, part, center)
  assert.ok(copy.doc.nodes.slice(1).every((n) => n.y >= 0 && n.y + n.h < 528))
  assert.equal(diagramCenter({ ...doc, width: 100 }, part), undefined)
})
