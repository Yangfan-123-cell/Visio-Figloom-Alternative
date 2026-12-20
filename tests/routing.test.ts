import assert from 'node:assert/strict'
import test from 'node:test'
import { nearestSide, port, route, type Point, type Rect, type Side } from '../src/routing'

const a = { x: 0, y: 0, w: 100, h: 60 }
const b = { ...a, x: 200, y: 100 }
const sides: Side[] = ['left', 'right', 'top', 'bottom']

test('四个锚点在边界中点，拖拽选择最近的连接点', () => {
  assert.deepEqual(
    sides.map((s) => port(a, s)),
    [
      { x: 0, y: 30 },
      { x: 100, y: 30 },
      { x: 50, y: 0 },
      { x: 50, y: 60 },
    ],
  )
  for (const s of sides) assert.equal(nearestSide(a, port(a, s)), s)
  assert.equal(nearestSide(a, { x: 101, y: 40 }), 'right')
})

test('非矩形锚点命中轮廓，坐标随平移和尺寸变化', () => {
  const cases: [string, Side, number, number][] = [
    ['triangle', 'left', 25, 50],
    ['triangle', 'right', 75, 50],
    ['parallel', 'left', 18, 50],
    ['parallel', 'right', 82, 50],
    ['arrow', 'top', 50, 25],
    ['double', 'bottom', 50, 75],
    ['star', 'left', 13.44, 50],
    ['star', 'right', 86.56, 50],
    ['star', 'bottom', 50, 78],
    ['paper', 'bottom', 50, 88],
    ['bracket', 'right', 50, 32],
    ['cloud', 'top', 50, 0.15048],
    ['cloud', 'right', 93.64447, 50],
  ]
  for (const [kind, side, x, y] of cases) {
    const box = { x: 10, y: 20, w: 100, h: 100, kind }
    const p = port(box, side)
    assert.ok(Math.hypot(p.x - 10 - x, p.y - 20 - y) < 1e-4, kind)
    assert.equal(nearestSide(box, p), side)
  }
  const wide = { x: 10, y: 20, w: 300, h: 100 }
  assert.deepEqual(port({ ...wide, kind: 'note' }, 'right'), { x: 305, y: 70 })
  const tall = { x: 0, y: 0, w: 50, h: 200, kind: 'parallel' }
  assert.deepEqual(port(tall, 'left'), { x: 11, y: 100 })
})

test('绘制和重新连接使用同一组多边形锚点', () => {
  const source = { ...a, kind: 'triangle' }
  const target = { ...b, kind: 'double' }
  for (const kind of ['straight', 'elbow', 'curve'] as const) {
    const path = route(source, target, 'right', 'top', kind)
    checkPath(path.d, { x: 75, y: 30 }, { x: 250, y: 115 }, [])
  }
  assert.equal(nearestSide(source, { x: 70, y: 12 }), 'right')
})

test('直线和对齐的折线没有多余的转折', () => {
  assert.deepEqual(route(a, b, 'right', 'left', 'straight'), {
    d: 'M 100 30 L 200 130',
    label: { x: 150, y: 80 },
  })
  assert.equal(route(a, { ...b, y: 0 }, 'right', 'left', 'elbow').d, 'M 100 30 L 200 30')
})

test('相对的端口在间隙正中转弯，曲线平滑连接', () => {
  const elbow = route(a, b, 'right', 'left', 'elbow')
  assert.match(elbow.d, /Q 150 30/)
  assert.match(elbow.d, /Q 150 130/)
  assert.deepEqual(elbow.label, { x: 150, y: 80 })
  const curve = route(a, b, 'right', 'left', 'curve')
  assert.equal(curve.d, 'M 100 30 C 150 30 150 130 200 130')
  assert.deepEqual(curve.label, { x: 150, y: 80 })
})

test('水平和垂直对齐的端口默认生成有弧度的连线', () => {
  const horizontal = route(a, { ...b, y: 0 }, 'right', 'left', 'curve')
  assert.match(horizontal.d, /^M 100 30 Q /)
  assert.equal(horizontal.label.x, 150)
  assert.ok(horizontal.label.y < 30)
  const vertical = route(a, { ...b, x: 0 }, 'bottom', 'top', 'curve')
  assert.match(vertical.d, /^M 50 60 Q /)
  assert.equal(vertical.label.y, 80)
  assert.ok(vertical.label.x > 50)
  const skip = route(a, { ...b, y: 0 }, 'top', 'top', 'curve')
  assert.match(skip.d, /^M 50 0 Q /)
  assert.ok(skip.label.y < 0)
})

test('自由端曲线有可拖动的中点，手柄、标签和曲线 t=0.5 位置一致', () => {
  const start = { x: 10, y: 20, w: 0, h: 0 }
  const end = { x: 210, y: 180, w: 0, h: 0 }
  const initial = route(start, end, 'right', 'left', 'curve')
  assert.notDeepEqual(initial.label, { x: 110, y: 100 })
  assert.deepEqual(route(start, end, 'right', 'left', 'curve', [initial.label]), initial)
  const handle = { x: 86, y: 160 }
  const bent = route(start, end, 'right', 'left', 'curve', [handle])
  assert.equal(bent.d, 'M 10 20 Q 62 220 210 180')
  assert.deepEqual(bent.label, handle)
  assert.deepEqual(route(start, end, 'right', 'left', 'curve', []), initial)
  assert.deepEqual(route(a, b, 'right', 'left', 'curve', [handle]).label, handle)
})

test('旧文件的多个途经点仍在平滑曲线上', () => {
  const via = [
    { x: 140, y: 80 },
    { x: 160, y: 110 },
  ]
  const path = route(a, b, 'right', 'left', 'curve', via)
  assert.match(path.d, /^M 100 30 C .+ 140 80 C .+ 160 110 C .+ 200 130$/)
  assert.doesNotMatch(path.d, / L |NaN|Infinity/)
})

test('手动路径按输入顺序经过控制点，标签按总长度居中', () => {
  const via = [
    { x: 190, y: 30 },
    { x: 190, y: 130 },
  ]
  assert.deepEqual(route(a, b, 'left', 'left', 'straight', via), {
    d: 'M 0 30 L 190 30 L 190 130 L 200 130',
    label: { x: 150, y: 30 },
  })
  assert.match(route(a, b, 'left', 'left', 'elbow', via).d, /Q 190 30/)
})

// 对 SVG 路径采样以验证渲染后的圆角和线段，不依赖路由器内部实现。
function checkPath(d: string, source: Point, target: Point, boxes: Rect[]) {
  const parts = d.split(' ')
  const read = () => ({ x: Number(parts.shift()), y: Number(parts.shift()) })
  assert.equal(parts.shift(), 'M')
  let start = read()
  assert.deepEqual(start, source)
  while (parts.length) {
    const command = parts.shift()
    const controls = command === 'C' ? [read(), read()] : command === 'Q' ? [read()] : []
    const end = read()
    for (let i = 0; i <= 40; i++) {
      const t = i / 40
      let points = [start, ...controls, end]
      while (points.length > 1)
        points = points.slice(1).map((p, j) => ({
          x: (1 - t) * points[j].x + t * p.x,
          y: (1 - t) * points[j].y + t * p.y,
        }))
      const { x, y } = points[0]
      for (const box of boxes) {
        const e = 1e-6
        assert.ok(x <= box.x + e || y <= box.y + e || x >= box.x + box.w - e || y >= box.y + box.h - e, d)
      }
    }
    start = end
  }
  assert.deepEqual(start, target)
}

test('相向、同向和背向的连接都绕开起终点图形，包括间距很小的图形', () => {
  for (const target of [b, { ...b, y: 0 }, { ...b, x: 0 }, { ...b, x: 103.5, y: 12, h: 115 }])
    for (const from of sides)
      for (const to of sides)
        for (const kind of ['curve', 'elbow'] as const) {
          const path = route(a, target, from, to, kind)
          checkPath(path.d, port(a, from), port(target, to), [a, target])
        }
})

test('重叠和零长路径不产生非法坐标', () => {
  for (const kind of ['straight', 'curve', 'elbow'] as const) {
    const path = route(a, a, 'left', 'left', kind)
    assert.doesNotMatch(path.d, /NaN|Infinity/)
    assert.ok(Number.isFinite(path.label.x + path.label.y))
  }
})
