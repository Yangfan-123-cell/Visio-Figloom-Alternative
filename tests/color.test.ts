import assert from 'node:assert/strict'
import test from 'node:test'
import { parseHex, toHex, toHSV, toRGB, type RGB } from '../src/color.ts'

test('HEX 输入接受带或不带 # 的六位色值，保留前导零', () => {
  assert.deepEqual(parseHex(' #008879 '), [0, 136, 121])
  assert.deepEqual(parseHex('ae00CA'), [174, 0, 202])
  assert.equal(toHex([5, 0, 255]), '#0500ff')
  for (const invalid of ['', 'fff', 'ffxx00', '#abc1234', '##FFFFFF']) {
    assert.equal(parseHex(invalid), undefined)
  }
})

test('色相环两端均为红色，灰色允许保留自选色相', () => {
  for (const h of [0, 360]) assert.deepEqual(toRGB({ h, s: 1, v: 1 }), [255, 0, 0])
  assert.deepEqual(toRGB({ h: 120, s: 1, v: 1 }), [0, 255, 0])
  assert.deepEqual(toRGB({ h: 240, s: 1, v: 1 }), [0, 0, 255])
  assert.deepEqual(toHSV([0, 0, 0], 181), { h: 181, s: 0, v: 0 })
  assert.deepEqual(toHSV([255, 255, 255], 27), { h: 27, s: 0, v: 1 })
})

test('通道输入经 HSV 往返转换保持原始 8 位颜色', () => {
  for (let r = 0; r <= 255; r += 17)
    for (let g = 0; g <= 255; g += 17)
      for (let b = 0; b <= 255; b += 17) {
        const rgb: RGB = [r, g, b]
        assert.deepEqual(toRGB(toHSV(rgb)), rgb)
      }
})
