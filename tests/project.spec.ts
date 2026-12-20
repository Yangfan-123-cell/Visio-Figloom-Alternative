import { test, expect, type Page } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const first = '框架图.figloom'
const second = '论文副本.figloom'
const draft = (page: Page) => expect(page.locator('.save')).toHaveText('草稿已保存')
const saved = (page: Page, name: string) =>
  expect(page.getByText(`已保存工程 · ${name}`, { exact: true })).toBeVisible()
const ready = (page: Page) => expect(button(page, '保存工程')).toBeEnabled()
async function read(page: Page, name: string) {
  return page.evaluate(async (n) => {
    const dir = await navigator.storage.getDirectory()
    return JSON.parse(await (await (await dir.getFileHandle(n)).getFile()).text())
  }, name)
}

test.beforeEach(async ({ page }) => {
  // 只替代选择窗口，实际的可写流、文件句柄和 IndexedDB 均由浏览器提供。
  await page.route('http://localhost/**', (r) =>
    r.fulfill({ path: 'dist/index.html', contentType: 'text/html' }),
  )
  await page.addInitScript(
    ({ first, second }) => {
      Object.assign(window, {
        showSaveFilePicker: async (options: { suggestedName: string }) => {
          const n = Number(sessionStorage.getItem('count'))
          sessionStorage.setItem('count', String(n + 1))
          sessionStorage.setItem('options', JSON.stringify(options))
          const dir = await navigator.storage.getDirectory()
          return dir.getFileHandle(n === 0 ? first : second, { create: true })
        },
        showOpenFilePicker: async () => [await (await navigator.storage.getDirectory()).getFileHandle(first)],
      })
    },
    { first, second },
  )
  await page.goto('http://localhost/')
})

test('文件菜单选目录，更新原文件，另存后写入新文件，重启从草稿恢复', async ({ page }) => {
  await button(page, '新建空白画布').click()
  await page.getByRole('switch', { name: '画布网格' }).click()
  await page.getByTitle('放大', { exact: true }).click()
  await page.mouse.move(710, 460)
  await page.mouse.down({ button: 'middle' })
  await page.mouse.move(761, 507)
  await page.mouse.up({ button: 'middle' })
  await button(page, '矩形').click()
  await button(page, '文件').click()
  await page.locator('.popup').getByText('保存工程').click()
  await saved(page, first)
  const firstDoc = await read(page, first)
  expect(firstDoc).toMatchObject({
    format: 'Figloom',
    version: 1,
    workspace: { view: { zoom: 1.2, x: 51, y: 47 }, settings: { grid: true } },
  })
  expect(firstDoc.nodes).toHaveLength(1)
  expect(firstDoc).not.toHaveProperty('disk')
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('options') || '{}'))).toMatchObject({
    suggestedName: '未命名框架图.figloom',
    types: [{ accept: { 'application/json': ['.figloom'] } }],
  })
  await button(page, '矩形').click()
  await page.keyboard.press('Control+s')
  await ready(page)
  expect((await read(page, first)).nodes).toHaveLength(2)
  await page.keyboard.press('Control+Shift+s')
  await saved(page, second)
  await button(page, '矩形').click()
  await draft(page)
  await page.reload()
  await button(page, '继续上次编辑').click()
  await expect(page.locator('[data-item]')).toHaveCount(3)
  await draft(page)
  expect((await read(page, second)).nodes).toHaveLength(2)
  await page.keyboard.press('Control+s')
  await saved(page, second)
  expect(await page.evaluate(() => sessionStorage.getItem('count'))).toBe('2')
  const last = await read(page, second)
  expect(last.nodes).toHaveLength(3)
  expect(last.workspace).toEqual(firstDoc.workspace)
  expect((await read(page, first)).nodes).toHaveLength(2)
})

test('从磁盘重开工程保留图像、连线和视图，外部修改时拒绝覆盖', async ({ page }) => {
  await button(page, 'Multimodal Framework').click()
  await page.getByTitle('放大', { exact: true }).click()
  await button(page, '保存工程').click()
  await saved(page, first)
  const before = await read(page, first)
  await page.reload()
  await button(page, '打开文件').click()
  await expect(page.locator('[data-item="photo"]')).toHaveCount(1)
  await page.keyboard.press('Control+s')
  await saved(page, first)
  expect(await read(page, first)).toEqual(before)
  await page.evaluate(async (name) => {
    const file = await (await navigator.storage.getDirectory()).getFileHandle(name)
    const w = await file.createWritable()
    await w.write('{"other":1}')
    await w.close()
  }, first)
  await page.keyboard.press('Control+s')
  await expect(page.getByText(/磁盘上的文件已被修改/)).toBeVisible()
  expect(await read(page, first)).toEqual({ other: 1 })
  await button(page, '文件').click()
  await page.locator('.popup').getByText('另存为…').click()
  await saved(page, second)
  expect(await read(page, second)).toEqual(before)
})

test('取消保存仍可继续绘图，不触发下载或虚报写入成功', async ({ page }) => {
  const downloads: string[] = []
  page.on('download', (d) => downloads.push(d.suggestedFilename()))
  await button(page, '新建空白画布').click()
  await page.evaluate(() => {
    Object.assign(window, {
      showSaveFilePicker: async () => {
        throw new DOMException('取消', 'AbortError')
      },
    })
  })
  await button(page, '保存工程').click()
  await ready(page)
  await expect(page.locator('.toast')).toHaveCount(0)
  await button(page, '矩形').click()
  await draft(page)
  await page.reload()
  await button(page, '继续上次编辑').click()
  await expect(page.locator('[data-item]')).toHaveCount(1)
  expect(downloads).toHaveLength(0)
})
