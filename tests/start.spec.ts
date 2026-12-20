import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { type Page, test, expect } from '@playwright/test'
import { strToU8, zipSync, unzipSync, strFromU8 } from 'fflate'
import type { Project } from '../src/model'
import { withoutPickers } from './legacyBrowser'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const upload = (page: Page) => page.locator('input[accept*=".vsdx"]')
const saved = async (page: Page) => expect(page.locator('.actions .save')).toHaveText('草稿已保存')
async function project(page: Page): Promise<Project> {
  const next = page.waitForEvent('download')
  await page.keyboard.press('Control+s')
  const file = await next
  expect(file.suggestedFilename()).toMatch(/\.figloom$/)
  return JSON.parse(await readFile(await file.path(), 'utf8'))
}
test.beforeEach(async ({ page }) => {
  await withoutPickers(page)
  await page.goto(pathToFileURL('dist/index.html').href)
  await expect(button(page, '新建空白画布')).toBeVisible()
})

test('启动页不擅自新建或加载，最近记录可以搜索、恢复、删除且工程间撤销隔离', async ({ page }) => {
  await expect(page.locator('.artboard')).toHaveCount(0)
  await expect(page.locator('.no-recent')).toContainText('还没有')
  await button(page, '新建空白画布').click()
  await expect(page.locator('[data-item]')).toHaveCount(0)
  await button(page, '矩形').click()
  await saved(page)
  await button(page, '返回首页').click()
  await button(page, 'Agent Memory').click()
  await saved(page)
  await expect(page.getByTitle('撤销  Ctrl Z')).toBeDisabled()
  await page.reload()
  await expect(page.locator('.recent-open')).toHaveCount(2)
  await expect(page.locator('.recent-open').first()).toContainText('Agent Memory')
  await page.getByLabel('搜索最近使用').fill('未命名')
  await expect(page.locator('.recent-open')).toHaveCount(1)
  await page.locator('.recent-open').click()
  await expect(page.locator('[data-item]')).toHaveCount(1)
  await button(page, '文件').click()
  await page.getByText('首页与最近使用', { exact: true }).click()
  await expect(page.locator('.recent-open').first()).toContainText('未命名')
  page.once('dialog', (d) => d.accept())
  await page.getByTitle('删除本机草稿 · Agent Memory').click()
  await expect(page.locator('.recent-open')).toHaveCount(1)
  await button(page, '返回画布').click()
  await expect(page.locator('[data-item]')).toHaveCount(1)
})

test('迁移旧版当前和上一份草稿，重复启动不生成重复项', async ({ page }) => {
  await expect(page.locator('.no-recent')).toContainText('还没有')
  await page.evaluate(async () => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('figloom-local', 1)
      request.onsuccess = () => {
        const tx = request.result.transaction('drafts', 'readwrite'),
          store = tx.objectStore('drafts')
        store.delete(`${location.pathname}#recent`)
        const raw = (name: string) =>
          JSON.stringify({ version: 1, name, width: 600, height: 300, nodes: [], edges: [] })
        store.put(raw('旧草稿'), location.pathname)
        store.put(raw('之前的图'), `${location.pathname}#previous`)
        tx.oncomplete = () => resolve()
        tx.onabort = () => reject(tx.error)
      }
      request.onerror = () => reject(request.error)
    })
  })
  await page.reload()
  await expect(page.locator('.recent-open')).toHaveCount(2)
  await button(page, '打开 旧草稿').click()
  await saved(page)
  await page.reload()
  await expect(page.locator('.recent-open')).toHaveCount(2)
  await button(page, '打开 之前的图').click()
  await expect(page.locator('.title')).toContainText('之前的图')
})

test('打开 VSDX 后可以改字、移动、重新导出，原文件和本地修改分别保留', async ({ page }, info) => {
  const next = page.waitForEvent('filechooser')
  await button(page, '打开文件').click()
  await (await next).setFiles('examples/Encoder.vsdx')
  await saved(page)
  const original = await project(page)
  expect(original.nodes.map((n) => n.kind)).toEqual(['image', 'round', 'image'])
  expect(original.edges).toHaveLength(2)
  expect(original.edges[0].end).toMatchObject({ id: original.nodes[1].id, side: 'left' })
  const label = page.locator('g[data-item="s2"]')
  await label.dblclick()
  await page.getByLabel('文字内容').fill('编码器')
  await button(page, '应用').click()
  const arrow = page.locator('g[data-item="s4"] > path').first()
  const oldPath = await arrow.getAttribute('d')
  await label.click()
  await page.keyboard.press('Shift+ArrowRight')
  await expect(arrow).not.toHaveAttribute('d', oldPath ?? '')
  await saved(page)
  await page.keyboard.press('Control+e')
  await button(page, 'VSDX').click()
  const exported = page.waitForEvent('download')
  await button(page, '导出 VSDX').click()
  const output = info.outputPath('imported.vsdx')
  await (await exported).saveAs(output)
  const xml = strFromU8(unzipSync(await readFile(output))['visio/pages/page1.xml'])
  expect(xml).toContain('编码器')
  expect(xml.match(/<Connect /g)).toHaveLength(4)
  await page.reload()
  await button(page, '打开 Encoder').click()
  await expect(label).toContainText('编码器')
  await upload(page).setInputFiles('examples/Encoder.vsdx')
  await expect(label).toContainText('Encoder')
  await saved(page)
  await button(page, '返回首页').click()
  await expect(page.locator('.recent-open')).toHaveCount(2)
})

test('外部多页 VSDX 按关系选页，合并母版、样式、组合与连接点，保留多边形', async ({ page }) => {
  const doc = (tag: string, inside: string) =>
    strToU8(
      `<${tag} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${inside}</${tag}>`,
    )
  const rel = (type: string, ...targets: string[]) =>
    doc(
      'Relationships',
      targets
        .map(
          (path, i) =>
            `<Relationship Id="r${i}" Type="http://schemas.microsoft.com/visio/2010/relationships/${type}" Target="${path}"/>`,
        )
        .join(''),
    )
  const cells = (items: Record<string, string | number>) =>
    Object.entries(items)
      .map(([k, v]) => `<Cell N="${k}" V="${v}"/>`)
      .join('')
  const box = { PinX: 1, PinY: 1, Width: 1, Height: 1 }
  const drawing = zipSync({
    'visio/document.xml': doc(
      'VisioDocument',
      `<StyleSheets><StyleSheet ID="2">${cells({ FillForegnd: '#112233' })}</StyleSheet></StyleSheets>`,
    ),
    'visio/pages/pages.xml': doc(
      'Pages',
      `<Page Name="首页"><Rel r:id="r0"/></Page><Page Name="编码"><PageSheet>${cells({ PageWidth: 10, PageHeight: 5 })}</PageSheet><Rel r:id="r1"/></Page>`,
    ),
    'visio/pages/_rels/pages.xml.rels': rel('page', 'ignored.xml', 'custom.xml'),
    'visio/masters/masters.xml': doc('Masters', '<Master ID="13" NameU="Ellipse"><Rel r:id="r0"/></Master>'),
    'visio/masters/_rels/masters.xml.rels': rel('master', 'round.xml'),
    'visio/masters/round.xml': doc(
      'MasterContents',
      `<Shapes><Shape ID="4" FillStyle="2">${cells(box)}<Section N="Geometry"><Row IX="1" T="Ellipse"/></Section></Shape></Shapes>`,
    ),
    'visio/pages/custom.xml': doc(
      'PageContents',
      `<Shapes>
      <Shape ID="1">${cells({ PinX: 5, PinY: 2.5, Width: 10, Height: 5, LinePattern: 0, FillForegnd: '#e7f4ff' })}</Shape>
      <Shape ID="4" Master="13"><Text>输入 &amp; 输出</Text></Shape>
      <Shape ID="5" Type="Group">${cells({ ...box, PinX: 4, Width: 2, Height: 2 })}<Shapes>
       <Shape ID="6">${cells(box)}<Section N="Geometry">${[
         [0, 0],
         [1, 0],
         [1, 0.6],
         [0.5, 1],
         [0, 0.6],
         [0, 0],
       ]
         .map(
           ([X, Y], i) =>
             `<Row T="${i === 0 ? 'RelMoveTo' : 'RelLineTo'}" IX="${i + 1}">${cells({ X, Y })}</Row>`,
         )
         .join('')}</Section></Shape>
      </Shapes></Shape>
      <Shape ID="9">${cells({ BeginX: 1.5, BeginY: 1, EndX: 3.5, EndY: 1, EndArrow: 4 })}</Shape>
      </Shapes><Connects><Connect FromSheet="9" FromCell="BeginX" ToSheet="4"/><Connect FromSheet="9" FromCell="EndX" ToSheet="5"/></Connects>`,
    ),
  })
  const picker = page.waitForEvent('filechooser')
  await page.keyboard.press('Control+o')
  await (
    await picker
  ).setFiles({ name: '框架.vsdx', mimeType: 'application/octet-stream', buffer: Buffer.from(drawing) })
  await expect(page.getByRole('dialog')).toContainText('选择 Visio 页面')
  await button(page, '编码').click()
  await saved(page)
  const p = await project(page)
  expect(p).toMatchObject({ name: '框架 · 编码', width: 960, height: 480 })
  expect(p.nodes[0]).toMatchObject({ kind: 'ellipse', text: '输入 & 输出', fill: '#112233' })
  expect(p.background).toBe('#e7f4ff')
  expect(p.nodes[1]).toMatchObject({ kind: 'frame', fill: 'none', sw: 0 })
  expect(p.nodes[2]).toMatchObject({ x: 336, y: 336, group: p.nodes[1].group })
  expect(p.nodes[2].outline).toMatch(/^M /)
  expect(p.edges[0]).toMatchObject({ start: { id: 's4', side: 'right' }, end: { id: 's5', side: 'left' } })
})

test('拖入 JSON 可进入编辑器，损坏的 VSDX 不覆盖已有工程', async ({ page }) => {
  const raw = await readFile('examples/encoder.figloom.json', 'utf8')
  const dataTransfer = await page.evaluateHandle((content) => {
    const files = new DataTransfer()
    files.items.add(new File([content], 'example.figloom.json', { type: 'application/json' }))
    return files
  }, raw)
  await page.locator('.start').dispatchEvent('drop', { dataTransfer })
  await saved(page)
  await upload(page).setInputFiles({
    name: 'broken.vsdx',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('broken'),
  })
  await expect(page.getByRole('status')).toContainText('VSDX')
  await expect(page.locator('.title')).toContainText('Encoder')
  await button(page, '返回首页').click()
  await expect(page.locator('.recent-open')).toHaveCount(1)
})
