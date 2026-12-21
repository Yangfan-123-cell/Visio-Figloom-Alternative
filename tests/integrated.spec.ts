import { randomUUID } from 'node:crypto'
import { copyFile, readFile, unlink, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { expect, test, type Page, type TestInfo } from '@playwright/test'

test.use({ locale: 'en-US' })

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const items = (page: Page) => page.locator('[data-content] [data-item]')

// 使用安装版同一份页面传递模板。临时文件只在首次启动时存在，刷新不能重新读票据。
async function launch(page: Page, info: TestInfo, ai: string, project = false) {
  const id = randomUUID().replaceAll('-', '')
  const index = info.outputPath('index.html')
  const handoff = info.outputPath(`open-${id}.html`)
  await copyFile('dist/index.html', index)
  const source = await readFile('desktop/OpenProject.ps1', 'utf8')
  const template = source.match(/\$html = @"\r?\n([\s\S]+?)\r?\n"@/)?.[1]
  if (!template?.includes('$ai')) throw Error('缺少桌面助手传递模板')
  const html = template
    .replace('$ai', ai)
    .replace('$name', project ? Buffer.from('论文结构.figloom').toString('base64') : '')
    .replace('$modified', project ? '1784000000000' : '0')
    .replace('$data', project ? await readFile('examples/encoder.figloom.json', 'base64') : '')
  await writeFile(handoff, html)
  const url = pathToFileURL(index).href
  await page.goto(`${url}#open=${id}`)
  await expect(page).toHaveURL(url)
  await expect(page.locator('iframe')).toHaveCount(0)
  await unlink(handoff)
  if (project) {
    await expect(page.locator('.title')).toHaveText('Encoder')
    await expect(items(page)).toHaveCount(5)
  } else {
    await button(page, 'New blank canvas').click()
    await expect(items(page)).toHaveCount(0)
  }
}

// 无论机器上是否安装了真实 CLI，都只在独立的测试子进程中模拟各自的标准输入和输出。
const mock = `
const provider = process.argv[2]
const stream = process.argv.includes('--input-format')
let data = ''
process.stdin.setEncoding('utf8')
process.stdin.on('data', chunk => data += chunk)
process.stdin.on('end', () => {
  const prompt = stream ? JSON.parse(data).message.content : data
  if (!prompt.includes('Test diagram') || stream !== (provider === 'antigravity')) process.exit(1)
  const response = 'flowchart LR\\nA["' + provider + '"] --> B["Result"]'
  if (stream) console.log(JSON.stringify({event:'result',result:{status:'SUCCESS', response}}))
  else console.log(response)
})`

async function bridge(page: Page, info: TestInfo, both = true) {
  const { startCompanion } = await import(new URL('../desktop/figloom-ai.mjs', import.meta.url).href)
  const file = info.outputPath('test-cli.cjs')
  await writeFile(file, mock)
  const commands = {
    codex: [process.execPath, file, 'codex'],
    antigravity: both ? [process.execPath, file, 'antigravity'] : undefined,
  }
  const { code, close } = await startCompanion({ desktop: true, commands })
  const origin = `http://127.0.0.1:${code.split(':')[0]}`
  const requests: string[] = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.origin === origin && request.method() === 'POST') requests.push(url.pathname)
  })
  return { code, close, requests }
}

async function describe(page: Page, provider: string) {
  await button(page, 'AI drawing').click()
  await page.getByLabel('Assistant', { exact: true }).selectOption(provider)
  await page.getByLabel('Diagram brief').fill('Test diagram')
  await expect(button(page, 'Pair CLI')).toHaveCount(0)
  await expect(page.getByLabel('Pairing code')).toHaveCount(0)
  return button(page, 'Generate')
}

test('桌面打开后直接选助手，跨工程切换两种 CLI 时仅在点击生成后调用', async ({ page }, info) => {
  const { code, close, requests } = await bridge(page, info)
  try {
    await launch(page, info, code)
    for (const [i, provider] of ['codex', 'antigravity'].entries()) {
      if (i) {
        await button(page, 'Back to home').click()
        await button(page, 'New blank canvas').click()
      }
      const generate = await describe(page, provider)
      await expect(page.locator('.ai-provider').getByRole('status')).toHaveText('Ready')
      await expect(generate).toBeEnabled()
      expect(requests.filter((path) => path === '/generate')).toHaveLength(i)
      await generate.click()
      await expect(page.locator('.ai-preview')).toContainText(provider)
      await expect(items(page)).toHaveCount(0)
      await button(page, 'Insert into canvas').click()
      await expect(items(page)).toHaveCount(3)
      await expect(page.locator('[data-content]')).toContainText(provider)
    }
    expect(requests.filter((path) => path === '/claim')).toHaveLength(1)
    expect(requests.filter((path) => path === '/generate')).toHaveLength(2)
    expect(requests).toContain('/lease')
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(code.split(':')[1])
    const other = info.outputPath('other.html')
    await writeFile(other, '<!doctype html><title>Other local page</title>')
    await page.goto(pathToFileURL(other).href)
    const shared = await page.evaluate(() =>
      JSON.stringify([sessionStorage, localStorage, history.state, location.href]),
    )
    expect(shared).not.toMatch(/[0-9a-f]{64}/)
  } finally {
    close()
  }
})

test('双击工程自动连接，刷新后无需原票据，缺少一个 CLI 不影响另一个', async ({ page }, info) => {
  const { code, close, requests } = await bridge(page, info, false)
  try {
    await launch(page, info, code, true)
    const generate = await describe(page, 'codex')
    await expect(generate).toBeEnabled()
    await page.getByLabel('Assistant', { exact: true }).selectOption('antigravity')
    await expect(generate).toBeDisabled()
    await expect(page.locator('.assistant')).toContainText('Antigravity CLI not found')
    await expect(page.locator('.save')).toHaveText('Draft saved')
    await expect.poll(() => requests.includes('/lease')).toBe(true)
    await page.reload()
    await button(page, 'Continue editing').click()
    await expect(items(page)).toHaveCount(5)
    await button(page, 'AI drawing').click()
    await expect(page.getByLabel('Assistant', { exact: true })).toHaveValue('codex')
    await button(page, 'AI drawing').click()
    const restored = await describe(page, 'codex')
    await expect(restored).toBeEnabled()
    await restored.click()
    await expect(page.locator('.ai-preview')).toContainText('codex')
    await button(page, 'Insert into canvas').click()
    await expect(items(page)).toHaveCount(8)
    expect(requests.filter((path) => path === '/claim')).toHaveLength(1)
    expect(requests.filter((path) => path === '/lease').length).toBeGreaterThanOrEqual(2)
    expect(requests.filter((path) => path === '/generate')).toHaveLength(1)
  } finally {
    close()
  }
})

for (const state of ['missing', 'failed']) {
  test(`本机连接不可用时仍可绘图和离线插入 Mermaid（${state}）`, async ({ page }, info) => {
    await page.context().setOffline(true)
    await launch(page, info, state)
    const generate = await describe(page, 'codex')
    await expect(generate).toBeDisabled()
    const diagnostic = state === 'missing' ? 'Node.js' : 'Figloom.cmd'
    await expect(page.locator('.assistant')).toContainText(diagnostic)
    await button(page, 'Try offline example').click()
    await button(page, 'Insert into canvas').click()
    await expect(items(page)).toHaveCount(11)
    await expect(page.locator('.save')).toHaveText('Draft saved')
    await page.reload()
    await button(page, 'Continue editing').click()
    await expect(items(page)).toHaveCount(11)
    const restored = await describe(page, 'codex')
    await expect(restored).toBeDisabled()
    await expect(page.locator('.assistant')).toContainText(diagnostic)
  })
}
