import { copyFile, readFile, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { expect, test, type TestInfo } from '@playwright/test'

async function desktopFixture(info: TestInfo, body: string) {
  const id = 'a123456789abcdef0123456789abcdef'
  const index = info.outputPath('index.html')
  await copyFile('dist/index.html', index)
  const source = await readFile('desktop/OpenProject.ps1', 'utf8')
  const markup = source.match(/\$html = @"\r?\n([\s\S]+?)\r?\n"@/)?.[1]
  if (!markup) throw Error('缺少桌面文件传递模板')
  const html = markup
    .replace('$name', Buffer.from('中文 # 论文 & 结果.figloom').toString('base64'))
    .replace('$modified', '1784000000000')
    .replace('$data', Buffer.from(body).toString('base64'))
  await writeFile(info.outputPath(`open-${id}.html`), html)
  return `${pathToFileURL(index).href}#open=${id}`
}

test('双击后直接进入画布，保存预填磁盘文件名，刷新不会重复导入', async ({ page }, info) => {
  const doc = JSON.parse(await readFile('examples/encoder.figloom.json', 'utf8'))
  doc.name = '来自磁盘'
  const url = await desktopFixture(info, JSON.stringify(doc))
  await page.addInitScript(() => {
    Object.assign(window, {
      showSaveFilePicker: async ({ suggestedName }: { suggestedName: string }) => {
        sessionStorage.setItem('filename', suggestedName)
        throw new DOMException('取消', 'AbortError')
      },
    })
  })
  await page.goto(url)
  await expect(page.locator('.title')).toHaveText(doc.name)
  await expect(page.locator('.save')).toHaveText('草稿已保存')
  await expect(page.locator('iframe')).toHaveCount(0)
  expect(page.url()).toBe(url.split('#')[0])
  await page.keyboard.press('Control+s')
  expect(await page.evaluate(() => sessionStorage.getItem('filename'))).toBe('中文 # 论文 & 结果.figloom')
  await page.reload()
  await expect(page.locator('.recent-open')).toHaveCount(1)
  await expect(page.locator('.recent-open')).toContainText('中文 # 论文 & 结果.figloom')
  await page.getByRole('button', { name: '继续上次编辑' }).click()
  await expect(page.locator('.title')).toHaveText(doc.name)
})

test('桌面工程损坏时显示错误，不创建空白副本', async ({ page }, info) => {
  const url = await desktopFixture(info, '损坏的工程')
  await page.goto(url)
  await expect(page.getByRole('status')).toContainText('JSON')
  await expect(page.locator('.no-recent')).toContainText('还没有')
  await expect(page.locator('iframe')).toHaveCount(0)
})
