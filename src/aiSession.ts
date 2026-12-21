import { holdConnection, pair, type Connection } from './aiClient'

export type AIState =
  | { mode: 'browser'; link?: Connection }
  | { mode: 'connecting' | 'missing' | 'failed'; link?: undefined }
  | { mode: 'desktop'; link: Connection }
type Publish = (state: AIState) => void

// 同一窗口的其他 file: 文档也可能读到 sessionStorage，因此这里只写离开时间。
// 续接信息仅属于当前历史条目，不出现在 URL、共享存储或工程中。
const reloadKey = 'figloom.ai.reload'
export function resumeAI(publish: Publish) {
  if (location.protocol !== 'file:' || window !== window.top) return
  const key = history.state?.figloomSession
  if (typeof key !== 'string') return
  let valid = false
  try {
    const age = Date.now() - Number(sessionStorage.getItem(reloadKey))
    sessionStorage.removeItem(reloadKey)
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
    valid = nav?.type === 'reload' && age >= 0 && age < 12000
  } catch {
    // 无痕窗口或禁用会话存储时，仍可通过快捷方式启动。
  }
  desktopAI(valid ? key : 'failed', publish, true)
}

function bookmark(key: string) {
  try {
    history.replaceState({ figloomSession: key }, '')
  } catch {
    // 无历史记录权限时，当前会话仍可正常工作。
  }
}

export function desktopAI(ticket: string, publish: Publish, resume = false) {
  const controller = new AbortController()
  const signal = controller.signal
  bookmark(ticket === 'missing' ? 'missing' : 'failed')

  function leave() {
    try {
      sessionStorage.setItem(reloadKey, String(Date.now()))
    } catch {
      // 禁用会话存储时不持久化连接信息。
    }
    controller.abort()
  }
  window.addEventListener('pagehide', leave, { once: true })
  if (ticket === 'missing' || ticket === 'failed') {
    publish({ mode: ticket })
    return
  }
  publish({ mode: 'connecting' })
  async function connect() {
    const current = await pair(ticket, signal, resume ? 'status' : 'claim')
    signal.throwIfAborted()
    bookmark(`${current.port}:${current.secret}`)
    // 瞬时网络切换时只恢复本地通道，不重放已有的模型请求。
    let failures = 0
    while (!signal.aborted) {
      try {
        await holdConnection(current, signal, () => {
          if (!signal.aborted) publish({ mode: 'desktop', link: current })
          failures = 0
        })
      } catch {
        if (signal.aborted) return
      }
      if (signal.aborted) return
      publish({ mode: 'connecting' })
      if (++failures >= 4) throw new Error('Local connection closed')
      await new Promise((resolve) => window.setTimeout(resolve, 500 * failures))
    }
  }
  void connect().catch(() => {
    if (!signal.aborted) {
      bookmark('failed')
      publish({ mode: 'failed' })
    }
  })
}
