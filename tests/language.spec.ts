import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { readFile } from 'node:fs/promises'
import { withoutPickers } from './legacyBrowser'

const app = pathToFileURL('dist/index.html').href
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const language = (page: Page) => page.locator('.language-switch')

async function checkEnglish(page: Page) {
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  const text = await page.evaluate(() => {
    const attributes = [...document.querySelectorAll('[aria-label],[placeholder],[title]')]
      .filter((el) => !el.classList.contains('language-switch'))
      .map((el) =>
        [el.getAttribute('aria-label'), el.getAttribute('placeholder'), el.getAttribute('title')].join(' '),
      )
    return [
      (document.getElementById('root')?.textContent ?? '').replaceAll('简体中文', ''),
      ...attributes,
    ].join('\n')
  })
  expect(text).not.toMatch(/\p{Script=Han}/u)
}

test('中文界面可切换为英文并保留偏好，图形库同时接受中英文', async ({ page }) => {
  await page.goto(app)
  await expect(button(page, '打开文件')).toBeVisible()
  await button(page, 'English').click()
  await expect(page).toHaveTitle('Home · Figloom')
  await checkEnglish(page)
  await page.reload()
  await button(page, 'New blank canvas').click()
  await expect(page.locator('.title')).toHaveText('Untitled diagram')
  await expect(page.locator('.tiles button')).toHaveCount(52)
  const search = page.getByPlaceholder('Search shapes')
  for (const q of ['矩形', 'rectangle']) {
    await search.fill(q)
    await expect(button(page, 'Rectangle')).toBeVisible()
  }
  await search.fill('curved arrow')
  await expect(button(page, 'Curved right arrow')).toBeVisible()
  await button(page, '简体中文').click()
  await expect(button(page, '向右弯曲箭头')).toBeVisible()
  await page.reload()
  await expect(button(page, '继续上次编辑')).toBeVisible()
})

test.describe('English editor', () => {
  test.use({ locale: 'en-US', offline: true })
  test('切换不改变工程名、画布文字、撤销历史或磁盘内容', async ({ page }) => {
    await withoutPickers(page)
    await page.goto(app)
    await button(page, 'New blank canvas').click()
    await button(page, 'Rectangle').click()
    await page.locator('g[data-item]').first().dblclick()
    const label = '保存工程 {0} · Text'
    await page.getByLabel('Text content').fill(label)
    await button(page, 'Apply').click()
    await language(page).click()
    await expect(page.locator('.title')).toHaveText('Untitled diagram')
    await expect(page.locator('g[data-item]')).toHaveText(label)
    await page.keyboard.press('Control+z')
    await expect(page.locator('g[data-item]')).not.toHaveText(label)
    await page.keyboard.press('Control+y')
    await language(page).click()
    await expect(page.locator('g[data-item]')).toHaveText(label)
    const next = page.waitForEvent('download')
    await page.keyboard.press('Control+s')
    const download = await next
    expect(download.suggestedFilename()).toBe('Untitled diagram.figloom')
    const doc = JSON.parse(await readFile(await download.path(), 'utf8'))
    expect(doc.nodes[0].text).toBe(label)
    expect(doc).not.toHaveProperty('language')
    await page.reload()
    await button(page, 'Continue editing').click()
    await expect(page.locator('g[data-item]')).toHaveText(label)
  })
  test('菜单、属性、颜色、快捷键、导出和读取错误为英文', async ({ page }) => {
    await page.goto(app)
    await checkEnglish(page)
    await button(page, 'Multimodal Framework').click()
    for (const tab of ['Insert', 'Arrange', 'Home', 'File', 'Edit', 'View']) {
      await button(page, tab).click()
      await checkEnglish(page)
    }
    await page.keyboard.press('Escape')
    await page.locator('[data-item="photo-title"]').click()
    await checkEnglish(page)
    await page.getByRole('toolbar').getByRole('button', { name: 'Text color', exact: true }).click()
    await expect(page.getByText('Theme colors')).toBeVisible()
    await checkEnglish(page)
    await page.keyboard.press('Escape')
    await button(page, 'Keyboard shortcuts').click()
    await checkEnglish(page)
    await page.keyboard.press('Escape')
    await button(page, 'Export').click()
    for (const format of ['PDF', 'SVG', 'PNG', 'JPG', 'VSDX']) {
      await button(page, format).click()
      await checkEnglish(page)
    }
    await page.keyboard.press('Escape')
    await page
      .locator('input[accept*=".vsdx"]')
      .setInputFiles({ name: 'bad.figloom', mimeType: 'application/json', buffer: Buffer.from('broken') })
    await expect(page.getByRole('status')).toContainText('Check the JSON format')
    await expect(page.locator('.title')).toHaveText('Multimodal Framework')
  })
})

test.describe('其他语言环境', () => {
  test.use({ locale: 'fr-FR', viewport: { width: 360, height: 740 } })
  test('默认显示英文，窄窗口仍能保存、导出和切换语言', async ({ page }) => {
    await page.goto(app)
    await button(page, 'New blank canvas').click()
    for (const selector of ['header', 'footer']) {
      expect(await page.locator(selector).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    }
    await expect(button(page, 'Export')).toBeInViewport()
    await expect(button(page, 'Save project')).toBeInViewport()
    await expect(language(page)).toBeInViewport()
  })
})
