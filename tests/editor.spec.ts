import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { readFile } from 'node:fs/promises'
import type { Project } from '../src/model'
import { withoutPickers } from './legacyBrowser'
const app = pathToFileURL('dist/index.html').href
const errors: string[] = []
test.beforeEach(async ({ page }) => {
  errors.length = 0
  page.on('pageerror', (err) => errors.push(err.message))
  await withoutPickers(page)
  await page.goto(app)
  await page.getByRole('button', { name: 'Multimodal Framework' }).click()
  await expect(page.locator('[data-item="photo"]')).toHaveCount(1)
})
test.afterEach(() => expect(errors).toEqual([]))
test('连线中点可双击标注，取消新建文本不会写入占位节点', async ({ page }) => {
  // 水平 SVG 路径的几何包围盒高度为 0，按画布坐标双击其实际描边中点。
  const p = await coordinates(page)
  await page.mouse.dblclick(...p(214, 151))
  await page.getByLabel('文字内容').fill('RGB')
  await button(page, '应用').click()
  await page.keyboard.press('t')
  await page.mouse.click(...p(315, 290))
  await expect(page.getByLabel('文字内容')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const doc = await project(page)
  expect(doc.nodes.length).toBe(30)
  expect(doc.edges.find((e) => e.id === 'link-photo-vision')?.text).toBe('RGB')
})
test('模板组合随拖动整体移动，替换后可恢复前一份草稿', async ({ page }) => {
  const p = await coordinates(page)
  await drag(page, p(310, 160), p(352, 180))
  const first = await project(page)
  const frame = first.nodes.find((n) => n.id === 'vision')
  const maps = first.nodes.find((n) => n.id === 'patches')
  expect(frame?.x).toBeGreaterThan(260)
  expect(Number(maps?.x) - Number(frame?.x)).toBeCloseTo(20)
  await blank(page)
  await expect(page.locator('.actions .save')).toHaveText('草稿已保存')
  await page.reload()
  await page.locator('.recent-open').first().click()
  await button(page, '文件').click()
  await button(page, '恢复上个草稿').click()
  await expect(page.locator('[data-item="photo"]')).toHaveCount(1)
  expect(await project(page)).toEqual(first)
})
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
async function project(page: Page): Promise<Project> {
  const downloaded = page.waitForEvent('download')
  await page.keyboard.press('Control+s')
  return JSON.parse(await readFile(await (await downloaded).path(), 'utf8'))
}
async function blank(page: Page) {
  await button(page, '模板库').click()
  await button(page, '空白画布').click()
  await expect(page.locator('[data-item]')).toHaveCount(0)
}
type XY = [number, number]
async function drag(page: Page, from: XY, to: XY) {
  await page.mouse.move(...from)
  await page.mouse.down()
  await page.mouse.move(...to, { steps: 8 })
  await page.mouse.up()
}
async function coordinates(page: Page) {
  const box = await page.locator('.artboard').boundingBox()
  if (!box) throw Error('找不到画布')
  return (x: number, y: number): XY => [box.x + (box.width * x) / 1120, box.y + (box.height * y) / 600]
}
test('双击标注、改字体和颜色、撤销重做、刷新后恢复并重开 JSON', async ({ page }) => {
  await page.locator('[data-item="photo-title"]').dblclick()
  await page.getByLabel('文字内容').fill('图像编码')
  await button(page, '应用').click()
  await page.getByLabel('字体', { exact: true }).selectOption('Microsoft YaHei')
  const input = page.getByLabel('字色色值')
  await input.fill('884422')
  await input.press('Enter')
  await page.getByTitle('文本居中').click()
  await page.getByTitle('水平居中').click()
  const saved = await project(page)
  const marked = saved.nodes.find((n) => n.id === 'photo-title')
  expect(marked).toMatchObject({
    text: '图像编码',
    font: 'Microsoft YaHei',
    ink: '#884422',
    align: 'center',
    x: 468,
  })
  await page.keyboard.press('Control+z')
  expect((await project(page)).nodes.find((n) => n.id === 'photo-title')?.x).toBe(17)
  await page.keyboard.press('Control+y')
  await expect(page.locator('.actions .save')).toHaveText('草稿已保存')
  await page.reload()
  await page.locator('.recent-open').first().click()
  await expect(page.locator('[data-item="photo-title"]')).toHaveText('图像编码')
  await blank(page)
  await page.locator('input[accept=".json,.figloom,.vsdx"]').setInputFiles({
    name: 'test.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(saved)),
  })
  await expect(page.locator('[data-item="photo-title"]')).toHaveText('图像编码')
  expect(await project(page)).toEqual(saved)
})
test('拖动连接点，移动和缩放后保持附着，改接到第三个节点', async ({ page }) => {
  await blank(page)
  const p = await coordinates(page)
  for (const [key, x, y] of [
    ['r', 100, 100],
    ['o', 600, 100],
    ['r', 600, 400],
  ] as const) {
    await page.keyboard.press(key)
    await drag(page, p(x, y), p(x + 180, y + 80))
  }
  await page.mouse.click(...p(190, 140))
  const handle = await page.locator('[data-port="2"]').boundingBox()
  if (!handle) throw Error('连接点没有出现')
  await drag(page, [handle.x + handle.width / 2, handle.y + handle.height / 2], p(601, 140))
  let doc = await project(page)
  const [a, b, c] = doc.nodes
  const wire = doc.edges[0]
  expect(wire).toMatchObject({ start: { id: a.id, side: 'right' }, end: { id: b.id, side: 'left' } })
  await drag(page, p(190, 140), p(230, 245))
  const resize = await page.locator('[data-handle="se"]').boundingBox()
  if (!resize) throw Error('选中图形后没有缩放手柄')
  await drag(page, [resize.x + 4, resize.y + 4], p(370, 330))
  doc = await project(page)
  expect(doc.nodes[0].x).toBeCloseTo(140, 0)
  expect(doc.nodes[0].w).toBeGreaterThan(220)
  const path = page.locator(`[data-item="${wire.id}"] > path`)
  expect(Number((await path.getAttribute('d'))?.split(' ')[1])).toBeCloseTo(
    doc.nodes[0].x + doc.nodes[0].w,
    5,
  )
  await page.mouse.click(...p(562, 140))
  await expect(page.locator('[data-handle="end"]')).toHaveCount(1)
  await drag(page, p(600, 140), p(600, 440))
  expect((await project(page)).edges[0].end).toEqual({ id: c.id, side: 'left' })
  await page.keyboard.press('Delete')
  expect((await project(page)).edges.length).toBe(0)
})
test('图形库、填充、多选对齐、组合、复制与快捷键', async ({ page }) => {
  await blank(page)
  await page.getByRole('button', { name: '圆角矩形', exact: true }).click()
  const color = page.getByLabel('填充色值')
  await color.fill('FFEEDD')
  await color.press('Enter')
  await page.getByTitle('左对齐', { exact: true }).click()
  await button(page, '五边形').click()
  await page.keyboard.press('Control+a')
  await page.getByTitle('顶对齐').click()
  let doc = await project(page)
  expect(doc.nodes[0].fill).toBe('#FFEEDD')
  expect(doc.nodes[0].x).toBe(0)
  expect(doc.nodes[1].y).toBe(doc.nodes[0].y)
  await page.keyboard.press('Control+g')
  await page.keyboard.press('Control+c')
  await page.keyboard.press('Control+v')
  doc = await project(page)
  expect(doc.nodes.length).toBe(4)
  expect(doc.nodes[0].group).toBeTruthy()
  expect(doc.nodes[2].group).toBe(doc.nodes[3].group)
  expect(doc.nodes[0].group).not.toBe(doc.nodes[2].group)
})
test('插入本地图片和公式，拒绝文件头不一致的图片', async ({ page }) => {
  await blank(page)
  const img = page.locator('input[accept^="image/"]')
  const buffer = await page.locator('.artboard').screenshot()
  await img.setInputFiles({ name: 'wrong.jpg', mimeType: 'image/jpeg', buffer })
  await expect(page.getByRole('status')).toContainText('格式不匹配')
  await img.setInputFiles({ name: 'my.png', mimeType: 'image/png', buffer })
  await expect(page.locator('[data-content] image')).toHaveCount(1)
  await page.keyboard.press('f')
  await page.mouse.click(...(await coordinates(page))(300, 100))
  await page.getByLabel('LaTeX 公式', { exact: true }).fill('\\frac{a+b}{2}')
  await button(page, '应用').click()
  await expect(page.locator('[data-content] svg path').first()).toBeVisible()
  await page.reload()
  await page.locator('.recent-open').first().click()
  await expect(page.locator('[data-content] image')).toHaveCount(1)
  await expect(page.locator('[data-content] svg path').first()).toBeVisible()
})
