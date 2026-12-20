import assert from 'node:assert/strict'
import test from 'node:test'
import { basic, node, type Kind } from '../src/model'
import { shapeGeometry } from '../src/vsdxGeometry'

const unit = 1 / 96
const kinds: Kind[] = [...(Object.keys(basic) as Kind[]), 'plus', 'multiply', 'concat', 'text']

function rows(xml: string) {
  return Array.from(xml.matchAll(/<Row T="(\w+)" IX="(\d+)">(.*?)<\/Row>/g), ([, type, index, body]) => {
    const cells = Array.from(body.matchAll(/<Cell N="(\w+)" V="([^"]+)"/g), ([, , v]) => Number(v))
    return { type, index: Number(index), cells }
  })
}

test('所有通用图形、运算和文本都输出可缩放的 Visio 原生几何节', () => {
  const columns = new Map([
    ['RelMoveTo', 2],
    ['RelLineTo', 2],
    ['RelQuadBezTo', 4],
    ['RelCubBezTo', 6],
    ['RelEllipticalArcTo', 6],
  ])
  for (const kind of kinds) {
    const shape = node(kind, { w: 151, h: 67, text: '<&>' })
    const xml = shapeGeometry(shape, unit)
    assert.equal(shapeGeometry({ ...shape, x: 125, y: -35 }, 1 / 300), xml, kind)
    assert.doesNotMatch(xml, /NaN|Infinity|<Shape|<Text|<ForeignData|<&>/)
    const sections = [...xml.matchAll(/<Section N="Geometry" IX="(\d+)">(.*?)<\/Section>/g)]
    assert.equal(sections.length, kind === 'cylinder' || kind === 'note' ? 2 : 1, kind)
    for (const [i, [, index, geometry]] of sections.entries()) {
      assert.equal(Number(index), i, kind)
      const path = rows(geometry)
      assert.equal(path[0].type, 'RelMoveTo', kind)
      assert.ok(path.length >= 2, kind)
      for (const [j, row] of path.entries()) {
        assert.equal(row.index, j + 1, kind)
        assert.equal(row.cells.length, columns.get(row.type), kind)
        assert.ok(row.cells.every(Number.isFinite), kind)
      }
    }
  }
})

test('局部 Y 轴翻转且二次和三次贝塞尔控制点按 Visio 顺序排列', () => {
  const curve = rows(shapeGeometry(node('curveRight'), unit))
  assert.deepEqual(curve[0].cells, [0, 0])
  assert.deepEqual(curve[2], { type: 'RelCubBezTo', index: 3, cells: [0.62, 0.84, 0, 0.66, 0.26, 0.84] })
  assert.deepEqual(curve.at(-1)?.cells, [0, 0])
  const bracket = rows(shapeGeometry(node('bracketRight', { w: 50, h: 100 }), unit))
  assert.deepEqual(bracket[1], { type: 'RelQuadBezTo', index: 2, cells: [0.5, 0.89, 0.5, 1] })
  for (const [kind, x, y] of [
    ['arrow', 1, 0.5],
    ['leftArrow', 0, 0.5],
    ['upArrow', 0.5, 1],
    ['downArrow', 0.5, 0],
  ] as const) {
    assert.deepEqual(rows(shapeGeometry(node(kind), unit))[3].cells, [x, y])
  }
})

test('圆角与圆环保留椭圆弧、动态轴比和独立内轮廓', () => {
  const round = shapeGeometry(node('round', { w: 200, h: 80, radius: 20 }), unit)
  const arcs = rows(round).filter((row) => row.type === 'RelEllipticalArcTo')
  assert.equal(arcs.length, 4)
  assert.deepEqual(arcs[0].cells.slice(0, 2), [1, 0.75])
  assert.equal(arcs[0].cells[5], 1)
  assert.match(round, /F="Width\/Height\*0.4"/)
  const ring = rows(shapeGeometry(node('ring'), unit))
  assert.equal(ring.filter((row) => row.type === 'RelMoveTo').length, 2)
  assert.deepEqual(ring[4].cells, [0.8, 0.5, 0.5, 0.2, 0, 1])
})

test('文本不绘制几何外框，特殊图元交由独立图片流程', () => {
  const xml = shapeGeometry(node('text'), unit)
  assert.match(xml, /<Cell N="NoFill" V="1"\/><Cell N="NoLine" V="1"\/>/)
  assert.throws(() => shapeGeometry(node('math'), unit), /图片/)
  assert.throws(() => shapeGeometry(node('rect'), 0), /尺寸/)
})
