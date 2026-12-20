export type RGB = [number, number, number]
export type HSV = { h: number; s: number; v: number }

export function parseHex(value: string): RGB | undefined {
  const digits = value.trim().replace(/^#/, '')
  if (!/^[0-9a-f]{6}$/i.test(digits)) return
  const n = Number.parseInt(digits, 16)
  return [n >> 16, (n >> 8) & 255, n & 255]
}

export function toHex(rgb: RGB) {
  return `#${rgb.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`
}

// 色相按角度存储，饱和度和明度使用 0–1。灰色保留上一次色相，方便继续拖动。
export function toHSV([r, g, b]: RGB, previousHue = 0): HSV {
  const max = Math.max(r, g, b)
  const delta = max - Math.min(r, g, b)
  if (!delta) return { h: previousHue, s: 0, v: max / 255 }
  const h = max === r ? (g - b) / delta : max === g ? 2 + (b - r) / delta : 4 + (r - g) / delta
  return { h: (h * 60 + 360) % 360, s: delta / max, v: max / 255 }
}

export function toRGB({ h, s, v }: HSV): RGB {
  const channel = (offset: number) => {
    const k = (h / 60 + offset) % 6
    return Math.round(255 * v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1))))
  }
  return [channel(5), channel(3), channel(1)]
}
