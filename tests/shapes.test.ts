import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Library } from '../src/Library'
import { ShapeArt } from '../src/art'
import { basic, blank, node, sides, type Kind } from '../src/model'
import { parseProject } from '../src/parse'
import { nearestSide, port } from '../src/routing'
import { shapePath } from '../src/shapes'

const shapes = Object.keys(basic) as (keyof typeof basic)[]

test('侧栏只展示通用图形，每个图标都支持拖动和读屏名称', () => {
  const noop = () => {}
  const markup = renderToStaticMarkup(
    createElement(Library, {
      tab: 0,
      setTab: noop,
      assets: null,
      doc: blank(),
      add: noop,
      select: noop,
      lock: noop,
      ids: [],
    }),
  )
  assert.doesNotMatch(markup, /科研图元|运算与标注|神经网络/)
  assert.equal(markup.match(/class="tiles basics"/g)?.length, 5)
  assert.equal(markup.match(/draggable="true"/g)?.length, shapes.length)
  for (const title of Object.values(basic)) {
    assert.ok(markup.includes(`title="${title}" aria-label="${title}"`), title)
  }
})

test('新图形和旧版科研图元可混合保存、恢复并导出独立 SVG', () => {
  const kinds: Kind[] = [...shapes, 'maps', 'network', 'plus', 'concat']
  const doc = { ...blank(), nodes: kinds.map((kind) => node(kind, { fill: '#eeddee', w: 125, h: 93 })) }
  const parsed = parseProject(JSON.stringify(doc))
  assert.deepEqual(parsed.nodes, doc.nodes)
  for (const n of parsed.nodes) {
    const svg = renderToStaticMarkup(createElement('svg', {}, createElement(ShapeArt, { n })))
    assert.doesNotMatch(svg, /NaN|Infinity|undefined|foreignObject/)
    assert.match(svg, /<(path|rect|ellipse|circle) /)
    if (
      n.kind.endsWith('Left') ||
      n.kind.endsWith('Right') ||
      n.kind === 'uTurn' ||
      n.kind === 'circularArrow'
    ) {
      assert.match(svg, /<path /)
    }
  }
})

test('侧栏图形在非等比缩放后仍然有四个独立有效的连接点', () => {
  for (const kind of shapes) {
    for (const [w, h] of [
      [100, 100],
      [160, 70],
      [45, 115],
    ]) {
      const box = node(kind, { x: -21, y: 3, w, h })
      for (const side of sides) {
        const p = port(box, side)
        assert.ok(p.x >= box.x && p.x <= box.x + w && p.y >= box.y && p.y <= box.y + h, kind)
        assert.equal(nearestSide(box, p), side, kind)
      }
    }
  }
})

test('左右弯箭头的锚点随轮廓一起镜像，尖端与转折处保持在路径上', () => {
  const box = { x: 0, y: 0, w: 200, h: 80 }
  for (const key of ['curve', 'bent', 'arc']) {
    const right = { ...box, kind: `${key}Right` }
    const left = { ...box, kind: `${key}Left` }
    const d = shapePath(right.kind, box.w, box.h)
    assert.ok(d)
    if (key !== 'bent') assert.match(d, /C/)
    for (const side of sides) {
      const a = port(right, side)
      const b = port(left, side === 'left' ? 'right' : side === 'right' ? 'left' : side)
      assert.ok(Math.abs(a.x + b.x - box.w) < 1e-6)
      assert.equal(a.y, b.y)
      if (side === 'right') assert.ok(d.includes(`${a.x} ${a.y}`))
    }
  }
  assert.deepEqual(port({ ...box, kind: 'trapezoid' }, 'left'), { x: 20, y: 40 })
  assert.deepEqual(port({ ...box, kind: 'manualInput' }, 'top'), { x: 100, y: 10 })
  assert.deepEqual(port({ ...box, kind: 'uTurn' }, 'bottom'), { x: 144, y: 80 })
  assert.deepEqual(port({ ...box, kind: 'upArrow' }, 'right'), { x: 150, y: 40 })
})
