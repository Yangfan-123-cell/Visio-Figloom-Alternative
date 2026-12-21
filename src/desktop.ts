import { tr } from './i18n'
// 启动器只在地址中传递一次性文件编号。首页和文件关联共用入口。
export function desktopRequest(onTicket: (ticket: string) => void): Promise<File | undefined> | undefined {
  if (location.protocol !== 'file:' || window !== window.top) return
  const request = /^#open=([a-f0-9]{32})$/.exec(location.hash)
  if (!request) return
  history.replaceState(null, '', location.href.split('#')[0])
  return new Promise<File | undefined>((resolve, reject) => {
    const frame = document.createElement('iframe')
    frame.hidden = true
    frame.sandbox.add('allow-scripts')
    const timer = window.setTimeout(failed, 15000)
    function cleanup() {
      window.clearTimeout(timer)
      window.removeEventListener('message', receive)
      frame.remove()
    }
    function failed() {
      cleanup()
      reject(new Error(tr('无法接收桌面工程，请使用「打开文件」重新选择。')))
    }
    function receive(event: MessageEvent) {
      if (event.source !== frame.contentWindow || event.origin !== 'null') return
      const payload = event.data
      try {
        if (
          typeof payload?.data !== 'string' ||
          typeof payload.name !== 'string' ||
          !Number.isSafeInteger(payload.modified)
        )
          return failed()
        if (typeof payload.ai === 'string') onTicket(payload.ai)
        if (!payload.name && !payload.data && payload.modified === 0) {
          cleanup()
          resolve(undefined)
          return
        }
        const name = new TextDecoder('utf-8', { fatal: true }).decode(decode(payload.name))
        if (!/\.figloom$/i.test(name) || /[\\/]/.test(name)) return failed()
        const file = new File([decode(payload.data)], name, {
          type: 'application/json',
          lastModified: payload.modified,
        })
        cleanup()
        resolve(file)
      } catch {
        failed()
      }
    }
    window.addEventListener('message', receive)
    frame.onerror = failed
    frame.src = `./open-${request[1]}.html`
    document.body.appendChild(frame)
  })
}

function decode(base64: string) {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}
