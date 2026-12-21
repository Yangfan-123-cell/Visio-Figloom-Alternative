import { language } from './i18n'
export type Provider = 'codex' | 'antigravity'
export type Connection = { port: number; secret: string; available: Record<Provider, boolean> }
export type Generation = { provider: Provider; prompt: string; image?: string }
export function local(zh: string, en: string) {
  return language === 'en' ? en : zh
}
function problem(code: unknown) {
  const t = local
  switch (code) {
    case 'unauthorized':
      return t('本次连接已失效，请重新打开 Figloom。', 'Session expired. Reopen Figloom.')
    case 'missing':
      return t(
        '未检测到该 CLI，安装并登录后重新打开 Figloom。',
        'CLI not found. Install it, sign in, then reopen Figloom.',
      )
    case 'busy':
      return t('已有任务在生成，请稍后再试。', 'A request is in progress. Try again shortly.')
    case 'limit':
      return t(
        '内容过长，请缩短需求或缩小参考图。',
        'Request or reply too large. Shorten the brief or crop the reference.',
      )
    case 'invalid':
      return t('输入格式不正确，请检查绘图要求和图片。', 'Check the diagram description and image format.')
    case 'timeout':
      return t('生成超时，请精简要求再试。', 'Generation timed out. Try a shorter description.')
    case 'failed':
      return t(
        'CLI 未返回结果，请检查登录状态、网络与模型额度。',
        'No CLI result. Check sign-in, connectivity and model quota.',
      )
    default:
      return t(
        '无法连接本机助手，请检查本地网络权限后重新打开 Figloom。',
        'Could not reach the local assistant. Check local network access and reopen Figloom.',
      )
  }
}

async function send(
  { port, secret }: Pick<Connection, 'port' | 'secret'>,
  action: 'generate' | 'status' | 'claim' | 'lease',
  signal: AbortSignal,
  payload?: Generation,
) {
  return fetch(`http://127.0.0.1:${port}/${action}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
    signal,
    redirect: 'error',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    body: JSON.stringify(payload ?? {}),
  }).catch(() => {
    throw new Error(problem(signal.reason?.name === 'TimeoutError' ? 'timeout' : ''))
  })
}
async function read(response: Response) {
  const result = await response.json().catch(() => null)
  if (!response.ok || !result) throw new Error(problem(result?.error))
  return result
}
export async function pair(
  code: string,
  signal: AbortSignal,
  action: 'status' | 'claim' = 'status',
): Promise<Connection> {
  const match = /^([1-9]\d{0,4}):([a-f0-9]{64})$/.exec(code.trim())
  if (!match || Number(match[1]) > 65535)
    throw new Error(local('请粘贴终端中完整的配对码。', 'Paste the full pairing code from the terminal.'))
  const key = { port: Number(match[1]), secret: match[2] }
  const result = await read(await send(key, action, AbortSignal.any([signal, AbortSignal.timeout(6000)])))
  if (typeof result.codex !== 'boolean' || typeof result.antigravity !== 'boolean')
    throw new Error(problem(''))
  if (action === 'claim') {
    if (
      typeof result.secret !== 'string' ||
      !/^[a-f0-9]{64}$/.test(result.secret) ||
      result.secret === key.secret
    )
      throw new Error(problem(''))
    key.secret = result.secret
  }
  return { ...key, available: { codex: result.codex, antigravity: result.antigravity } }
}

// 持续接收本机进程的空白心跳，窗口关闭、刷新时请求随之断开。
export async function holdConnection(link: Connection, signal: AbortSignal, ready: () => void) {
  const pending = new AbortController()
  const timeout = window.setTimeout(() => pending.abort(), 6000)
  try {
    const response = await send(link, 'lease', AbortSignal.any([signal, pending.signal]))
    if (!response.ok || !response.body) throw new Error(problem(''))
    const reader = response.body.getReader()
    if ((await reader.read()).done) throw new Error(problem(''))
    window.clearTimeout(timeout)
    ready()
    while (!(await reader.read()).done) signal.throwIfAborted()
  } finally {
    window.clearTimeout(timeout)
    pending.abort()
  }
}

async function referencePNG(url: string) {
  // 重新编码只发送选中区域的像素，不附带图片元数据、来源文件名或原始 PDF。
  const img = new Image()
  img.src = url
  await img.decode()
  const canvas = document.createElement('canvas')
  const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight))
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error(problem('invalid'))
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/png')
}
export async function generate(link: Connection, request: Generation, signal: AbortSignal): Promise<string> {
  if (!link.available[request.provider]) throw new Error(problem('missing'))
  const image = request.image ? await referencePNG(request.image) : undefined
  const result = await read(
    await send(link, 'generate', AbortSignal.any([signal, AbortSignal.timeout(190000)]), {
      ...request,
      image,
    }),
  )
  if (typeof result.text !== 'string' || !result.text.trim()) throw new Error(problem('failed'))
  return result.text
}
