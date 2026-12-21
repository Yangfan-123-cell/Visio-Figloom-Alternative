// 本机桥接器，无第三方依赖。桌面启动器只接收一次性票据，手动模式显示配对码。
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { once } from 'node:events'
import { accessSync, constants, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { basename, delimiter, isAbsolute, join } from 'node:path'
import { pathToFileURL } from 'node:url'

const windows = process.platform === 'win32'
const host = '127.0.0.1'
const MiB = 1024 * 1024
const outputLimit = 128 * 1024
const status = {
  unauthorized: 401,
  missing: 404,
  busy: 409,
  invalid: 400,
  timeout: 504,
  failed: 502,
  limit: 413,
}

class Failure extends Error {}

function executable(file) {
  try {
    accessSync(file, constants.X_OK)
    return statSync(file).isFile()
  } catch {
    return false
  }
}

// 仅从 PATH 绝对目录中查找固定名称。Windows npm 的 cmd/ps1 包装器不能直接 spawn，
// 改用当前 Node 运行对应的 npm 入口，避免把任何参数交给命令解释器。
export function discover(search = process.env.PATH ?? '') {
  const commands = {}
  for (const part of search.split(delimiter)) {
    const dir = part.replace(/^"|"$/g, '')
    if (!isAbsolute(dir)) continue
    const codex = join(dir, windows ? 'codex.exe' : 'codex')
    const agy = join(dir, windows ? 'agy.exe' : 'agy')
    if (!commands.antigravity && executable(agy)) commands.antigravity = [agy]
    if (!commands.codex && executable(codex)) commands.codex = [codex]
    if (!commands.codex && windows && executable(join(dir, 'codex.cmd'))) {
      const modules = basename(dir) === '.bin' ? '..' : 'node_modules'
      const entry = join(dir, modules, '@openai', 'codex', 'bin', 'codex.js')
      if (executable(entry)) commands.codex = [process.execPath, entry]
    }
    if (commands.codex && commands.antigravity) break
  }
  return commands
}

const codexFlags = [
  'exec',
  '--skip-git-repo-check',
  '--ephemeral',
  '--ignore-user-config',
  '--sandbox',
  'read-only',
  '--color',
  'never',
  '-c',
  'web_search="disabled"',
  ...['shell_tool', 'hooks', 'apps', 'plugins', 'multi_agent'].flatMap((feature) => ['--disable', feature]),
]
const agyFlags = [
  '--input-format',
  'stream-json',
  '--output-format',
  'stream-json',
  '--disable-slash-commands',
  '--mode',
  'plan',
  '--sandbox',
  '--no-server',
  '--settings',
  JSON.stringify({
    permissions: {
      deny: ['command(*)', 'read_file(*)', 'write_file(*)', 'read_url(*)', 'execute_url(*)', 'mcp(*)'],
    },
  }),
]

function png(url) {
  const prefix = 'data:image/png;base64,'
  if (typeof url !== 'string' || !url.startsWith(prefix)) throw new Failure('invalid')
  const source = url.slice(prefix.length)
  const bytes = Buffer.from(source, 'base64')
  if (bytes.length > 8 * MiB) throw new Failure('limit')
  if (
    bytes.length < 57 ||
    bytes.toString('base64') !== source ||
    bytes.toString('hex', 0, 16) !== '89504e470d0a1a0a0000000d49484452' ||
    bytes.toString('hex', bytes.length - 12) !== '0000000049454e44ae426082'
  )
    throw new Failure('invalid')
  const width = bytes.readUInt32BE(16)
  const height = bytes.readUInt32BE(20)
  if (!width || !height) throw new Failure('invalid')
  if (width > 8192 || height > 8192 || width * height > 16 * MiB) throw new Failure('limit')
  return bytes
}

// npm 入口会再启动原生 CLI。超时或断连时应连同本次调用的子进程一起终止。
function terminate(child) {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return
  if (windows) {
    const taskkill = join(process.env.SystemRoot, 'System32', 'taskkill.exe')
    const result = spawnSync(taskkill, ['/pid', String(child.pid), '/t', '/f'], {
      windowsHide: true,
      timeout: 3000,
      stdio: 'ignore',
    })
    if (result.status === 0) return
  } else {
    try {
      process.kill(-child.pid, 'SIGKILL')
      return
    } catch {
      // 进程组已消失时，再检查直接子进程。
    }
  }
  child.kill('SIGKILL')
}

function run(command, cwd, input, limit, signal, timeout) {
  return new Promise((resolve, reject) => {
    const [file, ...args] = command
    const child = spawn(file, args, {
      cwd,
      shell: false,
      windowsHide: true,
      detached: !windows,
      stdio: ['pipe', 'pipe', 'ignore'],
    })
    const chunks = []
    let size = 0
    let failure
    function stop(error) {
      if (failure) return
      failure = new Failure(error)
      terminate(child)
    }
    const timer = setTimeout(() => stop('timeout'), timeout)
    const cancel = () => stop('failed')
    signal.addEventListener('abort', cancel, { once: true })
    child.on('error', cancel)
    child.stdout.on('error', cancel)
    child.stdin.on('error', cancel)
    child.stdout.on('data', (chunk) => {
      size += chunk.length
      if (size > limit) return stop('limit')
      chunks.push(chunk)
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
      if (failure || code !== 0) reject(failure ?? new Failure('failed'))
      else resolve(Buffer.concat(chunks).toString('utf8').trim())
    })
    child.stdin.end(input)
  })
}

async function generate(commands, data, signal, timeout) {
  const { provider, prompt, image } = data
  if (
    (provider !== 'codex' && provider !== 'antigravity') ||
    typeof prompt !== 'string' ||
    !prompt.trim() ||
    prompt.includes('\0') ||
    (image !== undefined && provider !== 'codex') ||
    Object.keys(data).some((k) => !['provider', 'prompt', 'image'].includes(k))
  )
    throw new Failure('invalid')
  if (prompt.length > 32768) throw new Failure('limit')
  const bytes = image === undefined ? undefined : png(image)
  const command = commands[provider]
  if (!command) throw new Failure('missing')
  const cwd = mkdtempSync(join(tmpdir(), 'figloom-ai-'))
  try {
    let text
    if (provider === 'codex') {
      if (bytes) writeFileSync(join(cwd, 'reference.png'), bytes, { flag: 'wx', mode: 0o600 })
      const args = [...command, ...codexFlags, ...(bytes ? ['--image', 'reference.png'] : []), '-']
      text = await run(args, cwd, prompt, outputLimit, signal, timeout)
    } else {
      // 只解析当前这一轮的最终回答，避免将推理、事件日志或内部错误转发给前端。
      const input = `${JSON.stringify({ event: 'user', message: { content: prompt } })}\n`
      const stream = await run([...command, ...agyFlags], cwd, input, MiB, signal, timeout)
      const last = JSON.parse(stream.slice(stream.lastIndexOf('\n') + 1))
      if (last?.event === 'result' && last.result?.status === 'SUCCESS') text = last.result.response
    }
    if (typeof text !== 'string' || !text.trim()) throw new Failure('failed')
    if (Buffer.byteLength(text) > outputLimit) throw new Failure('limit')
    return { text: text.trim() }
  } finally {
    rmSync(cwd, { recursive: true, force: true, maxRetries: 3 })
  }
}

async function readPayload(req, limit) {
  const size = Number(req.headers['content-length'])
  if (!Number.isSafeInteger(size) || size < 2) throw new Failure('invalid')
  if (size > limit) throw new Failure('limit')
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  let data
  try {
    data = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new Failure('invalid')
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Failure('invalid')
  return data
}

export async function startCompanion({
  commands = discover(),
  timeout = 180000,
  idle = 1800000,
  desktop = false,
  connectTimeout = 90000,
  disconnectTimeout = 12000,
} = {}) {
  const key = randomBytes(32).toString('hex')
  const available = { codex: !!commands.codex, antigravity: !!commands.antigravity }
  const routes = desktop ? ['/claim', '/lease', '/status', '/generate'] : ['/status', '/generate']
  let ticket = desktop ? Buffer.from(`Bearer ${key}`) : undefined
  let session = desktop ? undefined : Buffer.from(`Bearer ${key}`)
  let lifetime
  let closing = false
  let leases = 0
  let active

  // 保持 HTTP 响应打开。窗口关闭会断开连接，刷新时给新页面一段重新接管的时间。
  function lease(res) {
    clearTimeout(lifetime)
    leases++
    const heartbeat = setInterval(() => res.write(' '), 30000)
    res.once('close', () => {
      clearInterval(heartbeat)
      leases--
      if (!closing && !leases) lifetime = setTimeout(close, disconnectTimeout)
    })
    res.writeHead(200)
    res.write(' ')
  }

  const server = createServer(
    { headersTimeout: 10000, requestTimeout: 15000, connectionsCheckingInterval: 1000 },
    async (req, res) => {
      const h = req.headers
      const job = new AbortController()
      function send(code, json) {
        res.writeHead(code)
        res.end(JSON.stringify(json))
      }
      res.setHeader('Content-Type', 'application/json')
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      try {
        if (h.host !== `${host}:${port}` || h.origin !== 'null' || req.headersDistinct.host.length !== 1)
          throw new Failure('unauthorized')
        if (!routes.includes(req.url)) throw new Failure('invalid')
        res.setHeader('Access-Control-Allow-Origin', 'null')
        if (req.method === 'OPTIONS' && h['access-control-request-method'] === 'POST') {
          res.writeHead(204, {
            'Access-Control-Allow-Methods': 'POST',
            'Access-Control-Allow-Headers': 'Authorization, Content-Type',
            'Access-Control-Allow-Private-Network': 'true',
          })
          return res.end()
        }
        const expected = req.url === '/claim' ? ticket : session
        const bearer = Buffer.from(h.authorization ?? '')
        if (
          !expected ||
          bearer.length !== expected.length ||
          !timingSafeEqual(bearer, expected) ||
          req.headersDistinct.authorization.length !== 1
        )
          throw new Failure('unauthorized')
        if (
          req.method !== 'POST' ||
          !/^application\/json(?:;\s*charset=utf-8)?$/i.test(h['content-type'] ?? '') ||
          req.headersDistinct['content-type'].length !== 1
        )
          throw new Failure('invalid')
        if (req.url !== '/generate') {
          const data = await readPayload(req, 256)
          if (closing || res.destroyed) return
          if (Object.keys(data).length) throw new Failure('invalid')
          if (req.url === '/claim') {
            // 读取请求体期间另一请求可能先完成交换。检查与作废之间不能异步让出。
            if (!ticket) throw new Failure('unauthorized')
            ticket = undefined
            const secret = randomBytes(32).toString('hex')
            session = Buffer.from(`Bearer ${secret}`)
            send(200, { secret, ...available })
          } else if (req.url === '/lease') {
            lease(res)
          } else send(200, available)
        } else {
          if (active) throw new Failure('busy')
          active = job
          res.on('close', () => job.abort())
          const data = await readPayload(req, 12 * MiB)
          job.signal.throwIfAborted()
          send(200, await generate(commands, data, job.signal, timeout))
        }
        if (!desktop && !closing) lifetime.refresh()
      } catch (error) {
        req.resume()
        const key = error instanceof Failure ? error.message : 'failed'
        if (!res.destroyed) send(status[key], { error: key })
      } finally {
        if (active === job) active = undefined
      }
    },
  )
  server.maxConnections = 16
  server.listen(0, host)
  await once(server, 'listening')
  const { port } = server.address()
  function close() {
    if (closing) return
    closing = true
    clearTimeout(lifetime)
    active?.abort()
    server.close()
    server.closeAllConnections()
  }
  lifetime = desktop
    ? setTimeout(close, connectTimeout)
    : setTimeout(() => (active ? lifetime.refresh() : close()), idle)
  return { code: `${port}:${key}`, close }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const desktop = process.argv[2] === '--desktop'
  const { code, close } = await startCompanion({ desktop })
  if (desktop) console.log(code)
  else {
    console.log('Figloom AI · Paste this private code in the AI sidebar. 将配对码粘贴到 AI 侧栏，请勿分享。')
    console.log(`\n${code}\n`)
    console.log('Ctrl+C to stop. Closes after 30 min idle. 按 Ctrl+C 退出，闲置 30 分钟后自动关闭。')
  }
  process.once('SIGINT', close)
  process.once('SIGTERM', close)
}
