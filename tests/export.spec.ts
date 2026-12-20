import { unzipSync, strFromU8 } from 'fflate'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { expect, test, type Page } from '@playwright/test'

const widthMM = 178
const heightMM = (widthMM * 600) / 1120
const pixels = (mm: number, dpi: number) => Math.round((mm * dpi) / 25.4)

test.beforeEach(async ({ page }) => {
  await page.goto(pathToFileURL('dist/index.html').href)
  await page.getByRole('button', { name: 'Multimodal Framework' }).click()
  // 特意打开网格并选中图形，验证导出不会混入编辑辅助元素。
  await page.getByRole('switch', { name: '画布网格' }).click()
  await page.locator('[data-item="photo"]').click()
  await expect(page.locator('pattern#grid')).toHaveCount(1)
})

async function openExport(page: Page, format: 'SVG' | 'JPG' | 'PNG' | 'PDF' | 'VSDX') {
  await page.getByRole('button', { name: '导出', exact: true }).click()
  const modal = page.getByRole('dialog', { name: '导出图形' })
  await expect(modal.getByRole('button', { name: 'JPG', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(modal.getByLabel('分辨率')).toHaveValue('600')
  await modal.getByRole('button', { name: format, exact: true }).click()
  return modal
}

async function download(page: Page, format: string, file: string) {
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: `导出 ${format}`, exact: true }).click()
  const actual = await pending
  expect(actual.suggestedFilename()).toBe(`Multimodal Framework.${format.toLowerCase()}`)
  await actual.saveAs(file)
  return readFile(file)
}

test('VSDX 导出可编辑文字、连接关系和独立嵌入的图片', async ({ page }, info) => {
  const modal = await openExport(page, 'VSDX')
  await expect(modal.getByLabel('分辨率')).toHaveCount(0)
  const files = unzipSync(await download(page, 'VSDX', info.outputPath('sample.vsdx')))
  const xml = Object.fromEntries(
    Object.entries(files)
      .filter(([path]) => path.endsWith('.xml') || path.endsWith('.rels'))
      .map(([path, data]) => [path, strFromU8(data)]),
  )
  const result = await page.evaluate((parts) => {
    const parse = (path: string) => new DOMParser().parseFromString(parts[path], 'application/xml')
    const sheet = parse('visio/pages/page1.xml')
    const images = parse('visio/pages/_rels/page1.xml.rels')
    const links = [...sheet.querySelectorAll('Connect')]
    return {
      errors: Object.keys(parts).filter((path) => parse(path).querySelector('parsererror')),
      shapes: sheet.querySelectorAll('Shape').length,
      width: Number(parse('visio/pages/pages.xml').querySelector('Cell[N="PageWidth"]')?.getAttribute('V')),
      text: [...sheet.querySelectorAll('Text')].map((t) => t.textContent),
      images: [...images.querySelectorAll('Relationship')].map((r) =>
        r.getAttribute('Target')?.replace('../', 'visio/'),
      ),
      pictures: sheet.querySelectorAll('ForeignData').length,
      links: links.length,
      valid: links.every(
        (l) =>
          sheet.querySelector(
            `Shape[ID="${l.getAttribute('FromSheet')}"] > Cell[N="${l.getAttribute('FromCell')}"][F]`,
          ) && sheet.querySelector(`Shape[ID="${l.getAttribute('ToSheet')}"] > Section[N="Connection"]`),
      ),
    }
  }, xml)
  expect(result.errors).toEqual([])
  expect(result.width * 25.4).toBeCloseTo(widthMM, 5)
  expect(result.text).toContain('Vision Encoder')
  expect(result.shapes).toBeGreaterThan(35)
  expect(result.pictures).toBeGreaterThan(10)
  expect(result.images).toHaveLength(result.pictures)
  expect(result.links).toBe(18)
  expect(result.valid).toBe(true)
  for (const path of result.images)
    expect(files[path ?? ''].slice(0, 4)).toEqual(new Uint8Array([137, 80, 78, 71]))
})

function checkPdf(bytes: Buffer) {
  const pdf = bytes.toString('latin1')
  expect(pdf.startsWith('%PDF-')).toBe(true)
  expect(pdf.trimEnd().endsWith('%%EOF')).toBe(true)
  expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(1)
  const box = /\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/.exec(pdf)
  expect(box).not.toBeNull()
  // 浏览器打印到 PDF 会对纸张尺寸做亚毫米取整。
  expect(Math.abs(Number(box?.[1]) - (widthMM * 72) / 25.4)).toBeLessThan(1.2)
  expect(Math.abs(Number(box?.[2]) - (heightMM * 72) / 25.4)).toBeLessThan(1.2)
  return pdf
}

test('svg 导出独立矢量、公式路径和可编辑文字，不带选框或网格', async ({ page }, info) => {
  await openExport(page, 'SVG')
  const svg = (await download(page, 'SVG', info.outputPath('sample.svg'))).toString()
  expect(svg).not.toMatch(/data-|cursor=|pointer-events|#grid|<pattern|<foreignObject|LaTeX 错误/)
  const result = await page.evaluate((xml) => {
    const doc = new DOMParser().parseFromString(xml, 'image/svg+xml')
    const root = doc.documentElement
    const markers = [...doc.querySelectorAll('[marker-end]')].map((el) =>
      el.getAttribute('marker-end')?.slice(5, -1),
    )
    return {
      parsed: !doc.querySelector('parsererror'),
      width: root.getAttribute('width'),
      height: root.getAttribute('height'),
      box: root.getAttribute('viewBox'),
      text: doc.querySelector('text')?.textContent,
      formulas: doc.querySelectorAll('svg[color] svg path').length,
      arrows: markers.length > 0 && markers.every((id) => id && doc.getElementById(id)),
    }
  }, svg)
  expect(result.parsed).toBe(true)
  expect(result.width).toBe('178mm')
  expect(Number.parseFloat(result.height ?? '')).toBeCloseTo(heightMM, 4)
  expect(result.box).toBe('0 0 1120 600')
  expect(result.text).toBeTruthy()
  expect(result.formulas).toBeGreaterThan(1)
  expect(result.arrows).toBe(true)
})

for (const format of ['JPG', 'PNG'] as const) {
  test(`${format} 导出像素、物理分辨率和背景`, async ({ page }, info) => {
    const modal = await openExport(page, format)
    const png = format === 'PNG'
    if (png) {
      await modal.getByLabel('导出宽度').fill('85')
      await modal.getByLabel('分辨率').selectOption('300')
      await modal.getByRole('switch', { name: '透明背景' }).click()
    }
    const bytes = await download(page, format, info.outputPath(`sample.${format.toLowerCase()}`))
    if (png) {
      const pos = bytes.indexOf('pHYs')
      expect(pos).toBeGreaterThan(0)
      expect(bytes.readUInt32BE(pos + 4)).toBe(Math.round(300 / 0.0254))
      expect(bytes.readUInt32BE(pos + 8)).toBe(Math.round(300 / 0.0254))
      expect(bytes[pos + 12]).toBe(1)
    } else {
      expect(bytes.toString('ascii', 6, 10)).toBe('JFIF')
      expect(bytes[13]).toBe(1)
      expect(bytes.readUInt16BE(14)).toBe(600)
      expect(bytes.readUInt16BE(16)).toBe(600)
    }
    const result = await page.evaluate(
      async (src) => {
        const image = new Image()
        image.src = src
        await image.decode()
        const canvas = document.createElement('canvas')
        canvas.width = 1120
        canvas.height = 600
        const ctx = canvas.getContext('2d')
        if (!ctx) throw new Error('无法校验导出图像')
        ctx.drawImage(image, 0, 0, 1120, 600)
        // 空白处不应出现网格，输入图像中应有实色内容。
        const empty = ctx.getImageData(0, 0, 1120, 20).data
        const photo = ctx.getImageData(100, 150, 1, 1).data
        return {
          width: image.naturalWidth,
          height: image.naturalHeight,
          alpha: empty[3],
          uniform: empty.every((byte, i) => Math.abs(byte - empty[i % 4]) < 5),
          visible: photo[3] === 255 && Math.min(photo[0], photo[1], photo[2]) < 245,
        }
      },
      `data:image/${png ? 'png' : 'jpeg'};base64,${bytes.toString('base64')}`,
    )
    const w = png ? 85 : widthMM
    const dpi = png ? 300 : 600
    expect(result).toEqual({
      width: pixels(w, dpi),
      height: pixels((w * 600) / 1120, dpi),
      alpha: png ? 0 : 255,
      uniform: true,
      visible: true,
    })
  })
}

test('pdf 直接下载为指定栏宽的单页高清位图', async ({ page }, info) => {
  await openExport(page, 'PDF')
  const pdf = checkPdf(await download(page, 'PDF', info.outputPath('sample.pdf')))
  expect(pdf).toContain('/Filter /DCTDecode')
  expect(pdf).toContain(`/Width ${pixels(widthMM, 600)} /Height ${pixels(heightMM, 600)}`)
  const xref = Number(/startxref\s+(\d+)/.exec(pdf)?.[1])
  expect(pdf.slice(xref, xref + 4)).toBe('xref')
})

test('print 发送矢量图和真实纸张尺寸到打印页', async ({ page, context }, info) => {
  // 只拦截测试页新建的打印框，使用相同的页面内容和 @page 规则实际生成 PDF。
  await page.evaluate(() => {
    const observer = new MutationObserver(() => {
      const frame = document.querySelector<HTMLIFrameElement>('iframe[title="打印图形"]')
      if (!frame?.contentWindow) return
      observer.disconnect()
      frame.contentWindow.print = () => {
        frame.dataset.printed = 'true'
      }
    })
    observer.observe(document.body, { childList: true })
  })
  const modal = await openExport(page, 'PDF')
  await modal.getByRole('button', { name: '矢量打印' }).click()
  await modal.getByRole('button', { name: '打开打印窗口' }).click()
  const frame = page.locator('iframe[data-printed]')
  await expect(frame).toHaveCount(1)
  const markup = await frame
    .contentFrame()
    .locator('html')
    .evaluate((el) => el.outerHTML)
  expect(markup).not.toMatch(/data-ui|data-item|<pattern|#grid/)
  const standalone = await context.newPage()
  await standalone.setContent(`<!DOCTYPE html>${markup}`)
  await standalone.evaluate(async () => {
    await document.fonts.ready
  })
  const bytes = await standalone.pdf({
    path: info.outputPath('sample-vector.pdf'),
    preferCSSPageSize: true,
    printBackground: true,
  })
  await standalone.close()
  const pdf = checkPdf(bytes)
  expect(pdf).toMatch(/\/Type\s*\/Font\b/)
  expect(pdf).not.toMatch(/\/Subtype\s*\/Image\b/)
})
