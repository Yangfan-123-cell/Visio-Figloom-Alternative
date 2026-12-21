import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

// 与安装包相同的独立入口。测试始终传入临时替身，绝不调用用户配置的模型。
const entry = new URL('../desktop/figloom-ai.mjs', import.meta.url)
const { discover, startCompanion } = await import(entry.href)
const image =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
const prompt = '中文 "quoted" & %TEMP%\n`$() <> --x'
const mock = `
const fs = require('node:fs')
const args = process.argv.slice(2)
const agy = args.includes('--input-format')
let input = ''
process.stdin.setEncoding('utf8')
process.stdin.on('data', chunk => input += chunk)
process.stdin.on('end', () => {
  const data = agy ? JSON.parse(input) : input
  const prompt = agy ? data.message.content : data
  if (prompt === 'WAIT') {
    fs.writeFileSync(__filename + '.waiting', process.cwd())
    setInterval(() => {}, 60000)
    return
  }
  if (prompt === 'FAIL') {
    console.error('hidden details')
    console.log('hidden output')
    process.exitCode = 1
    return
  }
  if (prompt === 'LARGE') return console.log('x'.repeat(140000))
  if (prompt === 'INVALID') return console.log('bad JSON')
  if (prompt === 'EMPTY') return
  const image = args.includes('--image') ? fs.readFileSync(args[args.indexOf('--image') + 1], 'base64') : undefined
  const response = JSON.stringify({ args, data, image, cwd: process.cwd(), files: fs.readdirSync('.') })
  if (agy) {
    console.log(JSON.stringify({ event: 'step_update', details: 'private' }))
    console.log(JSON.stringify({ event: 'result', result: { response, status: prompt === 'ERROR' ? 'ERROR' : 'SUCCESS' } }))
  } else console.log(response)
})
`

async function fixture(t: TestContext, overrides = {}) {
  const root = mkdtempSync(join(tmpdir(), 'Figloom 测试 '))
  const fake = join(root, 'test.cjs')
  writeFileSync(fake, mock)
  const commands = { codex: [process.execPath, fake], antigravity: [process.execPath, fake] }
  const { code, close } = await startCompanion({ commands, ...overrides })
  t.after(() => {
    close()
    rmSync(root, { recursive: true, force: true, maxRetries: 3 })
  })
  assert.match(code, /^\d{1,5}:[a-f0-9]{64}$/)
  const [port, key] = code.split(':')
  const base = `http://127.0.0.1:${port}`
  const headers = { Origin: 'null', 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }
  async function post(body: unknown, path = '/generate', init: RequestInit = {}) {
    return fetch(base + path, {
      method: 'POST',
      body: typeof body === 'string' ? body : JSON.stringify(body),
      headers,
      ...init,
    })
  }
  return { root, fake, base, headers, post }
}

test('本机桥接器只接受经过配对的本机文件来源和指定请求格式', async (t) => {
  const { base, headers, post } = await fixture(t)
  const pre = await fetch(`${base}/generate`, {
    method: 'OPTIONS',
    headers: { Origin: 'null', 'Access-Control-Request-Method': 'POST' },
  })
  assert.equal(pre.status, 204)
  assert.equal(pre.headers.get('Access-Control-Allow-Origin'), 'null')
  assert.equal(pre.headers.get('Access-Control-Allow-Headers'), 'Authorization, Content-Type')
  const ready = await post({}, '/status')
  assert.equal(ready.status, 200)
  assert.deepEqual(await ready.json(), { codex: true, antigravity: true })
  for (const overrides of [
    { Origin: 'https://example.com' },
    { Origin: '' },
    { Authorization: `Bearer ${'0'.repeat(64)}` },
    { Authorization: '' },
  ]) {
    const res = await post({}, '/status', { headers: { ...headers, ...overrides } })
    assert.equal(res.status, 401)
    assert.deepEqual(await res.json(), { error: 'unauthorized' })
    if ('Origin' in overrides) assert.equal(res.headers.get('Access-Control-Allow-Origin'), null)
  }
  const invalidHost = await new Promise<number | undefined>((resolve, reject) => {
    const req = request(
      `${base}/status`,
      { method: 'POST', headers: { ...headers, Host: 'example.com' } },
      (res) => {
        res.resume()
        resolve(res.statusCode)
      },
    )
    req.on('error', reject)
    req.end('{}')
  })
  assert.equal(invalidHost, 401)
  assert.equal(
    (await post({}, '/status', { headers: { ...headers, 'Content-Type': 'text/plain' } })).status,
    400,
  )
  assert.equal((await post({}, '/status?other')).status, 400)
  assert.equal((await post({ prompt }, '/status')).status, 400)
})

test('桥接器不会向缺失的 CLI 或非法负载发起请求', async (t) => {
  const { post } = await fixture(t, { commands: {} })
  assert.deepEqual(await (await post({}, '/status')).json(), { codex: false, antigravity: false })
  const valid = { provider: 'codex', prompt }
  const invalid = [
    '[',
    null,
    [],
    {},
    { provider: 'codex' },
    { ...valid, prompt: '' },
    { ...valid, prompt: 'x\0' },
    { ...valid, provider: 'constructor' },
    { ...valid, args: [] },
    { ...valid, image: 'file:///C:/x.png' },
    { ...valid, image: 'data:image/png;base64,eA==' },
    { provider: 'antigravity', prompt, image },
  ]
  for (const value of invalid) assert.deepEqual(await (await post(value)).json(), { error: 'invalid' })
  assert.deepEqual(await (await post({ ...valid, prompt: 'A'.repeat(32769) })).json(), { error: 'limit' })
  const huge = Buffer.from(image.split(',')[1], 'base64')
  huge.writeUInt32BE(16384, 16)
  assert.deepEqual(
    await (await post({ ...valid, image: `data:image/png;base64,${huge.toString('base64')}` })).json(),
    { error: 'limit' },
  )
  assert.deepEqual(await (await post(valid)).json(), { error: 'missing' })
})

test('Codex npm 入口通过 stdin 接收原始文本，图片隔离在用后删除的临时目录', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'Figloom npm '))
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 3 }))
  const bin = join(root, 'node_modules', '.bin')
  mkdirSync(bin, { recursive: true })
  assert.deepEqual(discover(bin), {})
  const windows = process.platform === 'win32'
  const cli = windows ? join(bin, '..', '@openai', 'codex', 'bin', 'codex.js') : join(bin, 'codex')
  mkdirSync(dirname(cli), { recursive: true })
  if (windows) writeFileSync(join(bin, 'codex.cmd'), 'exit /b 1')
  writeFileSync(cli, `#!/usr/bin/env node\n${mock}`, { mode: 0o700 })
  const commands = discover(bin)
  assert.deepEqual(commands.codex, windows ? [process.execPath, cli] : [cli])
  const { post } = await fixture(t, { commands })
  const res = await post({ provider: 'codex', prompt, image })
  assert.equal(res.status, 200)
  const answer = JSON.parse((await res.json()).text)
  assert.equal(answer.data, prompt)
  assert.equal(answer.image, image.split(',')[1])
  assert.deepEqual(answer.files, ['reference.png'])
  assert.equal(existsSync(answer.cwd), false)
  assert.equal(answer.args.includes(prompt), false)
  assert.ok(answer.args.includes('--ephemeral'))
  assert.ok(answer.args.includes('--ignore-user-config'))
  assert.equal(answer.args[answer.args.indexOf('--sandbox') + 1], 'read-only')
  assert.equal(answer.args.at(-1), '-')
})

test('Antigravity 通过标准输入接收单条 NDJSON，拒绝工具调用且只返回成功结果', async (t) => {
  const { post } = await fixture(t)
  const res = await post({ provider: 'antigravity', prompt })
  assert.equal(res.status, 200)
  const answer = JSON.parse((await res.json()).text)
  assert.deepEqual(answer.data, { event: 'user', message: { content: prompt } })
  assert.deepEqual(answer.files, [])
  assert.equal(existsSync(answer.cwd), false)
  assert.equal(answer.args.includes(prompt), false)
  assert.equal(answer.args[answer.args.indexOf('--mode') + 1], 'plan')
  assert.ok(answer.args.includes('--sandbox'))
  assert.ok(answer.args.includes('--disable-slash-commands'))
  const { permissions } = JSON.parse(answer.args[answer.args.indexOf('--settings') + 1])
  assert.ok(permissions.deny.includes('command(*)') && permissions.deny.includes('read_file(*)'))
  for (const prompt of ['ERROR', 'FAIL', 'INVALID']) {
    assert.deepEqual(await (await post({ provider: 'antigravity', prompt })).json(), { error: 'failed' })
  }
})

test('CLI 失败、输出超限和超时只返回固定错误码', async (t) => {
  const { post } = await fixture(t, { timeout: 2500 })
  for (const [prompt, error] of [
    ['FAIL', 'failed'],
    ['EMPTY', 'failed'],
    ['LARGE', 'limit'],
    ['WAIT', 'timeout'],
  ]) {
    const res = await post({ provider: 'codex', prompt })
    assert.deepEqual(await res.json(), { error })
  }
})

test('同一时刻只允许一个任务，断连清理完成后可继续生成', async (t) => {
  const { post, fake } = await fixture(t, { timeout: 10000 })
  const abort = new AbortController()
  const pending = post({ provider: 'codex', prompt: 'WAIT', image }, '/generate', { signal: abort.signal })
  const marker = `${fake}.waiting`
  for (let i = 0; i < 100 && !existsSync(marker); i++) await delay(40)
  const folder = readFileSync(marker, 'utf8')
  assert.equal(existsSync(join(folder, 'reference.png')), true)
  assert.deepEqual(await (await post({ provider: 'codex', prompt })).json(), { error: 'busy' })
  abort.abort()
  await assert.rejects(pending, { name: 'AbortError' })
  for (let i = 0; i < 100 && existsSync(folder); i++) await delay(40)
  assert.equal(existsSync(folder), false)
  assert.equal((await post({ provider: 'codex', prompt })).status, 200)
})

test('重启会轮换配对码，空闲后关闭监听端口', async (t) => {
  const first = await fixture(t, { idle: 250 })
  const second = await fixture(t)
  assert.notEqual(first.headers.Authorization, second.headers.Authorization)
  const other = await second.post({}, '/status', { headers: first.headers })
  assert.equal(other.status, 401)
  await delay(450)
  await assert.rejects(first.post({}, '/status'), { name: 'TypeError' })
})

test('桌面启动入口只输出一行票据，手动模式不开放桌面接口', { timeout: 10000 }, async (t) => {
  const child = spawn(process.execPath, [fileURLToPath(entry), '--desktop'], {
    windowsHide: true,
    env: { ...process.env, PATH: '' },
  })
  t.after(() => {
    child.kill()
  })
  let output = ''
  child.stdout.on('data', (data) => {
    output += data
  })
  await once(child.stdout, 'data')
  await delay(50)
  assert.match(output, /^\d{1,5}:[0-9a-f]{64}\r?\n$/)
  const { post } = await fixture(t)
  for (const path of ['/claim', '/lease']) assert.equal((await post({}, path)).status, 400)
})

test('桌面票据只能原子兑换一次，旧票据无法调用任何接口', async (t) => {
  const { base, headers, post } = await fixture(t, { desktop: true })
  for (const path of ['/claim', '/lease']) {
    const pre = await fetch(base + path, {
      method: 'OPTIONS',
      headers: { Origin: 'null', 'Access-Control-Request-Method': 'POST' },
    })
    assert.equal(pre.status, 204)
    assert.equal(pre.headers.get('Access-Control-Allow-Origin'), 'null')
  }
  const generation = { provider: 'codex', prompt }
  assert.equal((await post(generation)).status, 401)
  assert.equal((await post({}, '/status')).status, 401)
  assert.equal((await post({}, '/lease')).status, 401)
  assert.equal((await post({ extra: true }, '/claim')).status, 400)
  assert.equal(
    (await post({}, '/claim', { headers: { ...headers, Origin: 'https://example.com' } })).status,
    401,
  )

  // 故意把一个已通过请求头校验的请求停在半截，请求体读完时票据应已失效。
  const pending = request(`${base}/claim`, { method: 'POST', headers: { ...headers, 'Content-Length': '2' } })
  const reply = once(pending, 'response')
  pending.write('{')
  await delay(50)
  const claims = await Promise.all([post({}, '/claim'), post({}, '/claim')])
  pending.end('}')
  const [late] = await reply
  late.resume()
  assert.equal(late.statusCode, 401)
  assert.deepEqual(claims.map((r) => r.status).sort(), [200, 401])
  const success = claims.find((r) => r.ok)
  assert.ok(success)
  assert.equal(success.headers.get('Cache-Control'), 'no-store')
  const { secret, ...available } = await success.json()
  assert.match(secret, /^[a-f0-9]{64}$/)
  assert.deepEqual(available, { codex: true, antigravity: true })
  const session = { ...headers, Authorization: `Bearer ${secret}` }
  assert.notEqual(session.Authorization, headers.Authorization)
  for (const path of ['/claim', '/status', '/lease', '/generate'])
    assert.equal((await post({}, path)).status, 401)
  assert.equal((await post({}, '/claim', { headers: session })).status, 401)
  assert.deepEqual(await (await post({}, '/status', { headers: session })).json(), available)
  assert.equal((await post(generation, '/generate', { headers: session })).status, 200)
})

async function desktopSession(t: TestContext, overrides = {}) {
  const { post, headers, fake } = await fixture(t, { desktop: true, ...overrides })
  const { secret } = await (await post({}, '/claim')).json()
  headers.Authorization = `Bearer ${secret}`
  async function lease() {
    const controller = new AbortController()
    const response = await post({}, '/lease', { signal: controller.signal })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('Content-Type'), 'application/json')
    assert.equal(response.headers.get('Cache-Control'), 'no-store')
    assert.ok(response.body)
    const first = await response.body.getReader().read()
    assert.equal(first.done, false)
    assert.equal(first.value?.[0], 32)
    return () => controller.abort()
  }
  return { post, fake, lease }
}

test('兑换票据与查询状态不会延长首次连接期限', async (t) => {
  const { post } = await desktopSession(t, { connectTimeout: 800 })
  assert.equal((await post({ unexpected: true }, '/lease')).status, 400)
  await delay(450)
  assert.equal((await post({}, '/status')).status, 200)
  await delay(550)
  await assert.rejects(post({}, '/status'), { name: 'TypeError' })
})

test('多窗口租约在刷新期间保持有效，最后一个窗口离开后自动退出', async (t) => {
  const { post, lease } = await desktopSession(t, { idle: 80, connectTimeout: 500, disconnectTimeout: 450 })
  const first = await lease()
  const second = await lease()
  first()
  await delay(700)
  assert.equal((await post({}, '/status')).status, 200)
  second()
  await delay(70)
  const reloaded = await lease()
  await delay(650)
  assert.equal((await post({}, '/status')).status, 200)
  reloaded()
  await delay(700)
  await assert.rejects(post({}, '/status'), { name: 'TypeError' })
})

test('桌面窗口断开后中止残留 CLI 进程并清理参考图', async (t) => {
  const { post, fake, lease } = await desktopSession(t, { timeout: 15000, disconnectTimeout: 150 })
  const release = await lease()
  const terminated = assert.rejects(post({ provider: 'codex', prompt: 'WAIT', image }), { name: 'TypeError' })
  const marker = `${fake}.waiting`
  for (let i = 0; i < 100 && !existsSync(marker); i++) await delay(40)
  const folder = readFileSync(marker, 'utf8')
  assert.equal(existsSync(join(folder, 'reference.png')), true)
  release()
  await terminated
  for (let i = 0; i < 100 && existsSync(folder); i++) await delay(40)
  assert.equal(existsSync(folder), false)
})
