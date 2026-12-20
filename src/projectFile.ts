import { tr } from './i18n'
import type { Project } from './model'
import type { Settings, View } from './editor'
import { download } from './export'

export type Workspace = { view: View; settings: Settings }
export type DiskFile = { handle: FileSystemFileHandle; modified: number; size: number }

type PickerType = { description: string; accept: Record<string, string[]> }
type PickerWindow = Window & {
  showOpenFilePicker?: (options: { types: PickerType[] }) => Promise<FileSystemFileHandle[]>
  showSaveFilePicker?: (options: {
    types: PickerType[]
    suggestedName: string
    excludeAcceptAllOption: boolean
  }) => Promise<FileSystemFileHandle>
}
const picker = window as PickerWindow
const nativeType = () => ({ description: tr('Figloom 工程'), accept: { 'application/json': ['.figloom'] } })
export const canceled = (e: unknown) => e instanceof DOMException && e.name === 'AbortError'

export async function selectFile() {
  if (!picker.showOpenFilePicker) return
  const [handle] = await picker.showOpenFilePicker({
    types: [
      {
        description: tr('Figloom 工程和 Visio 绘图'),
        accept: { 'application/json': ['.figloom', '.json'], 'application/octet-stream': ['.vsdx'] },
      },
    ],
  })
  return { handle, file: await handle.getFile() }
}

export function diskFile(handle: FileSystemFileHandle, file: File): DiskFile {
  return { handle, modified: file.lastModified, size: file.size }
}

function suggestedName(name: string) {
  const base = name
    .trim()
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\.figloom(?:\.json)?$/i, '')
    .replace(/[. ]+$/, '')
  return `${base || tr('未命名框架图')}.figloom`
}

// 工程文件是版本化的 UTF-8 JSON。图片、公式源码和连接点都在工程内，不包含本机路径或授权。
function encode(doc: Project, workspace: Workspace) {
  return new Blob([JSON.stringify({ format: 'Figloom', ...doc, workspace })], { type: 'application/json' })
}

export function downloadProject(doc: Project, workspace: Workspace) {
  download(encode(doc, workspace), suggestedName(doc.name))
}

export async function saveProject(
  doc: Project,
  workspace: Workspace,
  target?: DiskFile,
  filename?: string,
): Promise<DiskFile | undefined> {
  let handle = target?.handle
  if (handle && target) {
    const access = handle as FileSystemFileHandle & {
      requestPermission?: (o: { mode: 'readwrite' }) => Promise<PermissionState>
    }
    if (access.requestPermission && (await access.requestPermission({ mode: 'readwrite' })) !== 'granted') {
      throw new Error(tr('未取得写入权限，请用 Ctrl + Shift + S 另存工程'))
    }
    const current = await handle.getFile()
    if (current.size !== target.size || current.lastModified !== target.modified)
      throw new Error(tr('磁盘上的文件已被修改。已保留原文件，请用 Ctrl + Shift + S 另存工程'))
  } else {
    if (!picker.showSaveFilePicker) {
      downloadProject(doc, workspace)
      return
    }
    handle = await picker.showSaveFilePicker({
      types: [nativeType()],
      suggestedName: filename ?? suggestedName(doc.name),
      excludeAcceptAllOption: true,
    })
  }
  // 仅原生工程允许直接写回。Visio、旧 JSON 和拖入的只读文件首次保存都另选位置。
  if (!/\.figloom$/i.test(handle.name)) throw new Error(tr('请使用 .figloom 文件扩展名保存工程'))
  const stream = await handle.createWritable()
  try {
    await stream.write(encode(doc, workspace))
    await stream.close()
  } catch (error) {
    await stream.abort().catch(() => undefined)
    if (canceled(error)) throw new Error(tr('写入被中断，工程未保存，请重试或另存为'))
    throw error
  }
  return diskFile(handle, await handle.getFile())
}
