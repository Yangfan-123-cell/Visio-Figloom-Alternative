import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'

const app = pathToFileURL('dist/index.html').href
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

// 合成两页 PDF，第一页是红色，第二页含文字和蓝色方块。无外部测试文件。
function samplePdf() {
  const stream = (body: string) => `<< /Length ${body.length} >>\nstream\n${body}\nendstream`
  const page = (contents: number) =>
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 144 96] /Contents ${contents} 0 R /Resources << /Font << /F1 7 0 R /F2 8 0 R /F3 9 0 R >> >> >>`
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    page(5),
    page(6),
    stream('1 0 0 rg 0 0 144 96 re f'),
    stream(
      'BT /F1 14 Tf 13 65 Td (Vision) Tj /F2 14 Tf (ABC) Tj /F3 14 Tf 85 0 Td <D6D0CEC4> Tj ET 0 0 1 rg 72 0 72 48 re f',
    ),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Symbol >>',
    '<< /Type /Font /Subtype /Type0 /BaseFont /STSong-Light /Encoding /GB-EUC-H /DescendantFonts [10 0 R] >>',
    '<< /Type /Font /Subtype /CIDFontType0 /BaseFont /STSong-Light /CIDSystemInfo << /Registry (Adobe) /Ordering (GB1) /Supplement 4 >> >>',
  ]
  let data = '%PDF-1.4\n'
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (const [i, object] of objects.entries()) {
    xref += `${String(data.length).padStart(10, '0')} 00000 n \n`
    data += `${i + 1} 0 obj\n${object}\nendobj\n`
  }
  return Buffer.from(
    `${data}${xref}trailer\n<< /Root 1 0 R /Size ${objects.length + 1} >>\nstartxref\n${data.length}\n%%EOF\n`,
  )
}

async function drag(page: Page, x: number, y: number, u: number, v: number) {
  const box = await page.locator('.clip-image canvas').boundingBox()
  if (!box) throw new Error('Missing clip canvas')
  await page.mouse.move(box.x + x * box.width, box.y + y * box.height)
  await page.mouse.down()
  await page.mouse.move(box.x + u * box.width, box.y + v * box.height, { steps: 4 })
  await page.mouse.up()
}

test.use({ offline: true })
test('本地 PDF 切页、反向裁剪、连续收藏和插入，保留实际像素及页码', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url())
  })
  await page.goto(app)
  await button(page, '新建空白画布').click()
  await button(page, '素材').click()
  await button(page, '提取素材').click()
  await page.locator('.paper-clip input[type=file]').setInputFiles({
    name: 'paper.pdf',
    mimeType: 'application/pdf',
    buffer: samplePdf(),
  })
  const canvas = page.locator('.clip-image canvas')
  await expect(canvas).toBeVisible()
  await expect(canvas).toHaveAttribute('width', '600')
  await button(page, '下一页').click()
  await expect(page.getByLabel('页码', { exact: true })).toHaveValue('2')
  await expect(canvas).toBeVisible()
  const ink = await canvas.evaluate((el: HTMLCanvasElement) => {
    const ctx = el.getContext('2d')
    return [60, 235, 410].map((x) =>
      ctx?.getImageData(x, 0, 100, 190).data.some((v, i) => i % 4 === 0 && v < 50),
    )
  })
  expect(ink).toEqual([true, true, true])
  await drag(page, 0.9, 0.9, 0.6, 0.6)
  await page.getByRole('dialog').getByRole('button', { name: '放大', exact: true }).click()
  await expect(page.locator('.clip-bounds')).toBeInViewport()
  await page.getByLabel('素材名', { exact: true }).fill('蓝块')
  await button(page, '保存到素材库').click()
  await expect(page.getByText('已保存 1 项，可继续框选。')).toBeVisible()
  await button(page, '适应窗口').click()
  await drag(page, 0.05, 0.08, 0.85, 0.43)
  await page.getByLabel('素材名', { exact: true }).fill('标题')
  await button(page, '保存到素材库').click()
  await expect(page.getByText('已保存 2 项，可继续框选。')).toBeVisible()
  await button(page, '完成').click()
  await page.reload()
  await button(page, '新建空白画布').click()
  await button(page, '素材').click()
  await expect(page.getByText('paper.pdf · 第 2 页', { exact: true })).toHaveCount(2)
  await expect(button(page, '标题')).toBeVisible()
  await button(page, '蓝块').click()
  const clip = await page.locator('[data-item] image').evaluate(async (el) => {
    const img = new Image()
    img.src = el.getAttribute('href') || ''
    await img.decode()
    const ctx = document.createElement('canvas').getContext('2d')
    if (!ctx) throw new Error('No canvas')
    ctx.drawImage(img, 0, 0)
    return { w: img.width, h: img.height, pixel: [...ctx.getImageData(1, 1, 1, 1).data] }
  })
  expect(Math.abs(clip.w - 180)).toBeLessThanOrEqual(2)
  expect(Math.abs(clip.h - 120)).toBeLessThanOrEqual(2)
  expect(clip.pixel).toEqual([0, 0, 255, 255])
  expect(errors).toEqual([])
})

test.describe('English paper clips', () => {
  test.use({ locale: 'en-US' })
  test('损坏文件后可粘贴截图，去白底不改变其余像素', async ({ page }) => {
    await page.goto(app)
    await button(page, 'New blank canvas').click()
    await button(page, 'Assets').click()
    await button(page, 'Clip from paper').click()
    await page.locator('.paper-clip input[type=file]').setInputFiles({
      name: 'broken.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4\ntruncated'),
    })
    await expect(page.getByRole('alert')).toContainText('Could not read the file')
    await page.evaluate(async () => {
      const el = document.createElement('canvas')
      el.width = 100
      el.height = 50
      const ctx = el.getContext('2d')
      if (!ctx) throw new Error('No canvas')
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, 100, 50)
      ctx.fillStyle = '#ff8000'
      ctx.fillRect(50, 0, 50, 50)
      const png = await (await fetch(el.toDataURL())).blob()
      const transfer = new DataTransfer()
      transfer.items.add(new File([png], 'shot.png', { type: 'image/png' }))
      window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer }))
    })
    await page.getByRole('dialog').getByRole('button', { name: 'Select all' }).click()
    await page.getByLabel('Make white transparent').check()
    await page.setViewportSize({ width: 360, height: 760 })
    await expect(page.locator('.clip-bounds')).toBeVisible()
    await page.getByLabel('Asset name', { exact: true }).fill('Transparent clip')
    await button(page, 'Save to assets').click()
    await expect(page.getByText('Saved 1.', { exact: false })).toBeVisible()
    await button(page, 'Done').click()
    await button(page, 'Transparent clip').click()
    const pixels = await page.locator('[data-item] image').evaluate(async (el) => {
      const img = new Image()
      img.src = el.getAttribute('href') || ''
      await img.decode()
      const ctx = document.createElement('canvas').getContext('2d')
      if (!ctx) throw new Error('No canvas')
      ctx.drawImage(img, 0, 0)
      return [ctx.getImageData(2, 2, 1, 1).data[3], ...ctx.getImageData(70, 2, 1, 1).data]
    })
    expect(pixels).toEqual([0, 255, 128, 0, 255])
  })
})
