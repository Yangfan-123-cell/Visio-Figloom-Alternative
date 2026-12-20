import type { basic } from './model'
import type { Point, Side } from './routing'

// 轮廓和锚点共用 100 × 100 坐标。仅用绝对 M/L/Q/C 和 Z，便于逐对缩放坐标且不改变描边宽度。
type Geometry = {
  d: string
  ports?: Partial<Record<Side, [number, number]>>
}

const paths = {
  rightTriangle: {
    d: 'M0 0 L100 100 0 100 Z',
    ports: { top: [25, 25], right: [75, 75] },
  },
  trapezoid: {
    d: 'M20 0 L80 0 100 100 0 100 Z',
    ports: { left: [10, 50], right: [90, 50] },
  },
  cross: { d: 'M34 0 L66 0 66 34 100 34 100 66 66 66 66 100 34 100 34 66 0 66 0 34 34 34 Z' },
  pentagon: {
    d: 'M50 0 L100 38 81 100 19 100 0 38 Z',
    ports: { left: [(19 * 12) / 62, 50], right: [100 - (19 * 12) / 62, 50] },
  },
  heptagon: {
    d: 'M50 0 L90 20 100 64 72 100 28 100 0 64 10 20 Z',
    ports: { left: [(10 * 14) / 44, 50], right: [100 - (10 * 14) / 44, 50] },
  },
  octagon: { d: 'M29 0 L71 0 100 29 100 71 71 100 29 100 0 71 0 29 Z' },
  decagon: { d: 'M35 0 L65 0 90 19 100 50 90 81 65 100 35 100 10 81 0 50 10 19 Z' },
  star4: { d: 'M50 0 L63 37 100 50 63 63 50 100 37 63 0 50 37 37 Z' },
  star8: {
    d: 'M50 0 L62 21 85 15 79 38 100 50 79 62 85 85 62 79 50 100 38 79 15 85 21 62 0 50 21 38 15 15 38 21 Z',
  },
  fourWay: {
    d: 'M50 0 L73 24 60 24 60 40 76 40 76 27 100 50 76 73 76 60 60 60 60 76 73 76 50 100 27 76 40 76 40 60 24 60 24 73 0 50 24 27 24 40 40 40 40 24 27 24 Z',
  },
  chevron: {
    d: 'M0 0 L71 0 100 50 71 100 0 100 29 50 Z',
    ports: { left: [29, 50] },
  },
  bentRight: {
    d: 'M0 0 L24 0 24 54 67 54 67 36 100 68 67 100 67 82 0 82 Z',
    ports: { top: [12, 0], right: [100, 68], bottom: [50, 82] },
  },
  curveRight: {
    d: 'M0 100 L0 72 C0 34 26 16 62 16 L62 0 100 32 62 64 62 46 C31 46 24 58 24 100 Z',
    ports: { left: [0, 72], top: [62, 0], right: [100, 32], bottom: [12, 100] },
  },
  arcRight: {
    d: 'M0 100 C0 34 15 0 43 0 C68 0 82 22 87 52 L100 44 88 100 56 63 69 59 C66 38 58 27 43 27 C24 27 14 59 13 100 Z',
    ports: { left: [0, 100], top: [43, 0], right: [100, 44], bottom: [88, 100] },
  },
  uTurn: {
    d: 'M0 100 L0 42 C0 18 16 0 42 0 C68 0 84 18 84 42 L84 61 100 61 72 100 44 61 60 61 60 42 C60 18 24 18 24 42 L24 100 Z',
    ports: { top: [42, 0], right: [84, 50], bottom: [72, 100] },
  },
  circularArrow: {
    d: 'M100 52 L80 78 60 52 70 52 C70 33 61 22 46 22 C32 22 22 33 22 50 C22 68 32 78 47 78 L55 78 55 100 47 100 C20 100 0 79 0 50 C0 21 20 0 46 0 C74 0 91 22 91 52 Z',
    ports: { top: [46, 0], right: [100, 52] },
  },
  subprocess: { d: 'M0 0 L100 0 100 100 0 100 Z M12 0 L12 100 M88 0 L88 100' },
  manualInput: {
    d: 'M0 25 L100 0 100 100 0 100 Z',
    ports: { top: [50, 12.5] },
  },
  delay: { d: 'M0 0 L58 0 C84 0 100 18 100 50 C100 82 84 100 58 100 L0 100 Z' },
  display: { d: 'M0 50 L21 0 76 0 C92 0 100 20 100 50 C100 80 92 100 76 100 L21 100 Z' },
  offPage: { d: 'M0 0 L100 0 100 72 50 100 0 72 Z' },
  callout: {
    d: 'M0 0 L100 0 100 78 42 78 18 100 23 78 0 78 Z',
    ports: { bottom: [50, 78] },
  },
  ovalCallout: {
    d: 'M50 0 C78 0 100 18 100 40 C100 62 78 80 50 80 L41 79 16 100 23 74 C9 67 0 55 0 40 C0 18 22 0 50 0 Z',
    ports: { left: [0, 40], right: [100, 40], bottom: [50, 80] },
  },
  flag: {
    d: 'M0 0 L100 0 78 50 100 100 0 100 Z',
    ports: { right: [78, 50] },
  },
} satisfies Partial<Record<keyof typeof basic, Geometry>>

const geometry = new Map<string, Geometry>(Object.entries(paths))
const pair = /(\d+(?:\.\d+)?) (\d+(?:\.\d+)?)/g

// 左右镜像时同时交换锚点，保证转弯箭头的尖端仍可连接。
for (const key of ['curve', 'bent', 'arc'] as const) {
  const source = paths[`${key}Right`]
  const ports: Geometry['ports'] = {}
  for (const [side, [x, y]] of Object.entries(source.ports ?? {})) {
    const reflected = side === 'left' ? 'right' : side === 'right' ? 'left' : side
    ports[reflected as Side] = [100 - x, y]
  }
  geometry.set(`${key}Left`, { d: source.d.replace(pair, (_, x, y) => `${100 - Number(x)} ${y}`), ports })
}

export function shapePath(kind: string, w: number, h: number): string | undefined {
  return geometry.get(kind)?.d.replace(pair, (_, x, y) => `${(Number(x) * w) / 100} ${(Number(y) * h) / 100}`)
}

export function shapeAnchor(kind: string, side: Side, w: number, h: number): Point | undefined {
  const point = geometry.get(kind)?.ports?.[side]
  if (point) return { x: (point[0] * w) / 100, y: (point[1] * h) / 100 }
}
